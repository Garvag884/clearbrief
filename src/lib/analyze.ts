import { checklistFor, EXACT_CATEGORIES } from "./checklist";
import { hedgeFlags } from "./classify";
import type { Analysis, CandidateT, Category, MissingCategory, Priority, ProjectTypeT, ReviewItem } from "./schema";
import { verifyQuote } from "./verify";

export type Extractor = (text: string, projectType: ProjectTypeT) => Promise<CandidateT[]>;

/** Code-side sanity checks on AI output. They can only demote (to Unclear) or narrow flags, never promote. */
const WORDCHAR = /[\p{L}\p{N}]/u;
/** A quote must not start or end inside a word ("web" inside "website"). Short whole-word quotes like "UPI" or "3 March" are fine. */
function cutsWord(text: string, start: number, end: number): boolean {
  return (start > 0 && WORDCHAR.test(text[start - 1]) && WORDCHAR.test(text[start])) || (end < text.length && WORDCHAR.test(text[end]) && WORDCHAR.test(text[end - 1]));
}
const NUMBERISH = /\d|\b(one|two|three|four|five|six|seven|eight|nine|ten|hundred|thousand|lakh|crore|monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|today)\b/i;
const NEGATION = /\b(no|not|without|never|none|nahi|don'?t|do not|doesn'?t|does not)\b|n't/i;
const CATEGORY_EVIDENCE: Partial<Record<Category, RegExp>> = {
  launch_date: /\d|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*|\b(mon|tues|wednes|thurs|fri|satur|sun)day|today|tomorrow|week|month|year|day|deadline|launch|live|before|by|until|till|diwali|eid|holi|christmas|festival|season|asap|soon|quarter/i,
  budget: /\d|₹|\$|\brs\b|\binr\b|usd|rupee|dollar|lakh|crore|budget|\bk\b|pay|price|cost|afford|spend/i,
  payment: /upi|card|paypal|stripe|razorpay|paytm|gpay|cash|\bcod\b|net ?banking|wallet|bank|pay|credit|debit/i,
  online_ordering: /order|book|checkout|cart|shop|store|buy|sell|donat|reserv|appointment|payment|subscri|commerce|purchase/i,
  domain_hosting: /domain|host|\.com|\.in\b|godaddy|hostinger|namecheap|vercel|wordpress|server|dns/i,
};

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
    let guard = "";
    if (c.status === "confirmed" && flags.length === 0) {
      if (cutsWord(text, v.start, v.end)) guard = "Quote starts or ends inside a word.";
      else if (CATEGORY_EVIDENCE[c.category] && !CATEGORY_EVIDENCE[c.category]!.test(v.text)) guard = `Quote does not clearly state ${c.label.toLowerCase()}.`;
      if (guard) flags.push("needs reviewer check");
    }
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
          : guard
            ? guard
            : flags.length
            ? `Vague or conditional wording: ${flags.map((f) => `"${f}"`).join(", ")}.`
            : c.reason || "Mentioned but ambiguous.",
      flags,
    });
    // AI flags are only trusted when the verified text backs them up.
    exactByItem.set(id, c.exact && NUMBERISH.test(v.text));
    negatedByItem.set(id, c.negated && NEGATION.test(text.slice(Math.max(0, v.start - 30), v.end)));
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
