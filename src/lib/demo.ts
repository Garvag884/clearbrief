import { normalizePlain } from "./normalize";
import type { CandidateT } from "./schema";

export const SAMPLE_TEXT =
  "Hi, I run a bakery in Pune. I need a website, something modern. Maybe online ordering too. I'd like it live before Diwali.";

const c = (p: Partial<CandidateT> & Pick<CandidateT, "category" | "label" | "quote" | "status">): CandidateT => ({
  exact: false,
  negated: false,
  reason: "",
  ...p,
});

/**
 * DEMO ONLY: canned extraction for the built-in sample so the app works without an API key.
 * It still runs through the real verifier/classifier. The last candidate is deliberately
 * unverifiable to show the quote-or-nothing rule discarding it.
 */
export const DEMO_CANDIDATES: CandidateT[] = [
  c({ category: "business_context", label: "Client runs a bakery in Pune", quote: "I run a bakery in Pune", status: "confirmed" }),
  c({ category: "deliverable", label: "A website", quote: "I need a website", status: "confirmed" }),
  c({ category: "launch_date", label: "Live before Diwali", quote: "live before Diwali", status: "confirmed" }),
  c({ category: "design_style", label: "Modern look", quote: "something modern", status: "unclear", reason: "Subjective." }),
  c({ category: "online_ordering", label: "Online ordering", quote: "Maybe online ordering too", status: "confirmed" }),
  c({ category: "budget", label: "Budget of 50,000 rupees", quote: "Budget is 50,000 rupees", status: "confirmed", exact: true }),
];

export function isSample(text: string): boolean {
  return normalizePlain(text) === normalizePlain(SAMPLE_TEXT);
}
