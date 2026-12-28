import { normalizeWithMap, normalizePlain } from "./normalize";

export interface VerifiedQuote {
  /** Exact text as it appears in the original request. */
  text: string;
  start: number;
  end: number;
}

const MIN_QUOTE_CHARS = 3;

/**
 * Deterministic quote-or-nothing check. No AI involved.
 * Returns the span in the ORIGINAL text, or null when the quote does not occur
 * (after Unicode/whitespace/quote/dash/case normalisation).
 */
export function verifyQuote(original: string, quote: string): VerifiedQuote | null {
  const q = normalizePlain(quote);
  if (q.length < MIN_QUOTE_CHARS) return null;
  const src = normalizeWithMap(original);
  const first = src.text.indexOf(q);
  if (first < 0) return null;
  // Require a whole-word occurrence ("app" must not match inside "happy").
  const word = /[\p{L}\p{M}\p{N}]/u;
  let idx = -1;
  for (let i = first; i >= 0; i = src.text.indexOf(q, i + 1)) {
    if (!word.test(src.text[i - 1] ?? "") && !word.test(src.text[i + q.length] ?? "")) {
      idx = i;
      break;
    }
  }
  if (idx < 0) return null;
  const start = src.map[idx][0];
  const end = src.map[idx + q.length - 1][1];
  return { text: original.slice(start, end), start, end };
}

const NEAR_MISS_MIN = 0.72;

function editDistance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}
const words = (s: string) => s.match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];

/**
 * For a quote that FAILED verifyQuote: the closest source span, if it is very similar.
 * Used only to warn the reviewer. A near miss is never evidence.
 */
export function nearMiss(original: string, quote: string): (VerifiedQuote & { score: number }) | null {
  const q = normalizePlain(quote);
  const qw = words(q);
  if (qw.length < 2) return null;
  const src = normalizeWithMap(original);
  let best: (VerifiedQuote & { score: number }) | null = null;
  // Windows never cross a sentence boundary.
  for (const sentence of src.text.matchAll(/(?:[^.!?]|[.!?](?! |$))+/g)) {
    const tokens = [...sentence[0].matchAll(/[\p{L}\p{M}\p{N}]+/gu)];
    for (let i = 0; i < tokens.length; i++) {
      for (let j = Math.max(i, i + qw.length - 3); j < Math.min(tokens.length, i + qw.length + 2); j++) {
        const from = sentence.index + tokens[i].index;
        const to = sentence.index + tokens[j].index + tokens[j][0].length;
        const cand = src.text.slice(from, to);
        const score = 1 - editDistance(q, cand) / Math.max(q.length, cand.length);
        if (score < NEAR_MISS_MIN || (best && score <= best.score)) continue;
        const cw = new Set(words(cand));
        if (qw.filter((w) => cw.has(w)).length / qw.length < 0.5) continue;
        const start = src.map[from][0];
        const end = src.map[to - 1][1];
        best = { text: original.slice(start, end), start, end, score };
      }
    }
  }
  return best;
}
