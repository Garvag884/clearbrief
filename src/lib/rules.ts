import type { Extractor } from "./analyze";
import type { CandidateT, Category } from "./schema";

/**
 * Deterministic backstop for requirements the model sometimes drops. It only fills categories the model
 * left empty, and every quote still goes through verification, hedge detection and the evidence guards.
 */
const THING = "(?:website|web ?site|site|landing page|portfolio(?: website| site)?|online (?:shop|store)|logo|app)";
const RULES: Array<[Category, string, RegExp]> = [
  ["deliverable", "Requested deliverable", new RegExp(`^(?:(?:hi|hello|yo)[,!]?\\s+)?(?:(?:i|we)\\s+)?(?:need|want)\\s+(?:a |an )?(?:new )?(?:[\\w-]+ )?${THING}\\b`, "i")],
  ["deliverable", "Requested deliverable", new RegExp(`^(?:a |an )?${THING}(?= for (?:our|my)\\b)`, "i")],
  ["online_ordering", "Online shop", /\b(?:need|want)\s+an?\s+online (?:shop|store)\b/i],
  ["business_context", "Client's business", /\bi sell [^.!?,;]+|\bour saas product\b[^.!?;]*/i],
  ["design_style", "Visual style", /\bkeep it (?:simple|clean|minimal|modern)(?: and (?:simple|clean|minimal|modern))?\b|\bcolou?rs? should be [^.!?,;]+/i],
  ["domain_hosting", "Existing domain or hosting", /\b(?:domain|hosting) (?:i|we) already have[^.!?,;]*|\b(?:i|we) already have (?:a |the )?(?:domain|hosting)[^.!?,;]*/i],
  ["budget", "Willing to pay", /\b(?:i|we) can pay (?:well|good)\b/i],
  ["launch_date", "Launch timing", /\blaunch (?:on )?\d{1,2}(?:st|nd|rd|th)? (?:january|february|march|april|may|june|july|august|september|october|november|december)\b|\basap\b/i],
];
const DECLINED = /\b(?:no|not|don'?t|do not|never|without)\b|nahi|नहीं/i;

// A hedged payment mention the model drops would otherwise vanish when online ordering is declined.
const PAYMENT = /\b(?:upi|razorpay|paytm|(?:online|card) payments?)\b/i;
const HEDGED = /\b(?:maybe|might|may|possibly|perhaps|later|shayad)\b|शायद/i;

export function ruleCandidates(text: string): CandidateT[] {
  const out: CandidateT[] = [];
  for (const m of text.matchAll(/[^.!?\n।]+[.!?।]?/g)) {
    const sentence = m[0].trim();
    if (sentence.endsWith("?")) continue;
    const pay = sentence.match(PAYMENT);
    if (pay && HEDGED.test(sentence) && !out.some((c) => c.category === "payment")) {
      const before = sentence.slice(0, pay.index).split(/[,;]|\bbut\b/i).pop() ?? "";
      if (!DECLINED.test(before)) {
        out.push({ category: "payment", label: "Payment method", quote: sentence.replace(/[.!।]+$/, ""), status: "unclear", exact: false, negated: false, reason: "Payment is mentioned, but not settled." });
      }
    }
    for (const [category, label, re] of RULES) {
      const hit = sentence.replace(/’/g, "'").match(re);
      if (!hit || out.some((c) => c.category === category)) continue;
      const beforeClause = sentence.slice(0, hit.index! + hit[0].length).split(/[,;]|\bbut\b/i).pop() ?? "";
      if (DECLINED.test(beforeClause)) continue;
      const quote = sentence.slice(hit.index!, hit.index! + hit[0].length);
      out.push({ category, label, quote, status: "confirmed", exact: category === "launch_date" && !/^asap$/i.test(quote), negated: false, reason: "" });
    }
  }
  return out;
}

export const withRules = (extract: Extractor): Extractor => async (text, projectType) => {
  const model = await extract(text, projectType);
  const confirmed = new Set(model.filter((c) => c.status === "confirmed").map((c) => c.category));
  const modelPayment = model.some((c) => c.category === "payment");
  const backstop = ruleCandidates(text).filter((c) => !confirmed.has(c.category) && !(c.category === "payment" && modelPayment));
  return [...backstop, ...model];
};
