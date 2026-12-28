import { normalizePlain } from "./normalize";
import type { Category } from "./schema";

/** Hedges that make ANY statement Unclear. */
const UNIVERSAL: string[] = [
  "maybe", "perhaps", "might", "possibly", "probably", "not sure", "unsure", "i think", "i guess",
  "if possible", "if needed", "if we", "if you", "if funding", "if the funding", "subject to funding", "depending", "depends", "unless", "tbd", "to be decided", "no one has decided", "nobody has decided",
  "or something", "something like", "kind of", "sort of", "preferably", "ideally", "not decided", "undecided",
  "no idea", "we may", "may need", "may want", "haven't decided", "have not decided", "not certain", "तय नहीं", "whenever", "either",
  // casual / Gen Z hedges and vagueness (demote-only; intensifiers like ngl, tbh, icl, fr, highkey are NOT hedges)
  "prolly", "idk", "idek", "ig", "kinda", "sorta", "lowkey", "imo", "ukw", "you know what i mean",
  "whatever works", "or whatever", "figure it out later", "we'll see", "will see", "etc", "ish",
  // Hinglish (word-boundary matched; "kuch" and "tak" need context, see below)
  "thoda", "thodi", "dekhte hain", "dekhte hai", "dekh lenge", "lagbhag", "takriban", "takreeban", "aaspas", "aaspaas",
  "shayad", "shaayad", "pata nahi", "pata nahin", "maloom nahi", "malum nahi", "tay nahi", "ho sakta hai",
  "baad mein", "baad me", "agar ho sake", "try karenge", "soch rahe hain", "soch rahe hai", "kabhi bhi", "jaise bhi",
  "confuse", "confused", "approx",
  // More casual / Gen Z hedges (demote-only; fillers like ngl, tbh, icl, fr, no cap, highkey, rn, atm, lmk, bet are NOT hedges)
  "mayb", "mby", "probs", "prob", "or sth", "low-key", "up in the air", "not set in stone", "give or take", "ballpark",
  // Devanagari Hindi hedges (हिन्दी)
  "शायद", "थोड़ा", "थोडा", "लगभग", "तकरीबन", "आसपास", "पता नहीं", "मालूम नहीं",
  "देखते हैं", "देख लेंगे", "बाद में", "अगर हो सके", "कोशिश करेंगे", "सोच रहे हैं", "हो सकता है", "कभी भी", "जैसा भी",
];

/** Category-specific vague wording. */
const BY_CATEGORY: Partial<Record<Category, string[]>> = {
  launch_date: [
    "asap", "soon", "later", "shortly", "quickly", "urgent", "no rush", "flexible", "sometime", "eventually",
    "jaldi", "jald", "koi jaldi nahi",
    "जल्दी", "जल्द", "कभी भी", "बाद में", "कोई जल्दी नहीं",
  ],
  budget: [
    "flexible", "around", "approx", "approximately", "roughly", "negotiable", "pay well", "decent", "reasonable", "ish", "no budget",
    "baat karke", "aaspas", "aaspaas", "lagbhag", "takriban", "takreeban",
    "आसपास", "लगभग", "तकरीबन", "फ्लेक्सिबल", "बात करके",
  ],
  design_style: [
    "modern", "clean", "simple", "nice", "good", "professional", "attractive", "sleek", "minimal", "beautiful", "premium",
    "cool", "something", "basic", "whatever", "vibe", "vibes", "aesthetic", "dope", "fire", "lit", "mid", "smth",
    "accha", "acha", "badiya", "badhiya", "sundar", "sunder", "mast", "kuch accha", "kuch acha",
    "आधुनिक", "अच्छा", "सुंदर", "सिंपल", "बढ़िया", "मॉडर्न", "प्रोफेशनल", "कुछ अच्छा",
  ],
  pages: ["few", "couple", "several", "some", "basic", "कुछ"],
  online_ordering: ["not sure", "pata nahi", "पता नहीं"],
};

function hasTerm(haystack: string, term: string): boolean {
  const esc = normalizePlain(term).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\p{L}\\p{M}])${esc}(?![\\p{L}\\p{M}])`, "iu").test(haystack);
}

/** Clause window: text between delimiters around [start,end). A quote spanning delimiters covers every clause it touches. */
export function clauseWindow(original: string, start: number, end: number): string {
  const isDelim = (i: number) => {
    const ch = original[i];
    if (!/[.!?;,\n।]/.test(ch)) return false;
    if ((ch === "." || ch === ",") && /\d/.test(original[i - 1] ?? "") && /\d/.test(original[i + 1] ?? "")) return false; // 1.5, 50,000
    return !(ch === "." && /\b(approx|appx|rs|inr)$/i.test(original.slice(0, i)));
  };
  let s = start;
  while (s > 0 && !isDelim(s - 1)) s--;
  let e = end;
  while (e < original.length && !isDelim(e)) e++;
  // A hedge split off by a comma still applies: "Maybe, X" and "X, not sure".
  const before = original.slice(0, s).match(/(?:^|[.!?;\n।])\s*(maybe|perhaps|possibly|probably|shayad|शायद)\s*,$/i);
  if (before) s -= before[0].length;
  const after = original.slice(e).match(/^,\s*(?:but\s+)?(?:i'?m\s+|we'?re\s+)?(?:not sure|not decided|maybe|i think|i guess)(?: yet| later)?\s*(?=[.!?;\n।]|$)/i);
  if (after) e += after[0].length;
  return original.slice(s, e);
}

export function hedgeFlags(original: string, start: number, end: number, category: Category): string[] {
  const win = normalizePlain(clauseWindow(original, start, end));
  const flags: string[] = [];
  // "Should we add online ordering?" asks, it does not decide. Polite build requests stay unaffected.
  const asks = original.slice(Math.max(start, end - 1)).match(/[.!?\n।]/)?.[0] === "?";
  if (asks && (category === "online_ordering" || category === "payment") && /^\s*(should|do we|would|is it|shall|why not)\b/.test(win)) flags.push("question");
  for (const t of UNIVERSAL) if (hasTerm(win, t)) flags.push(t);
  for (const t of BY_CATEGORY[category] ?? []) if (hasTerm(win, t)) flags.push(t);
  // "kuch" / "कुछ" = some/something. Not vague in "sab kuch" (everything), "bahut kuch" (a lot) or "kuch nahi" (nothing).
  if (/(?<![a-z])(?<!sab )(?<!bahut )kuch(?![a-z])(?! nahi)/i.test(win)) flags.push("kuch");
  if (category !== "pages" && /(?<!सब )(?<!बहुत )कुछ(?! नहीं)/u.test(win)) flags.push("कुछ");
  // "50k tak" / "50k तक" is a ceiling, while "Friday tak" is a firm deadline, so only budget treats "tak"/"तक" as vague.
  if (category === "budget" && (hasTerm(win, "tak") || hasTerm(win, "तक"))) flags.push("tak");
  return [...new Set(flags)];
}
