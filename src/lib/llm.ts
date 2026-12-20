import { SYSTEM_PROMPT, userPrompt } from "./prompt";
import { ExtractResponse, type CandidateT, type ProjectTypeT } from "./schema";

export type ExtractErrorCode = "config" | "timeout" | "upstream" | "invalid";
export class ExtractError extends Error {
  constructor(public code: ExtractErrorCode, message: string) {
    super(message);
  }
}

const TIMEOUT_MS = 22_000;
export const DEFAULT_MODEL = "gemini-3.5-flash-lite";

async function callOnce(text: string, projectType: ProjectTypeT): Promise<string> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new ExtractError("config", "The AI provider is not configured on this server.");
  const model = process.env.GEMINI_MODEL || DEFAULT_MODEL;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const res = await fetch(url, {
      method: "POST",
      signal: ctrl.signal,
      headers: {
        "content-type": "application/json",
        "x-goog-api-key": key,
      },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [{ role: "user", parts: [{ text: userPrompt(text, projectType) }] }],
        generationConfig: {
          temperature: 0,
          maxOutputTokens: 1800,
          responseMimeType: "application/json",
        },
      }),
    });
    if (!res.ok) throw new ExtractError("upstream", `AI provider returned status ${res.status}.`);
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const parts = data.candidates?.[0]?.content?.parts ?? [];
    return parts.map((p) => p.text ?? "").join("");
  } catch (e) {
    if (e instanceof ExtractError) throw e;
    if (e instanceof Error && e.name === "AbortError") throw new ExtractError("timeout", "The AI provider timed out.");
    throw new ExtractError("upstream", "Could not reach the AI provider.");
  } finally {
    clearTimeout(timer);
  }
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
