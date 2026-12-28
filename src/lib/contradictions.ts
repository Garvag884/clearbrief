import { hedgeFlags } from "./classify";
import type { Category, ReviewItem } from "./schema";

export interface Span { source: number; quote: string; start: number; end: number }
export interface Contradiction {
  id: string;
  kind: "budget" | "date" | "feature" | "pages" | "design" | "deliverable";
  message: string;
  categories: Category[];
  a: Span; // earlier statement
  b: Span; // later statement
}

/** One budget, date or yes/no mention. `span` is its sentence; [from,to) is the matched wording. */
interface Mention { span: Span; from: number; to: number; key: string; lo?: number; hi?: number; currency?: string; negated?: boolean; scope?: string }

// Hindi units, with or without the nukta (precomposed or combining).
const HI_UNITS = "हज(?:\\u093C)?ार|ह\\u095Bार|लाख|करोड(?:\\u093C)?|करो\\u095C";
const UNITS = `k|lakhs?|lacs?|crores?|thousand|hazaa?r|${HI_UNITS}`;
const MONEY = new RegExp(`(₹|\\$|\\brs\\.?\\s?|\\binr\\s?)?\\s?(\\d+(?:,\\d+)*(?:\\.\\d+)?)\\s?(${UNITS})?(?![\\p{L}\\d])(\\s?(?:rupees|dollars|usd|inr|रुपये|रुपए))?`, "giu");
const RANGE = new RegExp(`(\\d+(?:\\.\\d+)?)\\s?(k|lakhs?|lacs?|crores?|thousand|${HI_UNITS})?\\s?(?:-|–|to|and|se|से)\\s?₹?(\\d+(?:\\.\\d+)?)\\s?(k|lakhs?|lacs?|crores?|thousand|${HI_UNITS})(?![\\p{L}])`, "giu");
const BUDGET_CONTEXT = /budget|spend|afford|\bpay\b|kharcha?|\bpaisa\b|\bpaise\b|rupaye?|₹|\$|\brs\b|\binr\b|rupees|dollars|go up to|we can do|बजट|रुपये|रुपए|खर्च/i;
const SCALE: Record<string, number> = { k: 1e3, thousand: 1e3, hazar: 1e3, hazaar: 1e3, lakh: 1e5, lac: 1e5, crore: 1e7, "हजार": 1e3, "हज़ार": 1e3, "लाख": 1e5, "करोड": 1e7, "करोड़": 1e7, "करोड़": 1e7 };
const scaleOf = (s?: string) => (s ? SCALE[s.normalize("NFKC").replace(/\u093C/g, "").toLowerCase().replace(/(lakh|lac|crore)s$/, "$1")] ?? 1 : 1);

