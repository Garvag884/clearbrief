import { afterEach, describe, expect, it, vi } from "vitest";
import { buildAnalysis } from "@/lib/analyze";
import { checklistFor } from "@/lib/checklist";
import { hedgeFlags } from "@/lib/classify";
import { detectContradictions, spanKey } from "@/lib/contradictions";
import { DEMO_SAMPLES, demoCandidatesFor } from "@/lib/demo";
import { extractCandidates } from "@/lib/llm";
import { applyReply, isRepeat, resolveContradiction } from "@/lib/merge";
import { buildBrief, buildChecklist, buildQuestions } from "@/lib/outputs";
import { buildPrintHtml } from "@/lib/pdf";
import { readiness } from "@/lib/readiness";
import { AnalyzeRequest, type Category, type CandidateT, type ProjectTypeT } from "@/lib/schema";
import { nearMiss, verifyQuote } from "@/lib/verify";

const c = (category: Category, quote: string, extra: Partial<CandidateT> = {}): CandidateT => ({
  category, quote, label: category, status: "confirmed", exact: false, negated: false, reason: "", ...extra,
});
const start = (text: string, cands: CandidateT[], type: ProjectTypeT = "website") => buildAnalysis(text, type, cands);
function reply(text: string, cands: CandidateT[], r: string, rc: CandidateT[]) {
  const a = start(text, cands);
  return applyReply(a.items, [text], r, start(r, rc), "website");
}
const flags = (t: string, cat: Category = "pages") => hedgeFlags(t, 0, t.length, cat);
const find = (items: ReturnType<typeof start>["items"], cat: string) => items.filter((i) => i.category === cat);

describe("near-miss quotes", () => {
  const text = "I need a website. Please launch it on 1 November.";
  it("returns the closest source span for a slightly altered quote", () => {
    expect(nearMiss(text, "Please launch on 1 November")?.text).toBe("Please launch it on 1 November");
  });
  it("ignores unrelated and one-word quotes", () => {
    expect(nearMiss(text, "Budget is 50,000 rupees")).toBeNull();
    expect(nearMiss(text, "websit")).toBeNull();
  });
  it("is reported as a warning and never as evidence", () => {
    const a = start(text, [c("launch_date", "Please launch on 1 November"), c("budget", "Budget is 90k")]);
    expect(a.rejected).toBe(2);
    expect(a.nearMisses).toHaveLength(1);
    expect(a.items.every((i) => i.status === "missing")).toBe(true);
    expect(verifyQuote(text, a.nearMisses[0].closest)).not.toBeNull();
  });
});

describe("Hinglish hedges", () => {
  it.each([
    "thoda modern", "dekhte hain", "baad me dekh lenge", "lagbhag 5 pages", "shayad checkout", "shaayad", "pata nahi",
    "baad mein bataunga", "agar ho sake to blog", "try karenge", "kuch pages", "soch rahe hain", "thoda confuse hu", "approx 5",
  ])("flags %s", (t) => expect(flags(t).length).toBeGreaterThan(0));
  it.each([
    "sab kuch ready hai", "bahut kuch hai", "kuch nahi chahiye", "kuchipudi classes", "Thodapally branch",
    "approval page", "confusion free checkout", "Takshila school site",
  ])("does not flag %s", (t) => expect(flags(t)).toEqual([]));
  it("treats tak as a budget ceiling but not as a date hedge", () => {
    expect(flags("50k tak", "budget")).toContain("tak");
    expect(flags("Friday tak chahiye", "launch_date")).toEqual([]);
  });
  it("demotes a confirmed Hinglish statement", () => {
    const a = start("Website chahiye, shayad online ordering bhi", [c("online_ordering", "online ordering")]);
    expect(find(a.items, "online_ordering")[0].status).toBe("unclear");
  });
});

