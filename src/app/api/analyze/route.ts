import { NextResponse } from "next/server";
import { analyze } from "@/lib/analyze";
import { demoCandidatesFor } from "@/lib/demo";
import { ExtractError, extractCandidates } from "@/lib/llm";
import { withRules } from "@/lib/rules";
import { AnalyzeRequest } from "@/lib/schema";
import { randomUUID } from "node:crypto";

export const runtime = "nodejs";
export const maxDuration = 30;

const WINDOW_MS = 60_000;
const MAX_REQUESTS = 10;

// Local-only fallback. Production should configure Upstash; in-memory state is not
// shared between serverless instances and must never be presented as a global limit.
const hits = new Map<string, number[]>();
function limitedInMemory(ip: string): boolean {
  const now = Date.now();
  const arr = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  arr.push(now);
  hits.set(ip, arr);
  if (hits.size > 5000) {
    for (const [key, timestamps] of hits) {
      if (timestamps.every((t) => now - t >= WINDOW_MS)) hits.delete(key);
    }
  }
  return arr.length > MAX_REQUESTS;
}

/** Atomic sliding-window limiter. Fails closed in production if shared storage is configured but unavailable. */
async function limited(ip: string): Promise<"limited" | "ok" | "unavailable"> {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) {
    if (process.env.NODE_ENV === "production") return "unavailable";
    return limitedInMemory(ip) ? "limited" : "ok";
  }
  try {
    const now = Date.now();
    const key = `clearbrief:rl:${ip}`;
    const member = `${now}:${randomUUID()}`;
    const script = `local key=KEYS[1]; local now=tonumber(ARGV[1]); local window=tonumber(ARGV[2]); local member=ARGV[3]; local max=tonumber(ARGV[4]); redis.call('ZREMRANGEBYSCORE',key,0,now-window); redis.call('ZADD',key,now,member); local count=redis.call('ZCARD',key); redis.call('PEXPIRE',key,window); return count > max`;
    const res = await fetch(`${url.replace(/\/$/, "")}/pipeline`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify([["EVAL", script, "1", key, String(now), String(WINDOW_MS), member, String(MAX_REQUESTS)]]),
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) throw new Error(`Rate-limit store returned ${res.status}`);
    const data = (await res.json()) as Array<{ result?: unknown; error?: string }>;
    if (data?.[0]?.error) throw new Error(data[0].error);
    return data?.[0]?.result === 1 || data?.[0]?.result === true ? "limited" : "ok";
  } catch (error) {
    console.error("ClearBrief shared rate limiter unavailable", error);
    // Do not silently downgrade a production deployment to per-instance protection.
    if (process.env.NODE_ENV === "production") return "unavailable";
    return limitedInMemory(ip) ? "limited" : "ok";
  }
}

/** Prefer trusted platform headers. x-forwarded-for is only a last-resort proxy chain. */
function clientIp(req: Request): string {
  const vercel = req.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim();
  if (vercel) return vercel;
  const real = req.headers.get("x-real-ip")?.trim();
  if (real) return real;
  const xff = req.headers.get("x-forwarded-for")?.split(",").map((s) => s.trim()).filter(Boolean);
  // The rightmost entry is the one most recently appended by the nearest proxy;
  // never trust the client-supplied leftmost value as an identity.
  if (xff && xff.length > 0) return xff[xff.length - 1];
  return "unknown";
}

const err = (status: number, code: string, message: string) =>
  NextResponse.json({ error: { code, message } }, { status });

export async function POST(req: Request) {
  const ip = clientIp(req);
  const limit = await limited(ip);
  if (limit === "limited") return err(429, "rate_limited", "Too many requests. Wait a minute and try again.");
  if (limit === "unavailable") return err(503, "rate_limit_unavailable", "Request protection is temporarily unavailable. Please try again shortly.");
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return err(400, "bad_request", "Request body must be JSON.");
  }
  const parsed = AnalyzeRequest.safeParse(body);
  if (!parsed.success) return err(400, "invalid_input", "Paste a request between 3 and 4000 characters.");
  const { text, projectType, demo, mode } = parsed.data;
  try {
    const canned = demo ? demoCandidatesFor(text) : null;
    if (canned) {
      return NextResponse.json(await analyze(text, projectType, async () => canned, true));
    }
    return NextResponse.json(await analyze(text, projectType, withRules((t, p) => extractCandidates(t, p, mode, req.signal))));
  } catch (e) {
    if (e instanceof ExtractError) {
      const status = e.code === "config" ? 503 : e.code === "timeout" ? 504 : e.code === "rate_limited" ? 429 : 502;
      return err(status, e.code, e.message + (e.code === "config" ? " You can still try the built-in sample." : " Your text was not stored. Try again."));
    }
    return err(500, "internal", "Unexpected error. Try again.");
  }
}
