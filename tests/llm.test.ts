import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { extractCandidates, parseCandidates } from "@/lib/llm";

const ok = (text: string) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), { status: 200 });
const good = JSON.stringify({ candidates: [{ category: "budget", label: "b", quote: "budget 5000", status: "confirmed" }] });

beforeEach(() => {
  process.env.GEMINI_API_KEY = "test";
  delete process.env.LLM_PROVIDER;
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("provider retries", () => {
  it("recovers from two 503s", async () => {
    const f = vi.fn().mockResolvedValueOnce(new Response("", { status: 503 })).mockResolvedValueOnce(new Response("", { status: 503 })).mockResolvedValueOnce(ok(good));
    vi.stubGlobal("fetch", f);
    const p = extractCandidates("x budget 5000", "website");
    await vi.runAllTimersAsync();
    expect(await p).toHaveLength(1);
    expect(f).toHaveBeenCalledTimes(3);
  });
  it("gives a friendly error after repeated 503s", async () => {
    const f = vi.fn().mockImplementation(async () => new Response("", { status: 503 }));
    vi.stubGlobal("fetch", f);
    const p = extractCandidates("x", "website").catch((e) => e);
    await vi.runAllTimersAsync();
    const e = await p;
    expect(e.code).toBe("upstream");
    expect(e.message).toContain("busy");
    expect(f).toHaveBeenCalledTimes(3);
  });
  it("does not retry a 400", async () => {
    const f = vi.fn().mockImplementation(async () => new Response("", { status: 400 }));
    vi.stubGlobal("fetch", f);
    await expect(extractCandidates("x", "website")).rejects.toMatchObject({ code: "upstream" });
    expect(f).toHaveBeenCalledTimes(1);
  });
});

describe("schema failure detail", () => {
  it("names the failing field path but never the raw text", () => {
    const bad = '{"candidates":[{"category":"budget","label":"b","quote":"secret client words","status":"missing"}]}';
    try {
      parseCandidates(bad);
      throw new Error("should fail");
    } catch (e) {
      const m = (e as Error).message;
      expect(m).toContain("candidates.0.status");
      expect(m).not.toContain("secret client words");
    }
  });
});
