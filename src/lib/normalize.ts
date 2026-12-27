/**
 * Deterministic text normalisation with an offset map back to the original string.
 * Normalised form: NFKC, curly quotes/dashes flattened, zero-width removed,
 * whitespace collapsed to one space, case-folded.
 */
export interface Normalized {
  text: string;
  /** map[i] = [startInOriginal, endInOriginalExclusive] of normalised char i */
  map: Array<[number, number]>;
}

const QUOTES: Record<string, string> = {
  "\u2018": "'", "\u2019": "'", "\u201A": "'", "\u201B": "'",
  "\u201C": '"', "\u201D": '"', "\u201E": '"', "\u201F": '"',
  "\u2010": "-", "\u2011": "-", "\u2012": "-", "\u2013": "-", "\u2014": "-", "\u2015": "-", "\u2212": "-",
};
const ZERO_WIDTH = /[\u200B-\u200D\u2060\uFEFF\u00AD]/;

export function normalizeWithMap(input: string): Normalized {
  let out = "";
  const map: Array<[number, number]> = [];
  let pendingSpace: [number, number] | null = null;
  let i = 0;
  for (const ch of input) {
    const s = i;
    const e = i + ch.length;
    i = e;
    if (ZERO_WIDTH.test(ch)) continue;
    let n = ch.normalize("NFKC");
    n = n.replace(/[\u2018-\u201F\u2010-\u2015\u2212]/g, (c) => QUOTES[c] ?? c);
    for (const nc of n) {
      if (/\s/.test(nc)) {
        if (out.length > 0 && !pendingSpace) pendingSpace = [s, e];
        continue;
      }
      if (pendingSpace) {
        out += " ";
        map.push(pendingSpace);
        pendingSpace = null;
      }
      const lower = nc.toLowerCase();
      for (let k = 0; k < lower.length; k++) {
        out += lower[k];
        map.push([s, e]);
      }
    }
  }
  return { text: out, map };
}

export function normalizePlain(input: string): string {
  return normalizeWithMap(input).text.trim();
}
