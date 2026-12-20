import { SYSTEM_PROMPT, userPrompt } from "./prompt";
import { ExtractResponse, type CandidateT, type ProjectTypeT } from "./schema";

export type ExtractErrorCode = "config" | "timeout" | "upstream" | "invalid" | "rate_limited";
export class ExtractError extends Error {
  constructor(public code: ExtractErrorCode, message: string) {
    super(message);
  }
}

const TIMEOUT_MS = 22_000;
export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

async function post(url: string, headers: Record<string, string>, body: unknown): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { method: "POST", signal: ctrl.signal, headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
    if (res.status === 429) throw new ExtractError("rate_limited", "The free AI quota is used up for now. Wait a minute and retry, or use the built-in sample.");
    if (!res.ok) throw new ExtractError("upstream", `AI provider returned status ${res.status}.`);
    return await res.json();
  } catch (e) {
    if (e instanceof ExtractError) throw e;
    if (e instanceof Error && e.name === "AbortError") throw new ExtractError("timeout", "The AI provider timed out.");
    throw new ExtractError("upstream", "Could not reach the AI provider.");
  } finally {
    clearTimeout(timer);
  }
}

async function callGemini(text: string, projectType: ProjectTypeT): Promise<string> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new ExtractError("config", "The AI provider is not configured on this server.");
  const model = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
  const data = (await post(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    { "x-goog-api-key": key },
    {
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ role: "user", parts: [{ text: userPrompt(text, projectType) }] }],
      generationConfig: { temperature: 0, responseMimeType: "application/json", maxOutputTokens: 2048 },
    },
  )) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
  return (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("");
}

async function callAnthropic(text: string, projectType: ProjectTypeT): Promise<string> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new ExtractError("config", "The AI provider is not configured on this server.");
  const data = (await post(
    "https://api.anthropic.com/v1/messages",
    { "x-api-key": key, "anthropic-version": "2023-06-01" },
    {
      model: process.env.ANTHROPIC_MODEL || "claude-haiku-5-5",
      max_tokens: 1800,
      temperature: 0,
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: userPrompt(text, projectType) }],
    },
  )) as { content?: Array<{ type: string; text?: string }> };
  return (data.content ?? []).filter((b) => b.type === "text").map((b) => b.text ?? "").join("");
}

/** LLM_PROVIDER=gemini (default, free tier) | anthropic (paid). Output is untrusted either way. */
function callOnce(text: string, projectType: ProjectTypeT): Promise<string> {
  return process.env.LLM_PROVIDER === "anthropic" ? callAnthropic(text, projectType) : callGemini(text, projectType);
}

export function parseCandidates(raw: string): CandidateT[] {
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) throw new ExtractError("invalid", "No JSON in AI response.");
  let json: unknown;
  try {
    json = JSON.parse(m[0]);
  } catch {
    throw new ExtractError("invalid", "AI response was not valid JSON.");
  }
  const parsed = ExtractResponse.safeParse(json);
  if (!parsed.success) throw new ExtractError("invalid", "AI response failed schema validation.");
  return parsed.data.candidates;
}

/** Calls the model; on invalid output retries ONCE, then fails with a recoverable error. */
export async function extractCandidates(text: string, projectType: ProjectTypeT): Promise<CandidateT[]> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return parseCandidates(await callOnce(text, projectType));
    } catch (e) {
      lastErr = e;
      if (!(e instanceof ExtractError) || e.code !== "invalid") throw e;
    }
  }
  throw lastErr;
}
