import { describe, expect, it } from "vitest";
import { buildAnalysis } from "../src/lib/analyze";
import { detectContradictions } from "../src/lib/contradictions";
import { parseCandidates } from "../src/lib/llm";
import { buildPrintHtml } from "../src/lib/pdf";
import type { Category } from "../src/lib/schema";

const item = (text: string, category: Category = "online_ordering", negated = false) =>
  buildAnalysis(text, "website", [{ category, label: "x", quote: text, status: "confirmed", exact: true, negated, reason: "" }]).items.find((i) => i.quote)!;

describe("audit regressions", () => {
  it.each([
    "we’ll see about online ordering",
    "We may need online ordering",
    "We haven't decided about online ordering",
    "Should we add online ordering?",
  ])("keeps %s Unclear", (t) => expect(item(t).status).toBe("unclear"));

  it("handles both nukta forms", () => {
    for (const t of ["थो\u095Cा बजट है 5000", "थो\u0921\u093Cा बजट है 5000"]) expect(item(t, "budget").status).toBe("unclear");
  });
  it("applies a trailing 'maybe later'", () => {
    const r = buildAnalysis("Online ordering, maybe later", "website", [{ category: "online_ordering", label: "x", quote: "Online ordering", status: "confirmed", exact: false, negated: false, reason: "" }]);
    expect(r.items.find((i) => i.quote)!.status).toBe("unclear");
  });
  it("does not treat a date in May or a polite request as a hedge", () => {
    expect(item("Launch on 3 May", "launch_date").status).toBe("confirmed");
    expect(item("Can you build me a website?", "deliverable").status).toBe("confirmed");
  });
  it.each(["We don’t need online ordering", "ऑनलाइन ऑर्डर नहीं चाहिए"])("reads %s as declined", (t) => expect(item(t, "online_ordering", true).negated).toBe(true));
  it("finds Hindi budget and curly-apostrophe feature conflicts", () => {
    expect(detectContradictions(["बजट 20 हजार है।", "बजट 90 हज\u093Cार है।"])).toHaveLength(1);
    expect(detectContradictions(["बजट 20 हजार है।", "बजट 20,000 रुपये है।"])).toHaveLength(0);
    expect(detectContradictions(["We want online payments. We don’t want online payments."])).toHaveLength(1);
  });
  it("skips one bad candidate but rejects an all-bad response", () => {
    const good = { category: "budget", label: "b", quote: "₹5000", status: "confirmed" };
    const bad = { ...good, quote: "a" };
    expect(parseCandidates(JSON.stringify({ candidates: [good, bad] }))).toHaveLength(1);
    expect(() => parseCandidates(JSON.stringify({ candidates: [bad] }))).toThrow(/candidates\.0\.quote/);
  });
  it("prints the edited brief, escaped", () => {
    const html = buildPrintHtml({ items: [], rows: [], questions: [], conflicts: [], status: "s", date: "d", editedBrief: "My <b>edit</b>" });
    expect(html).toContain("My &#60;b&#62;edit");
    expect(html).toContain("Confirmed scope");
  });
});
