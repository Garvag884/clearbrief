import { describe, expect, it } from "vitest";
import { buildAnalysis } from "@/lib/analyze";
import { DEMO_CANDIDATES, SAMPLE_TEXT } from "@/lib/demo";
import { parseCandidates } from "@/lib/llm";
import { buildBrief, buildQuestions } from "@/lib/outputs";
import { verifyQuote } from "@/lib/verify";
import type { CandidateT } from "@/lib/schema";

const c = (p: Partial<CandidateT> & Pick<CandidateT, "category" | "quote">): CandidateT => ({
  label: "x", status: "confirmed", exact: false, negated: false, reason: "", ...p,
});

describe("verifyQuote", () => {
  it("matches exact text and returns original offsets", () => {
    const t = "Hi,  I need   a website.";
    const v = verifyQuote(t, "I need a website");
    expect(v && t.slice(v.start, v.end)).toBe("I need   a website");
  });
  it("handles curly quotes and case", () => {
    expect(verifyQuote("We’d like it LIVE soon", "we'd like it live")).not.toBeNull();
  });
  it("rejects paraphrase, invented and too-short quotes", () => {
    const t = "I need a website for my bakery";
    expect(verifyQuote(t, "I want a web page")).toBeNull();
    expect(verifyQuote(t, "budget is 50000")).toBeNull();
    expect(verifyQuote(t, "I")).toBeNull();
  });
});

describe("pipeline invariants", () => {
  it("every Confirmed item has a verified quote", () => {
    const a = buildAnalysis(SAMPLE_TEXT, "website", DEMO_CANDIDATES, true);
    for (const i of a.items.filter((x) => x.status === "confirmed")) {
      expect(i.quote).toBeTruthy();
      expect(SAMPLE_TEXT.slice(i.start!, i.end!)).toBe(i.quote);
    }
  });
  it("drops unverifiable quotes and counts them", () => {
    const a = buildAnalysis(SAMPLE_TEXT, "website", DEMO_CANDIDATES, true);
    expect(a.rejected).toBe(1);
    expect(a.items.some((i) => i.category === "budget" && i.status !== "missing")).toBe(false);
  });
  it("hedge forces Unclear even if AI says confirmed", () => {
    const a = buildAnalysis(SAMPLE_TEXT, "website", DEMO_CANDIDATES, true);
    expect(a.items.find((i) => i.category === "online_ordering")?.status).toBe("unclear");
    expect(a.items.find((i) => i.category === "design_style")?.status).toBe("unclear");
    expect(a.items.find((i) => i.category === "deliverable")?.status).toBe("confirmed");
  });
  it("undated event yields Missing exact date; absent categories are Missing", () => {
    const a = buildAnalysis(SAMPLE_TEXT, "website", DEMO_CANDIDATES, true);
    const miss = a.items.filter((i) => i.status === "missing").map((i) => i.category);
    expect(miss).toEqual(expect.arrayContaining(["launch_date_exact", "budget", "pages", "domain_hosting", "content_owner"]));
  });
  it("payment is Blocking only when ordering is confirmed", () => {
    const t = "We need online ordering for our shop. I need a website.";
    const a = buildAnalysis(t, "website", [c({ category: "online_ordering", quote: "need online ordering" })], false);
    expect(a.items.find((i) => i.category === "payment")?.priority).toBe("Blocking");
    const b = buildAnalysis("I need a website", "website", [], false);
    expect(b.items.find((i) => i.category === "payment")?.priority).toBe("Conditional");
  });
  it("negated ordering skips payment", () => {
    const t = "No online ordering needed.";
    const a = buildAnalysis(t, "website", [c({ category: "online_ordering", quote: "No online ordering", negated: true })], false);
    expect(a.items.some((i) => i.category === "payment")).toBe(false);
  });
  it("empty extraction -> all-Missing, no crash", () => {
    const a = buildAnalysis("hello there", "website", [], false);
    expect(a.items.every((i) => i.status === "missing")).toBe(true);
  });
  it("brief marks open items 'To be confirmed'; questions quote client", () => {
    const a = buildAnalysis(SAMPLE_TEXT, "website", DEMO_CANDIDATES, true);
    expect(buildBrief(a.items, "website")).toContain("To be confirmed");
    expect(buildQuestions(a.items).some((q) => q.text.includes("something modern"))).toBe(true);
  });
});

describe("Zod boundary", () => {
  it("rejects malformed model output", () => {
    expect(() => parseCandidates("not json")).toThrow();
    expect(() => parseCandidates('{"candidates":[{"category":"hack","quote":"x"}]}')).toThrow();
  });
  it("rejects model-supplied 'missing' status", () => {
    const bad = '{"candidates":[{"category":"budget","label":"b","quote":"abc","status":"missing"}]}';
    expect(() => parseCandidates(bad)).toThrow();
  });
  it("accepts valid output", () => {
    const ok = 'x {"candidates":[{"category":"budget","label":"b","quote":"abc","status":"confirmed"}]} y';
    expect(parseCandidates(ok)).toHaveLength(1);
  });
});
