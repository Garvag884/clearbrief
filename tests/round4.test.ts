import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { analyze, buildAnalysis } from "@/lib/analyze";
import { detectContradictions } from "@/lib/contradictions";
import { extractCandidates } from "@/lib/llm";
import { applyReply } from "@/lib/merge";
import { buildChecklist, buildQuestions, formatQuestionsMessage, QUESTIONS_INTRO } from "@/lib/outputs";
import { buildPrintHtml } from "@/lib/pdf";
import { readiness } from "@/lib/readiness";
import { withRules } from "@/lib/rules";
import { verifyQuote } from "@/lib/verify";
import { AnalysisResponse, SAVED_REVIEW_VERSION, SavedReview, type ProjectTypeT, type ReviewItem } from "@/lib/schema";

const { samples } = JSON.parse(readFileSync("eval/samples.json", "utf8")) as {
  samples: { id: string; text: string; projectType?: ProjectTypeT; contradictions?: number; expected: { confirmed: string[] } }[];
};
const rulesOnly = (text: string, type: ProjectTypeT = "website") => analyze(text, type, withRules(async () => []));
const regressions = JSON.parse(readFileSync("eval/regression_samples.json", "utf8")) as {
  contradictions: { id: string; text: string; expected: number }[];
  unclear: { id: string; text: string; category: "deliverable" | "budget" | "online_ordering"; quote: string }[];
  invalidDates: { id: string; text: string; quote: string; exact: boolean }[];
  businessContext: { id: string; text: string; quote: string; expectedConfirmed: boolean }[];
};
const confirmed = (items: ReviewItem[]) => items.filter((i) => i.status === "confirmed").map((i) => i.category);
const byId = (id: string) => samples.find((s) => s.id === id)!;

describe("rule backstop", () => {
  it("adds no false-Confirmed on any of the 20 samples", async () => {
    for (const s of samples) {
      const a = await rulesOnly(s.text, s.projectType);
      for (const c of confirmed(a.items)) expect(s.expected.confirmed, `${s.id}:${c}`).toContain(c);
    }
  });
  it.each([
    ["S3", ["deliverable"]],
    ["S4", ["design_style"]],
    ["S5", ["deliverable", "business_context", "launch_date"]],
    ["S7", ["deliverable", "business_context", "online_ordering", "domain_hosting"]],
  ])("recovers %s even if the model returns nothing", async (id, cats) => {
    expect(confirmed((await rulesOnly(byId(id).text)).items)).toEqual(expect.arrayContaining(cats));
  });
  it.each(["We don't need a website.", "Do you need a website?", "I already have a website.", "If we need a website, I will call."])("does not confirm a deliverable from: %s", async (t) => {
    expect(confirmed((await rulesOnly(t)).items)).not.toContain("deliverable");
  });
});

describe("product versus business", () => {
  const run = (text: string, quote: string) => buildAnalysis(text, "website", [{ category: "business_context", label: "b", quote, status: "confirmed", exact: false, negated: false, reason: "" }]);
  it("S8: does not treat a product category as business context", () => {
    expect(confirmed(run(byId("S8").text, "E-commerce site for sneakers").items)).not.toContain("business_context");
  });
  it("does not infer a business from a requested product category", () => {
    expect(confirmed(run("I need an e-commerce site for sneakers", "I need an e-commerce site for sneakers").items)).not.toContain("business_context");
  });
  it.each(["Website for my sneaker store", "Website for a dental clinic"])("keeps %s", (t) => expect(confirmed(run(t, t).items)).toContain("business_context"));
});

