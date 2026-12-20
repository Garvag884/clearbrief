import { checklistFor, EXACT_CATEGORIES } from "./checklist";
import { hedgeFlags } from "./classify";
import type { Analysis, CandidateT, Category, MissingCategory, Priority, ProjectTypeT, ReviewItem } from "./schema";
import { verifyQuote } from "./verify";

export type Extractor = (text: string, projectType: ProjectTypeT) => Promise<CandidateT[]>;

const ORDER = { confirmed: 0, unclear: 1, missing: 2 } as const;
const PRIO = { Blocking: 0, Important: 1, Conditional: 2 } as const;

/**
 * Pipeline: extract (AI, untrusted) -> verify quotes (code) -> classify (code) -> gaps (code).
 * Invariant: a Confirmed item always carries a quote that exists in `text`.
 */
export function buildAnalysis(
  text: string,
  projectType: ProjectTypeT,
  candidates: CandidateT[],
  demo = false,
): Analysis {
  const items: ReviewItem[] = [];
  const exactByItem = new Map<string, boolean>();
  const negatedByItem = new Map<string, boolean>();
  const seen = new Set<string>();
  let rejected = 0;
  let n = 0;

  for (const c of candidates) {
    const v = verifyQuote(text, c.quote);
    if (!v) {
      rejected++; // quote-or-nothing: unverifiable suggestions never reach the user as facts
      continue;
    }
    const key = `${c.category}:${v.start}:${v.end}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const flags = hedgeFlags(text, v.start, v.end, c.category);
    const status = c.status === "confirmed" && flags.length === 0 ? "confirmed" : "unclear";
    const id = `${status}-${c.category}-${n++}`;
    items.push({
      id,
      status,
      category: c.category,
      label: c.label,
      quote: v.text,
      start: v.start,
      end: v.end,
      note:
        status === "confirmed"
          ? "Stated in the client's own words."
          : flags.length
            ? `Vague or conditional wording: ${flags.map((f) => `"${f}"`).join(", ")}.`
            : c.reason || "Mentioned but ambiguous.",
      flags,
    });
    exactByItem.set(id, c.exact);
    negatedByItem.set(id, c.negated);
  }

  const missing = (category: MissingCategory, label: string, priority: Priority, note: string) =>
    items.push({
      id: `missing-${category}`,
      status: "missing",
      category,
      label,
      quote: null,
      start: null,
      end: null,
      priority,
      note,
      flags: [],
    });

  const has = (cat: Category) => items.filter((i) => i.category === cat && i.status !== "missing");
  const orderingConfirmed = has("online_ordering").some((i) => i.status === "confirmed" && !negatedByItem.get(i.id));
  const orderingDeclined = has("online_ordering").some((i) => i.status === "confirmed" && negatedByItem.get(i.id));

  for (const e of checklistFor(projectType)) {
    const found = has(e.category);
    if (found.length === 0) {
      if (e.category === "payment") {
        if (orderingDeclined) continue;
        missing("payment", e.label, orderingConfirmed ? "Blocking" : "Conditional", orderingConfirmed ? "Online ordering is stated, so a payment method is needed." : "Needed only if online ordering or booking is in scope.");
      } else {
        missing(e.category, e.label, e.priority, "Not stated in the request.");
      }
      continue;
    }
    const ex = EXACT_CATEGORIES[e.category as keyof typeof EXACT_CATEGORIES];
    if (ex) {
      const confirmed = found.filter((i) => i.status === "confirmed");
      if (confirmed.length > 0 && !confirmed.some((i) => exactByItem.get(i.id))) {
        missing(ex.missing, ex.label, ex.priority, "A general statement was made, but no specific value.");
      }
    }
  }

  items.sort(
    (a, b) =>
      ORDER[a.status] - ORDER[b.status] ||
      (a.priority ? PRIO[a.priority] : 0) - (b.priority ? PRIO[b.priority] : 0) ||
      (a.start ?? 0) - (b.start ?? 0),
  );
  return { items, rejected, demo };
}

export async function analyze(text: string, projectType: ProjectTypeT, extract: Extractor, demo = false): Promise<Analysis> {
  const candidates = await extract(text, projectType);
  return buildAnalysis(text, projectType, candidates, demo);
}