describe("contradictions", () => {
  const kinds = (...m: string[]) => detectContradictions(m).map((x) => x.kind);
  it("finds different budgets, within one message or across replies", () => {
    expect(kinds("Budget is 40k. Our budget is 60,000 rupees.")).toEqual(["budget"]);
    expect(kinds("Budget is 40k. Actually our budget is 60,000 rupees.")).toEqual([]); // explicit correction
    expect(kinds("Budget is ₹40,000.", "Budget is 1 lakh.")).toEqual(["budget"]);
  });
  it("accepts equal amounts and ranges", () => {
    expect(kinds("Budget is 40k.", "Budget is ₹40,000.")).toEqual([]);
    expect(kinds("Budget between 2 and 3 lakh. We can spend 2.5 lakh.")).toEqual([]);
    expect(kinds("We have 10k followers. Budget is 40000 rupees.")).toEqual([]);
  });
  it("finds conflicting dates and date vs ASAP", () => {
    expect(kinds("Launch on 1 April.", "Launch on 15 April.")).toEqual(["date"]);
    expect(kinds("Need it ASAP. Launch by 15 January.")).toEqual(["date"]);
    expect(kinds("Launch on 3 March. We started on 1 April 2019.")).toEqual([]);
  });
  it("finds declined vs wanted, including a hedged later mention", () => {
    expect(kinds("No online ordering please. Maybe UPI checkout later.")).toEqual(["feature"]);
    expect(kinds("Online ordering nahi chahiye.", "We want online ordering.")).toEqual(["feature"]);
    expect(kinds("No online ordering. We want table booking online.")).toEqual([]);
    expect(kinds("Not sure about online payments. We want a site.")).toEqual([]);
  });
  it("lets a firm reply settle earlier hedged wording", () => {
    expect(kinds("Budget is around 40k.", "Budget is 45,000 rupees.")).toEqual([]);
    expect(kinds("Maybe online ordering.", "No online ordering.")).toEqual([]);
    expect(kinds("Budget is 40k.", "Maybe the budget is 60k.")).toEqual(["budget"]);
  });
});

describe("reply merge", () => {
  const text = "I need a website. Maybe online ordering. Budget is 40000 rupees.";
  const base = [c("deliverable", "I need a website"), c("online_ordering", "Maybe online ordering"), c("budget", "Budget is 40000 rupees", { exact: true })];
  it("moves open items to Confirmed only with a verified unhedged quote", () => {
    const m = reply(text, base, "Yes, we want online ordering. Launch on 1 May.", [
      c("online_ordering", "we want online ordering"), c("launch_date", "Launch on 1 May", { exact: true }), c("pages", "home and menu"),
    ]);
    expect(find(m.items, "online_ordering")).toMatchObject([{ status: "confirmed", source: 1 }]);
    expect(find(m.items, "launch_date")[0].status).toBe("confirmed");
    expect(find(m.items, "pages")[0].status).toBe("missing");
    expect(find(m.items, "payment")[0].priority).toBe("Blocking");
    expect(m.diff.confirmed).toHaveLength(2);
    expect(m.diff.dropped).toBe(1);
  });
  it("keeps a hedged reply Unclear", () => {
    const m = reply(text, base, "Shayad 1 May tak.", [c("launch_date", "1 May")]);
    expect(find(m.items, "launch_date")[0].status).toBe("unclear");
    expect(m.diff.unclear).toHaveLength(1);
  });
  it("never overwrites a Confirmed item; a conflict is flagged instead", () => {
    const m = reply(text, base, "Budget is 60000 rupees.", [c("budget", "Budget is 60000 rupees", { exact: true })]);
    expect(find(m.items, "budget").map((i) => i.status)).toEqual(["confirmed", "unclear"]);
    expect(find(m.items, "budget")[0].quote).toBe("Budget is 40000 rupees");
    expect(m.diff.conflicts).toHaveLength(1);
    const kept = resolveContradiction(m.items, m.diff.conflicts[0], "b", "website");
    expect(find(kept, "budget")).toMatchObject([{ status: "confirmed", quote: "Budget is 60000 rupees" }]);
  });
  it("keeps a conflicted quote out of agreed scope, and a resolved conflict stays resolved", () => {
    const m = reply(text, base, "Budget is 60000 rupees.", [c("budget", "Budget is 60000 rupees", { exact: true })]);
    const open = m.diff.conflicts;
    const agreed = buildBrief(m.items, "website", open).split("## To be confirmed")[0];
    expect(agreed).not.toContain("40000");
    expect(buildChecklist(m.items, "website", open).find((r) => r.id === "row-budget")?.confirmed).toBe(false);
    expect(buildQuestions(m.items, "website", open)[0].text).toContain("Which one is current?");
    const kept = resolveContradiction(m.items, open[0], "b", "website");
    const ignored = [spanKey("budget", open[0].a)];
    const again = "Yes, budget is 60000 rupees.";
    const next = applyReply(kept, m.messages, again, start(again, [c("budget", "budget is 60000 rupees", { exact: true })]), "website", ignored);
    expect(detectContradictions(next.messages, next.items, ignored)).toEqual([]);
  });
  it("handles a second reply without duplicating, and detects a repeated one", () => {
    const first = reply(text, base, "Pay by UPI.", [c("payment", "Pay by UPI")]);
    const second = applyReply(first.items, first.messages, "We pay by UPI only.", start("We pay by UPI only.", [c("payment", "pay by UPI")]), "website");
    expect(find(second.items, "payment")).toHaveLength(1);
    expect(new Set(second.items.map((i) => i.id)).size).toBe(second.items.length);
    expect(isRepeat(first.messages, "  pay by UPI.  ")).toBe(true);
  });
});