describe("corrections and new conflict types", () => {
  it.each(samples.filter((s) => s.id === "S17" || s.id === "S20"))("$id: a correction is not an open contradiction", (s) => expect(detectContradictions([s.text])).toHaveLength(0));
  it("demotes the old value if the new one was not extracted", () => {
    const text = "Launch on 1 April. Actually the launch is on 20 April.";
    const a = buildAnalysis(text, "website", [{ category: "launch_date", label: "d", quote: "Launch on 1 April", status: "confirmed", exact: true, negated: false, reason: "" }]);
    expect(confirmed(a.items)).not.toContain("launch_date");
  });
  it("replaces a value corrected in a reply and reports it", () => {
    const c = (quote: string) => ({ category: "launch_date" as const, label: quote, quote, status: "confirmed" as const, exact: true, negated: false, reason: "" });
    const first = buildAnalysis("Launch on 1 April.", "website", [c("Launch on 1 April")]);
    const reply = "Sorry, launch on 20 April.";
    const r = applyReply(first.items, ["Launch on 1 April."], reply, buildAnalysis(reply, "website", [c("launch on 20 April")]), "website");
    expect(r.diff.conflicts).toHaveLength(0);
    expect(r.diff.replaced).toHaveLength(1);
    expect(r.items.filter((i) => i.status === "confirmed").map((i) => i.quote)).toEqual(["launch on 20 April"]);
  });
  it.each([
    "We need 3 pages. We need 8 pages.",
    "Colours should be blue. The theme colour is red.",
    "I want a dark theme. Use a light theme.",
    "We need a mobile app. We don't need an app.",
  ])("flags: %s", (t) => expect(detectContradictions([t])).toHaveLength(1));
  it.each([
    "We need 3 pages. Those three pages are enough.",
    "Colours should be blue and white. White colour for the background.",
    "I don't want a flashy site. Keep it minimal.",
    "We have no website. We need a website.",
  ])("does not flag: %s", (t) => expect(detectContradictions([t])).toHaveLength(0));
});

describe("provider cancellation and timeout", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
  const hang = () => vi.fn((_u: string, o: RequestInit) => new Promise((_r, reject) => o.signal!.addEventListener("abort", () => reject(Object.assign(new Error("a"), { name: "AbortError" })))));
  it("times out a hanging request", async () => {
    vi.stubEnv("GEMINI_API_KEY", "k");
    vi.useFakeTimers();
    vi.stubGlobal("fetch", hang());
    const p = extractCandidates("x", "website").catch((e) => e);
    await vi.advanceTimersByTimeAsync(26_000);
    expect((await p).code).toBe("timeout");
  });
  it("stops when the caller cancels", async () => {
    vi.stubEnv("GEMINI_API_KEY", "k");
    const f = hang();
    vi.stubGlobal("fetch", f);
    const ctrl = new AbortController();
    const p = extractCandidates("x", "website", undefined, ctrl.signal).catch((e) => e);
    ctrl.abort();
    expect((await p).code).toBe("timeout");
    expect(f).toHaveBeenCalledTimes(1);
  });
});

describe("PDF for every project type", () => {
  it.each(["website", "general", "logo_branding"] as const)("%s separates Unclear and Missing and escapes long text", async (type) => {
    const a = await rulesOnly("Need a website asap.", type);
    const html = buildPrintHtml({ items: a.items, rows: buildChecklist(a.items, type), questions: buildQuestions(a.items, type), conflicts: [], status: "s", date: "d", editedBrief: "<x>".repeat(500) });
    for (const h of ["Confirmed scope", "Unclear:", "Missing:", "responsibilities"]) expect(html).toContain(h);
    expect(html).not.toContain("<x>");
  });
});

