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
  const idx = src.text.indexOf(q);
  if (idx < 0) return null;
  const start = src.map[idx][0];
  const end = src.map[idx + q.length - 1][1];
  return { text: original.slice(start, end), start, end };
}
