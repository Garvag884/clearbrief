import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/analyze/route";
import { buildAnalysis } from "@/lib/analyze";
import { applyReply } from "@/lib/merge";
import { buildPrintHtml } from "@/lib/pdf";
import { readiness } from "@/lib/readiness";
import type { CandidateT, Category } from "@/lib/schema";

const cand = (category: Category, quote: string, extra: Partial<CandidateT> = {}): CandidateT => ({ category, label: category, quote, status: "confirmed", exact: true, negated: false, reason: "", ...extra });
const first = (text: string, c: CandidateT) => buildAnalysis(text, "website", [c]).items.find((i) => i.quote)!;

describe("negation scope", () => {
  it.each([
    "We don't need a blog. We need online ordering.",
    "We don't need a blog, we need online ordering.",
    "No blog but we need online ordering.",
    "We don't have a site and we need online ordering.",
    "Blog नहीं चाहिए। We need online ordering.",
  ])("does not carry over: %s", (t) => expect(first(t, cand("online_ordering", "online ordering", { negated: true })).negated).toBe(false));
  it.each([
    "We need a blog. We don't need online ordering.",
    "We don't need a blog, online ordering, or a gallery.",
    "online ordering nahi chahiye",
    "online ordering is not needed",
  ])("still reads as declined: %s", (t) => expect(first(t, cand("online_ordering", "online ordering", { negated: true })).negated).toBe(true));
});

describe("exact dates", () => {
  it.each(["tomorrow", "today", "by Friday", "next month", "in 2 weeks", "by the 15th"])("%s is not exact", (q) => expect(first(`Launch ${q}`, cand("launch_date", q)).exact).toBe(false));
  it.each(["3 March", "March 3rd", "15th of August", "2027-01-15", "15/01/2027", "15 जनवरी"])("%s is exact", (q) => expect(first(`Launch ${q}`, cand("launch_date", q)).exact).toBe(true));
  it("keeps number budgets exact", () => expect(first("Budget is 50,000", cand("budget", "Budget is 50,000")).exact).toBe(true));
});

describe("readiness stages", () => {
  const text = "I need a website. Launch on 3 March. No online ordering.";
  const items = buildAnalysis(text, "website", [cand("deliverable", "I need a website"), cand("launch_date", "Launch on 3 March"), cand("online_ordering", "No online ordering", { negated: true })]).items;
  it("is a preliminary estimate while Important details are outstanding", () => {
    const r = readiness(items, 0, "website");
    expect(r.label).toBe("Ready for preliminary estimate");
    expect(r.outstanding).toContain("Budget");
    expect(r.final).toBe(false);
  });
});

describe("conflicting dates across replies", () => {
  it("flags a later reply's date and keeps it out of Confirmed", () => {
    const original = "Launch on 3 March.";
    const a = buildAnalysis(original, "website", [cand("launch_date", "Launch on 3 March")]);
    const one = applyReply(a.items, [original], "We have 2 pages.", buildAnalysis("We have 2 pages.", "website", []), "website");
    const reply = "Launch on 10 April.";
    const two = applyReply(one.items, one.messages, reply, buildAnalysis(reply, "website", [cand("launch_date", "Launch on 10 April")]), "website");
    expect(two.diff.conflicts).toHaveLength(1);
    expect(two.diff.confirmed).toHaveLength(0);
  });
});

describe("edited PDF export", () => {
  it("keeps evidence and conflicts next to the edited brief", () => {
    const html = buildPrintHtml({ items: [], rows: [], questions: [], status: "s", date: "d", editedBrief: "mine", conflicts: [{ id: "c", kind: "date", message: "Conflicting timing", categories: ["launch_date"], a: { source: 0, quote: "3 March", start: 0, end: 7 }, b: { source: 1, quote: "10 April", start: 0, end: 8 } }] });
    for (const part of ["mine", "Conflicts to resolve", "Confirmed scope", "To be confirmed"]) expect(html).toContain(part);
    expect(html.match(/Conflicts to resolve/g)).toHaveLength(1);
  });
});

describe("shared rate limiter in production", () => {
  const post = () => POST(new Request("http://x/api/analyze", { method: "POST", body: JSON.stringify({ text: "I need a website" }) }));
  const setup = (url: string) => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", url);
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", url ? "t" : "");
    vi.spyOn(console, "error").mockImplementation(() => {});
  };
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  const expect503 = async () => {
    const res = await post();
    expect(res.status).toBe(503);
    expect((await res.json()).error.code).toBe("rate_limit_unavailable");
  };
  it("fails closed without credentials", async () => {
    setup("");
    await expect503();
  });
  it.each([
    ["network error", () => Promise.reject(new Error("down"))],
    ["HTTP 500", async () => new Response("", { status: 500 })],
    ["command error", async () => new Response(JSON.stringify([{ error: "ERR" }]))],
  ])("fails closed on %s", async (_n, impl) => {
    setup("https://redis.example");
    vi.stubGlobal("fetch", vi.fn(impl));
    await expect503();
  });
});
