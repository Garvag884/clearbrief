import { NextResponse } from "next/server";
import { analyze } from "@/lib/analyze";
import { demoCandidatesFor } from "@/lib/demo";
import { ExtractError, extractCandidates } from "@/lib/llm";
import { AnalyzeRequest } from "@/lib/schema";

export const runtime = "nodejs";
export const maxDuration = 30;

const hits = new Map<string, number[]>();
function limited(ip: string): boolean {
  const now = Date.now();
  const arr = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  arr.push(now);
  hits.set(ip, arr);
  if (hits.size > 5000) hits.clear();
  return arr.length > 10;
}

const err = (status: number, code: string, message: string) =>
  NextResponse.json({ error: { code, message } }, { status });

export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (limited(ip)) return err(429, "rate_limited", "Too many requests. Wait a minute and try again.");
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return err(400, "bad_request", "Request body must be JSON.");
  }
  const parsed = AnalyzeRequest.safeParse(body);
  if (!parsed.success) return err(400, "invalid_input", "Paste a request between 3 and 4000 characters.");
  const { text, projectType, demo } = parsed.data;
  try {
    const canned = demo ? demoCandidatesFor(text) : null;
    if (canned) {
      return NextResponse.json(await analyze(text, projectType, async () => canned, true));
    }
    return NextResponse.json(await analyze(text, projectType, extractCandidates));
  } catch (e) {
    if (e instanceof ExtractError) {
      const status = e.code === "config" ? 503 : e.code === "timeout" ? 504 : e.code === "rate_limited" ? 429 : 502;
      return err(status, e.code, e.message + (e.code === "config" ? " You can still try the built-in sample." : " Your text was not stored. Try again."));
    }
    return err(500, "internal", "Unexpected error. Try again.");
  }
}