const MONTH = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)(?:uary|ruary|ch|il|e|y|ust|t|tember|ober|ember)?";
const DAY_MONTH = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}\\b`, "gi");
const MONTH_DAY = new RegExp(`\\b${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`, "gi");
const DATE_CONTEXT = /launch|live|deadline|deliver|need|\bby\b|before|ready|chahiye|\btak\b|\bdue\b|date/i;
const HISTORY = /\b(since|founded|started|established)\b/i;
const ASAP = /\b(asap|as soon as possible|urgent(?:ly)?)\b/gi;
const NO_RUSH = /\b(no rush|no hurry|no deadline|koi jaldi nahi)\b/gi;

const FEATURES: Array<[string, RegExp, Category[]]> = [
  ["online ordering or payment", /online (?:order(?:s|ing)?|payments?|shop|store)|order(?:ing)? online|checkout|\bcart\b|pay(?:ments?)? online/gi, ["online_ordering", "payment"]],
  ["online booking", /online (?:booking|reservations?)|book(?:ing)? online|(?:table|class|slot|appointment) booking|book (?:a )?(?:tables?|class(?:es)?|slots?|appointments?)/gi, ["online_ordering"]],
];
const NEG_BEFORE = /(?:\bno\b|\bnot\b|\bwithout\b|don'?t (?:need|want)|do not (?:need|want))(?:\s+(?:need|want|any|an?|the))*\s*(?:\w+\s)?$/i;
const NEG_AFTER = /^\s*(?:\w+\s)?(?:is\s)?(?:nahi|nahin|not (?:needed|required|wanted))/i;
const UNDECIDED = /not sure|unsure|not decided|haven'?t decided|pata nahi|maloom nahi|malum nahi|tay nahi|soch rahe/i;

// A later, firm sentence that says it is a correction replaces the earlier one instead of conflicting with it.
const CORRECTION = /^\W*(?:(?:hi|hey|also|oh)[, ]+)?(?:actually|sorry|correction|scratch that|ignore that|change of plan|update:)|\binstead\b|\bchanged? (?:it|that|the [\w ]+?) to\b/i;
const NUMBERS = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const PAGES = /(?<![\p{L}\p{N}])(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)(?:\s*[-–]\s*(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten))?[ -]?pages?\b/giu;
const COLOURS = /\b(?:black|white|blue|red|green|yellow|gold|pink|purple|orange|brown|gr[ae]y|teal|navy)s?\b/gi;
const STYLES: Array<[string, RegExp, RegExp]> = [
  ["theme", /\bdark (?:theme|mode|design)\b/i, /\blight (?:theme|mode|design)\b/i],
  ["amount of detail", /\bminimal(?:ist)?\b/i, /\b(?:flashy|busy|elaborate|heavily decorated)\b/i],
  ["era", /\bmodern\b/i, /\b(?:vintage|retro|old[- ]school)\b/i],
];
const DELIVERABLES: Array<[string, RegExp]> = [["a mobile app", /\b(?:mobile |android |ios )?app\b/i], ["a website", /\bweb ?site\b/i], ["a logo", /\blogo\b/i]];

/** Key for a statement the reviewer has rejected, so it cannot reopen a conflict. */
export const spanKey = (kind: Contradiction["kind"], s: Span) => `${kind}:${s.source}.${s.start}`;

/** True when the item's quote is one side of an open contradiction. */
export const isConflicted = (i: ReviewItem, conflicts: Contradiction[]) =>
  conflicts.some((c) => overlaps(i, c.a, c.categories) || overlaps(i, c.b, c.categories));

function sentences(text: string, source: number): Span[] {
  const out: Span[] = [];
  for (const m of text.matchAll(/(?:[^.!?\n।]|[.!?](?!\s|$))+/g)) {
    const quote = m[0].trim();
    if (!quote) continue;
    const start = m.index + m[0].indexOf(quote);
    out.push({ source, quote, start, end: start + quote.length });
  }
  return out;
}

const overlaps = (i: ReviewItem, s: Span, cats: Category[]) =>
  i.start !== null && (i.source ?? 0) === s.source && cats.includes(i.category as Category) && i.start < s.end && i.end! > s.start;

/**
 * Deterministic conflict check across sentences and messages. messages[0] is the original request.
 * A firm later reply that settles earlier hedged wording is a clarification, not a conflict.
 */
export function detectContradictions(messages: string[], items: ReviewItem[] = [], ignored: string[] = []): Contradiction[] {
  return scan(messages, items, ignored).conflicts;
}

/** Earlier items the client explicitly corrected are removed if the new value was extracted, otherwise demoted. */
export function applyCorrections(messages: string[], items: ReviewItem[]): ReviewItem[] {
  let out = items;
  for (const c of scan(messages, items, []).replaced) {
    const old = (i: ReviewItem) => overlaps(i, c.a, c.categories) && !overlaps(i, c.b, c.categories);
    const settled = out.some((i) => i.status === "confirmed" && overlaps(i, c.b, c.categories));
    out = settled
      ? out.filter((i) => !old(i))
      : out.map((i): ReviewItem => (old(i) ? { ...i, status: "unclear", note: `The client corrected this later: “${c.b.quote}”.`, flags: ["corrected"] } : i));
  }
  return out;
}

function scan(messages: string[], items: ReviewItem[], ignored: string[]) {
  const money: Mention[] = [], dates: Mention[] = [], features: Mention[] = [];
  const pages: Mention[] = [], colours: Mention[] = [], styles: Mention[] = [], things: Mention[] = [];

  messages.forEach((text, source) => {
    for (const span of sentences(text, source)) {
      const s = span.quote;
      const has = (c: Category) => items.some((i) => overlaps(i, span, [c]));
      const at = (from: number, len: number) => ({ span, from: span.start + from, to: span.start + from + len });

      if (BUDGET_CONTEXT.test(s) || has("budget")) {
        // Devanagari digits map one-for-one to ASCII, preserving regex offsets.
        const numericText = s.replace(/[०-९]/g, (d) => String("०१२३४५६७८९".indexOf(d)));
        const localScope = (index: number) => {
          const left = Math.max(numericText.lastIndexOf(";", index), numericText.lastIndexOf(",", index), numericText.lastIndexOf("।", index), numericText.lastIndexOf(".", index)) + 1;
          const ends = [numericText.indexOf(";", index), numericText.indexOf(",", index), numericText.indexOf("।", index), numericText.indexOf(".", index)].filter((n) => n >= 0);
          const right = ends.length ? Math.min(...ends) : numericText.length;
          const clause = numericText.slice(left, right);
          return /(?:\b(advance|deposit|upfront|down payment|initial payment)\b|अग्रिम|एडवांस)/i.test(clause) ? "advance" : "budget";
        };
        const rangeSpans: Array<[number, number]> = [];
        for (const m of numericText.matchAll(RANGE)) {
          const unit = m[4] || m[2];
          const first = Number(m[1].replace(/,/g, "")) * scaleOf(unit);
          const second = Number(m[3].replace(/,/g, "")) * scaleOf(unit);
          rangeSpans.push([m.index, m.index + m[0].length]);
          money.push({ ...at(m.index, m[0].length), key: `${Math.min(first, second)}-${Math.max(first, second)}`, lo: Math.min(first, second), hi: Math.max(first, second), scope: localScope(m.index) });
        }
        for (const m of numericText.matchAll(MONEY)) {
          if (rangeSpans.some(([start, end]) => m.index < end && m.index + m[0].length > start)) continue;
          const value = Number(m[2].replace(/,/g, "")) * scaleOf(m[3]);
          if (!(m[1] || m[3] || m[4] || (/budget|बजट/i.test(s) && value >= 1000))) continue;
          const currency = /\$|dollar|usd/i.test(`${m[1] ?? ""}${m[4] ?? ""}`) ? "usd" : "";
          money.push({ ...at(m.index, m[0].length), key: `${currency}${value}`, lo: value, hi: value, currency, scope: localScope(m.index) });
        }
      }

      if ((DATE_CONTEXT.test(s) || has("launch_date")) && !HISTORY.test(s)) {
        const found: Array<[string, number, number]> = [];
        for (const m of s.matchAll(DAY_MONTH)) found.push([`${Number(m[1])} ${m[2].toLowerCase()}`, m.index, m[0].length]);
        for (const m of s.matchAll(MONTH_DAY)) found.push([`${Number(m[2])} ${m[1].toLowerCase()}`, m.index, m[0].length]);
        // Two dates in one sentence is a range or a correction, so only single-date sentences are compared.
        if (new Set(found.map((f) => f[0])).size === 1) dates.push({ ...at(found[0][1], found[0][2]), key: found[0][0] });
        else if (!found.length) {
          for (const [key, re] of [["asap", ASAP], ["no rush", NO_RUSH]] as const)
            for (const m of s.matchAll(re)) dates.push({ ...at(m.index, m[0].length), key });
        }
      }

      for (const m of s.matchAll(PAGES)) {
        const number = (v: string) => NUMBERS.indexOf(v.toLowerCase()) + 1 || Number(v);
        const lo = number(m[1]), hi = m[2] ? number(m[2]) : lo;
        const phaseMentions = [...s.matchAll(/\bphase\s+(one|two|three|four|five|\d+)\b/gi)];
        const nearestPhase = phaseMentions.sort((a, b) => Math.abs(a.index - m.index) - Math.abs(b.index - m.index))[0];
        const phase = nearestPhase && Math.abs(nearestPhase.index - m.index) < 45 ? nearestPhase[1].toLowerCase() : "all";
        pages.push({ ...at(m.index, m[0].length), key: `${Math.min(lo, hi)}-${Math.max(lo, hi)}`, lo: Math.min(lo, hi), hi: Math.max(lo, hi), scope: phase });
      }
      const hues = !/\b(?:no|not|don'?t|avoid)\b/i.test(s) ? [...s.matchAll(COLOURS)] : [];
      for (const h of hues) {
        const before = s.slice(Math.max(0, h.index - 32), h.index);
        const after = s.slice(h.index + h[0].length, Math.min(s.length, h.index + h[0].length + 32));
        const beforeElements = [...before.matchAll(/\b(header|heading|text|body|background|buttons?|links?|footer|logo|navigation|nav)\b/gi)];
        const beforeElement = beforeElements.length ? { name: beforeElements[beforeElements.length - 1][1].toLowerCase(), distance: before.length - beforeElements[beforeElements.length - 1].index! } : null;
        const afterElementMatch = after.match(/\b(header|heading|text|body|background|buttons?|links?|footer|logo|navigation|nav)\b/i);
        const afterElement = afterElementMatch ? { name: afterElementMatch[1].toLowerCase(), distance: afterElementMatch.index! } : null;
        const element = !beforeElement ? afterElement?.name : !afterElement ? beforeElement.name : beforeElement.distance <= afterElement.distance ? beforeElement.name : afterElement.name;
        const scope = element ?? "global";
        if (scope === "global" && !/colou?r|theme|palette/i.test(s)) continue;
        colours.push({ ...at(h.index, h[0].length), key: h[0].toLowerCase().replace(/s$/, ""), scope });
      }
      for (const [name, one, other] of STYLES) {
        // Style adjectives attached to a product/business noun are not automatically website design directions.
        if (!/\b(website|web ?site|site|design|theme|brand|look|style|visual|ui|interface)\b/i.test(s)) continue;
        for (const [side, re] of [["a", one], ["b", other]] as const) {
          const m = s.match(re);
          if (m && !NEG_BEFORE.test(s.slice(0, m.index))) styles.push({ ...at(m.index!, m[0].length), key: `${name}:${side}` });
        }
      }
      for (const clause of s.split(/[,;]|\bbut\b/i)) {
        for (const [name, re] of DELIVERABLES) {
          const m = clause.match(re);
          if (!m) continue;
          const before = clause.slice(0, m.index).replace(/’/g, "'");
          const negated = /(?:(?:don'?t|do not|no longer) (?:need|want)\s+(?:an?\s+|the\s+)?|^\s*no\s+)$/i.test(before);
          if (negated || /\b(?:need|want|build|make)\b/i.test(before)) things.push({ ...at(s.indexOf(clause) + m.index!, m[0].length), key: name, negated });
        }
      }

      for (const clause of s.replace(/’/g, "'").matchAll(/(?:(?!\bbut\b|\blekin\b)[^,;])+/gi)) {
        if (UNDECIDED.test(clause[0])) continue;
        for (const [key, re] of FEATURES) {
          for (const m of clause[0].matchAll(re)) {
            const negated = NEG_BEFORE.test(clause[0].slice(0, m.index)) || NEG_AFTER.test(clause[0].slice(m.index + m[0].length));
            features.push({ ...at(clause.index + m.index, m[0].length), key, negated });
          }
        }
      }
    }
  });

  const out: Contradiction[] = [];
  const replaced: Contradiction[] = [];
  const hedged = (m: Mention, c: Category) => hedgeFlags(messages[m.span.source], m.from, m.to, c).length > 0;
  const compare = (list: Mention[], kind: Contradiction["kind"], cats: (a: Mention) => Category[], differs: (a: Mention, b: Mention) => string | null, compatible: (a: Mention, b: Mention) => boolean = (a, b) => (a.scope ?? "") === (b.scope ?? "")) => {
    list.forEach((a, i) => {
      for (const b of list.slice(i + 1)) {
        if ([a, b].some((m) => ignored.includes(spanKey(kind, m.span)))) continue;
        if (a.span.source === b.span.source && a.span.start === b.span.start) continue;
        if (!compatible(a, b)) continue;
        const message = differs(a, b);
        if (!message) continue;
        const categories = cats(a);
        if (a.span.source < b.span.source && hedged(a, categories[0]) && !hedged(b, categories[0])) continue;
        const id = `${kind}:${a.span.source}.${a.span.start}-${b.span.source}.${b.span.start}`;
        const corrected = (b.span.source > a.span.source || b.span.start > a.span.start) && CORRECTION.test(b.span.quote) && !hedged(b, categories[0]);
        const list = corrected ? replaced : out;
        if (!list.some((c) => c.id === id)) list.push({ id, kind, message, categories, a: a.span, b: b.span });
      }
    });
  };

  compare(money, "budget", () => ["budget"], (a, b) =>
    (a.currency ?? "") !== (b.currency ?? "") || a.hi! < b.lo! || b.hi! < a.lo! ? "Different budget amounts" : null,
    (a, b) => (a.scope ?? "budget") === (b.scope ?? "budget"));
  compare(dates, "date", () => ["launch_date"], (a, b) => (a.key !== b.key ? "Conflicting timing" : null));
  compare(features, "feature", (a) => FEATURES.find((f) => f[0] === a.key)![2], (a, b) =>
    a.key === b.key && a.negated !== b.negated ? `Both wanted and declined: ${a.key}` : null);
  compare(pages, "pages", () => ["pages"], (a, b) =>
    a.hi! < b.lo! || b.hi! < a.lo! ? "Different page counts" : null,
    (a, b) => (a.scope ?? "all") === (b.scope ?? "all"));
  compare(colours, "design", () => ["design_style", "colour_type"], (a, b) =>
    a.key === b.key ? null : "Different colour preferences",
    (a, b) => (a.scope ?? "global") === (b.scope ?? "global"));
  compare(styles, "design", () => ["design_style"], (a, b) => {
    const [x, i] = a.key.split(":"), [y, j] = b.key.split(":");
    return x === y && i !== j ? `Opposite style requests: ${x}` : null;
  });
  compare(things, "deliverable", () => ["deliverable"], (a, b) => (a.key === b.key && a.negated !== b.negated ? `Both wanted and declined: ${a.key}` : null));
  return { conflicts: out, replaced };
}

export { overlaps };
