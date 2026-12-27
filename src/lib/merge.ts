import { computeGaps } from "./analyze";
import { applyCorrections, detectContradictions, overlaps, type Contradiction } from "./contradictions";
import { normalizePlain } from "./normalize";
import type { Analysis, NearMiss, ProjectTypeT, ReviewItem } from "./schema";

export interface ReplyDiff {
  confirmed: string[];
  replaced: string[]; // earlier statements the client corrected
  unclear: string[];
  stillMissing: string[];
  conflicts: Contradiction[];
  nearMisses: NearMiss[];
  dropped: number; // reply quotes with no close match at all
}

export const isRepeat = (messages: string[], reply: string) => messages.some((m) => normalizePlain(m) === normalizePlain(reply));

const describe = (i: ReviewItem) => `${i.label} (“${i.quote}”)`;

/**
 * Deterministic merge of a reply's verified analysis into the current review.
 * Confirmed items are never replaced. Open items close only on a verified, unhedged reply quote.
 */
export function applyReply(items: ReviewItem[], messages: string[], reply: string, analysis: Analysis, projectType: ProjectTypeT, ignored: string[] = []) {
  const source = messages.length;
  const nextMessages = [...messages, reply.trim()];
  const incoming = analysis.items
    .filter((i) => i.status !== "missing")
    .map((i) => ({ ...i, id: `r${source}-${i.id}`, source }));
  let next = items.filter((i) => i.status !== "missing");
  const known = new Set(detectContradictions(messages, items, ignored).map((c) => c.id));
  const conflicts = detectContradictions(nextMessages, [...next, ...incoming], ignored).filter((c) => !known.has(c.id));
  const added: ReviewItem[] = [];

  for (let item of incoming) {
    const same = next.find((i) => i.category === item.category && normalizePlain(i.quote!) === normalizePlain(item.quote!));
    if (same && (same.status === "confirmed" || item.status === "unclear")) continue;
    if (conflicts.some((c) => c.b.source === source && overlaps(item, c.b, c.categories))) {
      item = { ...item, status: "unclear", note: "Conflicts with an earlier statement. Check with the client." };
    } else if (item.status === "confirmed") {
      // The reply settles this topic: drop earlier vague wording (the diff reports the new quote).
      next = next.filter((i) => !(i.category === item.category && i.status === "unclear" && (i.source ?? 0) < source));
    }
    next.push(item);
    added.push(item);
  }

  const corrected = applyCorrections(nextMessages, next);
  const replaced = items.filter((i) => i.status === "confirmed" && !corrected.some((n) => n.id === i.id && n.status === "confirmed")).map(describe);
  const merged = computeGaps(corrected, projectType);
  const nearMisses = analysis.nearMisses.map((n) => ({ ...n, source }));
  const diff: ReplyDiff = {
    replaced,
    confirmed: added.filter((i) => i.status === "confirmed").map(describe),
    unclear: added.filter((i) => i.status === "unclear").map(describe),
    stillMissing: merged.filter((i) => i.status === "missing").map((i) => i.label),
    conflicts,
    nearMisses,
    dropped: analysis.rejected - nearMisses.length,
  };
  return { items: merged, messages: nextMessages, diff };
}

/** The reviewer picks which statement is current. The other side's items are removed. */
export function resolveContradiction(items: ReviewItem[], c: Contradiction, keep: "a" | "b", projectType: ProjectTypeT): ReviewItem[] {
  const [kept, dropped] = keep === "a" ? [c.a, c.b] : [c.b, c.a];
  const next = items
    .filter((i) => !(overlaps(i, dropped, c.categories) && !overlaps(i, kept, c.categories)))
    .map((i): ReviewItem =>
      overlaps(i, kept, c.categories) && i.flags.length === 0
        ? { ...i, status: "confirmed", note: "Confirmed by reviewer after resolving a conflict." }
        : i,
    );
  return computeGaps(next, projectType);
}