describe("readiness", () => {
  it("counts Blocking gaps, including topics that are only Unclear", () => {
    const a = start("I need a website. Launch ASAP. No online ordering.", [
      c("deliverable", "I need a website"), c("launch_date", "ASAP"), c("online_ordering", "No online ordering", { negated: true }),
    ]);
    expect(readiness(a.items, 0, "website")).toMatchObject({ ready: false, blocking: 1 });
  });
  it("is ready only with no gaps and no contradictions", () => {
    const a = start("I need a logo. Deliver on 3 March.", [c("deliverable", "I need a logo"), c("launch_date", "Deliver on 3 March", { exact: true })], "logo_branding");
    expect(readiness(a.items, 0, "logo_branding").label).toBe("Ready for preliminary estimate");
    expect(readiness(a.items, 1, "logo_branding").ready).toBe(false);
  });
});

describe("Logo & Branding", () => {
  const sample = DEMO_SAMPLES.find((s) => s.projectType === "logo_branding")!;
  const a = start(sample.text, sample.candidates, "logo_branding");
  it("is accepted by the API schema and has its own checklist", () => {
    expect(AnalyzeRequest.safeParse({ text: sample.text, projectType: "logo_branding" }).success).toBe(true);
    const cats = checklistFor("logo_branding").map((e) => e.category);
    expect(cats).toEqual(expect.arrayContaining(["file_formats", "colour_type", "usage_rights", "revisions"]));
    expect(cats).not.toContain("domain_hosting");
  });
  it("asks logo questions, never website ones", () => {
    const q = buildQuestions(a.items, "logo_branding").map((x) => x.text).join(" ");
    expect(q).toContain("revisions");
    expect(q).not.toMatch(/website|customers/);
  });
  it("demo reply confirms new items and flags the budget change", () => {
    const m = applyReply(a.items, [sample.text], sample.reply.text, start(sample.reply.text, demoCandidatesFor(sample.reply.text)!, "logo_branding"), "logo_branding");
    expect(find(m.items, "revisions")[0].status).toBe("confirmed");
    expect(m.diff.conflicts.map((x) => x.kind)).toEqual(["budget"]);
  });
});