describe("regression fixes (verify, rules, schema, contradictions)", () => {
  it("rejects substring-only matches inside a longer word", () => {
    expect(verifyQuote("happy", "app")).toBeNull();
    expect(verifyQuote("We are happy with the app.", "app")?.text).toBe("app");
  });

  it("recovers S7 business_context even if the model returned Unclear", async () => {
    const s7 = byId("S7");
    const a = await analyze(s7.text, "website", withRules(async () => [
      { category: "business_context", label: "Handmade candles", quote: "I sell handmade candles on Instagram", status: "unclear", exact: false, negated: false, reason: "unclear" },
    ]));
    expect(confirmed(a.items)).toContain("business_context");
  });

  it("validates AnalysisResponse strictly", () => {
    expect(AnalysisResponse.safeParse({ items: [{ id: "1", status: "confirmed", category: "not_a_real_cat", label: "x", quote: "abc", start: 0, end: 3, note: "", flags: [] }], rejected: 0, demo: false, nearMisses: [] }).success).toBe(false);
    expect(AnalysisResponse.safeParse({ items: [{ id: "1", status: "missing", category: "budget", label: "Budget", quote: "abc", start: 0, end: 3, priority: "Blocking", note: "", flags: [] }], rejected: 0, demo: false, nearMisses: [] }).success).toBe(false);
    expect(AnalysisResponse.safeParse({ items: [{ id: "1", status: "confirmed", category: "budget", label: "Budget", quote: "abc", start: 5, end: 2, note: "", flags: [] }], rejected: 0, demo: false, nearMisses: [] }).success).toBe(false);
    expect(AnalysisResponse.safeParse({ items: [], rejected: -1, demo: false, nearMisses: [] }).success).toBe(false);
  });

  it("validates SavedReview version and checklist rows", () => {
    const base = { version: SAVED_REVIEW_VERSION, text: "Need a website", analysedType: "website", result: { items: [], rejected: 0, demo: false, nearMisses: [] }, items: [], messages: ["Need a website"], nearMisses: [], dropped: 0, resolved: [], brief: "", briefDirty: false, rows: [{ id: "r1", text: "Homepage", confirmed: false }], rowsDirty: false };
    expect(SavedReview.safeParse(base).success).toBe(true);
    expect(SavedReview.safeParse({ ...base, version: 999 }).success).toBe(false);
    expect(SavedReview.safeParse({ ...base, rows: [{ id: "r1", text: 123, confirmed: false }] }).success).toBe(false);
  });

  it("handles correction chains, multi-reply conflicts, and overlapping colours", () => {
    expect(detectContradictions(["Launch on 1 April.", "Actually, launch on 10 April.", "Sorry, launch on 20 April."])).toHaveLength(0);
    expect(detectContradictions(["Budget is 40k.", "We need 5 pages.", "Our budget is 90k."]).map((c) => c.kind)).toEqual(["budget"]);
    expect(detectContradictions(["Colours should be blue and white.", "Blue colour for buttons."])).toHaveLength(0);
  });
});


describe("adversarial final regressions", () => {
  it.each(regressions.unclear)("$id remains Unclear", ({ text, category, quote }) => {
    const result = buildAnalysis(text, "website", [{ category, label: category, quote, status: "confirmed", exact: false, negated: false, reason: "" }]);
    expect(result.items.find((i) => i.quote)?.status).toBe("unclear");
  });

  it.each(regressions.contradictions)("$id has expected conflict count", ({ text, expected }) => {
    expect(detectContradictions([text])).toHaveLength(expected);
  });

  it.each(regressions.invalidDates)("$id is not accepted as an exact date", ({ text, quote, exact }) => {
    const result = buildAnalysis(text, "website", [{ category: "launch_date", label: "Launch date", quote, status: "confirmed", exact: true, negated: false, reason: "" }]);
    expect(result.items.find((i) => i.quote)?.exact).toBe(exact);
  });

  it.each(regressions.businessContext)("$id does not infer a business from product category", ({ text, quote, expectedConfirmed }) => {
    const result = buildAnalysis(text, "website", [{ category: "business_context", label: "Business context", quote, status: "confirmed", exact: false, negated: false, reason: "" }]);
    expect(confirmed(result.items).includes("business_context")).toBe(expectedConfirmed);
  });
});

describe("completeness indicator and Copy All formatting", () => {
  it("counts confirmed Blocking/Important requirement areas accurately", () => {
    const empty = buildAnalysis("hello there", "website", [], false);
    const r0 = readiness(empty.items, 0, "website");
    expect(r0.requiredConfirmed).toBe(0);
    expect(r0.requiredTotal).toBeGreaterThan(0);

    const ordered = buildAnalysis("Need a website. We need online ordering.", "website", [
      { category: "deliverable", label: "Website", quote: "Need a website", status: "confirmed", exact: false, negated: false, reason: "" },
      { category: "online_ordering", label: "Online ordering", quote: "online ordering", status: "confirmed", exact: false, negated: false, reason: "" },
    ]);
    const r1 = readiness(ordered.items, 0, "website");
    expect(r1.requiredConfirmed).toBe(2);
    expect(r1.requiredTotal).toBe(r0.requiredTotal + 1); // adds payment when ordering is confirmed
  });

  it("formats Copy All message with greeting, numbering, and every question", () => {
    const qs = [
      { id: "q1", text: "What exact date do you need?", priority: "Blocking" as const },
      { id: "q2", text: "What is your budget range?", priority: "Important" as const },
    ];
    const msg = formatQuestionsMessage(qs);
    expect(msg.startsWith(QUESTIONS_INTRO)).toBe(true);
    expect(msg).toContain("\n\n1. What exact date do you need?\n2. What is your budget range?");
  });
});
