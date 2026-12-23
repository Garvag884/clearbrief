import { describe, it, expect } from "vitest";
import { buildAnalysis } from "@/lib/analyze";
import type { CandidateT } from "@/lib/schema";

const cand = (category: CandidateT["category"], label: string, quote: string): CandidateT => ({
  category, label, quote, status: "confirmed", exact: false, negated: false, reason: "",
});
const statusOf = (text: string, c: CandidateT) => buildAnalysis(text, "website", [c], false).items.find((i) => i.category === c.category)!.status;

describe("casual / Gen Z wording", () => {
  const hedged: [string, CandidateT][] = [
    ["ig we need a website", cand("deliverable", "Website", "we need a website")],
    ["idk we want a website", cand("deliverable", "Website", "we want a website")],
    ["we prolly want online ordering", cand("online_ordering", "Ordering", "want online ordering")],
    ["lowkey want a blog page", cand("pages", "Blog", "want a blog page")],
    ["imo we need a shop page", cand("pages", "Shop", "we need a shop page")],
    ["need it kinda soon", cand("launch_date", "Soon", "need it kinda soon")],
    ["budget is 20k ish", cand("budget", "Budget", "budget is 20k ish")],
    ["design should be whatever, ukw", cand("design_style", "Design", "design should be whatever")],
  ];
  it.each(hedged)("hedged slang demotes to Unclear: %s", (text, c) => {
    expect(statusOf(text, c)).toBe("unclear");
  });

  const plain: [string, CandidateT][] = [
    ["ngl I need a website", cand("deliverable", "Website", "I need a website")],
    ["tbh we run a bakery in Pune", cand("business_context", "Bakery", "we run a bakery in Pune")],
    ["icl we need a website", cand("deliverable", "Website", "we need a website")],
    ["fr we need a website", cand("deliverable", "Website", "we need a website")],
    ["lmk when ready. We need a website", cand("deliverable", "Website", "We need a website")],
    ["we need a bigger website", cand("deliverable", "Website", "we need a bigger website")],
  ];
  it.each(plain)("fillers and look-alike words do not demote: %s", (text, c) => {
    expect(statusOf(text, c)).toBe("confirmed");
  });
});