describe("demo replies and export", () => {
  it("every demo reply merges and keeps every Confirmed quote exact", () => {
    for (const s of DEMO_SAMPLES) {
      const type = s.projectType ?? "website";
      const m = applyReply(start(s.text, s.candidates, type).items, [s.text], s.reply.text, start(s.reply.text, s.reply.candidates, type), type);
      expect(m.diff.confirmed.length).toBeGreaterThan(0);
      for (const i of m.items.filter((x) => x.status === "confirmed")) expect(m.messages[i.source ?? 0].slice(i.start!, i.end!)).toBe(i.quote);
    }
  });
  it("escapes client text in the printable page and lists conflicts", () => {
    const text = "I need <img src=x> website. Budget is 40k. Budget is 60k.";
    const a = start(text, [c("deliverable", "I need <img src=x> website", { label: "<script>x</script>" })]);
    const conflicts = detectContradictions([text]);
    const html = buildPrintHtml({ items: a.items, rows: buildChecklist(a.items, "website"), questions: buildQuestions(a.items), conflicts, status: "s", date: "d" });
    expect(html).not.toMatch(/<img|<script/);
    expect(html).toContain("Conflicts to resolve");
    expect(buildBrief(a.items, "website", conflicts)).toContain("## Conflicts to resolve");
  });
  it("rejects empty, whitespace-only and over-long input", () => {
    for (const text of ["", "    \n ", "a".repeat(4001)]) expect(AnalyzeRequest.safeParse({ text }).success).toBe(false);
  });
});

describe("provider retries", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.useRealTimers(); });
  it.each([429, 503])("retries HTTP %i and then succeeds", async (status) => {
    vi.useFakeTimers();
    vi.stubEnv("GEMINI_API_KEY", "test");
    vi.stubEnv("LLM_PROVIDER", "gemini");
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response("", { status }))
      .mockResolvedValueOnce(Response.json({ candidates: [{ content: { parts: [{ text: '{"candidates":[]}' }] } }] }));
    vi.stubGlobal("fetch", fetch);
    const result = extractCandidates("need website", "website");
    await vi.runAllTimersAsync();
    await expect(result).resolves.toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});

describe("regression fixes (BUG 1 & BUG 2)", () => {
  it("preserves UTF-16 offsets after emoji in evidence highlighting", () => {
    const text = "Hi 👋 I need a website.";
    const v = verifyQuote(text, "I need a website");
    expect(v).not.toBeNull();
    expect(text.slice(v!.start, v!.end)).toBe("I need a website");
  });

  it("demotes quotes assigned to an unrelated category to unclear", () => {
    const text = "Hi, we want a clean modern look. Call me tomorrow.";
    const a = start(text, [
      c("business_context", "Call me tomorrow"),
      c("pages", "clean modern look"),
      c("content_owner", "clean modern look"),
      c("deliverable", "Call me tomorrow"),
      c("design_style", "Call me tomorrow"),
    ]);
    for (const cat of ["business_context", "pages", "content_owner", "deliverable", "design_style"]) {
      expect(find(a.items, cat)[0].status).toBe("unclear");
    }
  });
});



describe("category evidence precision regressions", () => {
  it("does not treat incidental client mentions as content ownership", () => {
    const text = "The client said the project is urgent because the launch is soon.";
    const a = start(text, [c("content_owner", "The client said the project is urgent because the launch is soon.")]);
    expect(find(a.items, "content_owner")[0].status).toBe("unclear");
  });

  it("accepts explicit content responsibilities from a named team", () => {
    const text = "Trainers write the text";
    const a = start(text, [c("content_owner", text)]);
    expect(find(a.items, "content_owner")[0].status).toBe("confirmed");
  });

  it("does not match the substring 'use' inside 'because' as usage-rights evidence", () => {
    const text = "Because the logo is ready, we can start.";
    const a = start(text, [c("usage_rights", text)]);
    expect(find(a.items, "usage_rights")[0].status).toBe("unclear");
  });

  it("accepts explicit usage scope", () => {
    const text = "We will use the logo on packaging and Instagram.";
    const a = start(text, [c("usage_rights", text)]);
    expect(find(a.items, "usage_rights")[0].status).toBe("confirmed");
  });
});
