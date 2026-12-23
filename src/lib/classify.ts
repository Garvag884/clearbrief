import type { Category } from "./schema";

/** Hedges that make ANY statement Unclear. */
const UNIVERSAL: string[] = [
  "maybe", "perhaps", "might", "possibly", "probably", "not sure", "unsure", "i think", "i guess",
  "if possible", "if needed", "if we", "if you", "depending", "depends", "unless", "tbd", "to be decided",
  "or something", "something like", "kind of", "sort of", "preferably", "ideally", "not decided", "undecided",
  "no idea", "whenever", "either",
  // casual / Gen Z hedges and vagueness (demote-only; intensifiers like ngl, tbh, icl, fr, highkey are NOT hedges)
  "prolly", "idk", "idek", "ig", "kinda", "sorta", "lowkey", "imo", "ukw", "you know what i mean",
  "whatever works", "or whatever", "figure it out later", "we'll see", "will see", "etc", "ish",
];

/** Category-specific vague wording. */
const BY_CATEGORY: Partial<Record<Category, string[]>> = {
  launch_date: ["asap", "soon", "later", "shortly", "quickly", "urgent", "no rush", "flexible", "sometime", "eventually"],
  budget: ["flexible", "around", "approx", "approximately", "roughly", "negotiable", "pay well", "decent", "reasonable", "ish", "no budget"],
  design_style: ["modern", "clean", "simple", "nice", "good", "professional", "attractive", "sleek", "minimal", "beautiful", "premium", "cool", "something", "basic", "whatever", "vibe", "vibes", "aesthetic"],
  pages: ["few", "couple", "several", "some", "basic"],
  online_ordering: ["not sure"],
};

function hasTerm(haystack: string, term: string): boolean {
  const esc = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![a-z])${esc}(?![a-z])`, "i").test(haystack);
}

/** Clause window: text between delimiters around [start,end). A quote spanning delimiters covers every clause it touches. */
export function clauseWindow(original: string, start: number, end: number): string {
  const delim = /[.!?;,\n]/;
  let s = start;
  while (s > 0 && !delim.test(original[s - 1])) s--;
  let e = end;
  while (e < original.length && !delim.test(original[e])) e++;
  return original.slice(s, e);
}

export function hedgeFlags(original: string, start: number, end: number, category: Category): string[] {
  const win = clauseWindow(original, start, end);
  const flags: string[] = [];
  for (const t of UNIVERSAL) if (hasTerm(win, t)) flags.push(t);
  for (const t of BY_CATEGORY[category] ?? []) if (hasTerm(win, t)) flags.push(t);
  return [...new Set(flags)];
}
