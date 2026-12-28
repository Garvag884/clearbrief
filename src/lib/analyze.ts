import { checklistFor, EXACT_CATEGORIES } from "./checklist";
import { applyCorrections } from "./contradictions";
import { clauseWindow, hedgeFlags } from "./classify";
import type { Analysis, CandidateT, Category, MissingCategory, NearMiss, Priority, ProjectTypeT, ReviewItem } from "./schema";
import { normalizePlain } from "./normalize";
import { nearMiss, verifyQuote } from "./verify";

export type Extractor = (text: string, projectType: ProjectTypeT) => Promise<CandidateT[]>;

/** Code-side sanity checks on AI output. They can only demote (to Unclear) or narrow flags, never promote. */
const WORDCHAR = /[\p{L}\p{N}]/u;
/** A quote must not start or end inside a word ("web" inside "website"). Short whole-word quotes like "UPI" or "3 March" are fine. */
function cutsWord(text: string, start: number, end: number): boolean {
  return (start > 0 && WORDCHAR.test(text[start - 1]) && WORDCHAR.test(text[start])) || (end < text.length && WORDCHAR.test(text[end]) && WORDCHAR.test(text[end - 1]));
}
const NEGATION = /\b(no|not|without|never|none|nahi|nahin|bina|mat|don'?t|do not|doesn'?t|does not)\b|n't|नहीं|बिना/i;
// Negation only counts inside the quote's own clause: a sentence end, "but", or a new "we/I ..." starts another one.
const CLAUSE_BREAK = /[.!?;\n।]|,\s*(?=(?:we|i|but|and (?:we|i))\b)|\b(?:but|however|though|although|lekin)\b|लेकिन|\band (?=(?:we|i)\b)/i;
const TRAILING_NEGATION = /^\s*(?:(?:is|are)\s+)?(?:nahi|nahin|नहीं|मत|not (?:needed|required|wanted))/i;
function isNegated(text: string, start: number, end: number): boolean {
  const before = text.slice(0, start).split(CLAUSE_BREAK).pop()!;
  return NEGATION.test(normalizePlain(before + text.slice(start, end))) || TRAILING_NEGATION.test(text.slice(end));
}

// An exact date names a day AND a month. "tomorrow", "Friday" or "next month" do not.
const MONTHS = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|जनवरी|फरवरी|फ़रवरी|मार्च|अप्रैल|मई|जून|जुलाई|अगस्त|सितंबर|अक्टूबर|नवंबर|दिसंबर)";
const DAY = "(?:0?[1-9]|[12]\\d|3[01]|[०-९]{1,2})(?:st|nd|rd|th)?";
const CALENDAR_DATE = new RegExp(
  `(?<![\\p{L}\\p{N}])(?:${DAY}(?:\\s+of)?[\\s-]+${MONTHS}|${MONTHS}\\s+${DAY}|\\d{4}-\\d{2}-\\d{2}|\\d{1,2}[/.-]\\d{1,2}[/.-](?:\\d{4}|\\d{2}))(?![\\p{L}\\p{M}\\p{N}])`,
  "iu",
);
const AMOUNT = /[\d०-९]|\b(one|two|three|four|five|six|seven|eight|nine|ten|hundred|thousand|lakh|crore)\b|हजार|हज़ार|लाख|करोड़/i;
const MONTH_INDEX: Record<string, number> = { jan:0,january:0,feb:1,february:1,mar:2,march:2,apr:3,april:3,may:4,jun:5,june:5,jul:6,july:6,aug:7,august:7,sep:8,sept:8,september:8,oct:9,october:9,nov:10,november:10,dec:11,december:11 };
function hasValidCalendarDate(quote: string): boolean {
  const m = quote.match(CALENDAR_DATE);
  if (!m) return false;
  const value = m[0].replace(/[०-९]/g, (d) => String("०१२३४५६७८९".indexOf(d)));
  const iso = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) {
    const [, y, mo, d] = iso.map(Number);
    const date = new Date(Date.UTC(y, mo - 1, d));
    return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
  }
  const numeric = value.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/);
  if (numeric) {
    const d = Number(numeric[1]), mo = Number(numeric[2]), y0 = Number(numeric[3]);
    const y = numeric[3].length === 2 ? (y0 >= 70 ? 1900 + y0 : 2000 + y0) : y0;
    const date = new Date(Date.UTC(y, mo - 1, d));
    return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
  }
  const dayFirst = value.match(/^(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?([\p{L}\p{M}]+)$/iu);
  const monthFirst = value.match(/^([\p{L}\p{M}]+)\s+(\d{1,2})(?:st|nd|rd|th)?$/iu);
  if (dayFirst || monthFirst) {
    const day = Number(dayFirst?.[1] ?? monthFirst?.[2]);
    const monthText = (dayFirst?.[2] ?? monthFirst?.[1] ?? "").toLowerCase();
    const hindiMonths: Record<string, number> = { "जनवरी":0,"फरवरी":1,"फ़रवरी":1,"मार्च":2,"अप्रैल":3,"मई":4,"जून":5,"जुलाई":6,"अगस्त":7,"सितंबर":8,"अक्टूबर":9,"नवंबर":10,"दिसंबर":11 };
    const month = MONTH_INDEX[monthText.slice(0, 3)] ?? MONTH_INDEX[monthText] ?? hindiMonths[monthText];
    if (month === undefined) return false;
    const date = new Date(Date.UTC(2024, month, day));
    return date.getUTCMonth() === month && date.getUTCDate() === day;
  }
  return false;
}
const isExact = (category: Category, quote: string) => (category === "launch_date" ? hasValidCalendarDate(quote) : AMOUNT.test(quote));
const CATEGORY_EVIDENCE: Partial<Record<Category, RegExp>> = {
  deliverable: /\b(website|site|web ?page|landing|portfolio|app|logo|brand|identity|mark|shop|store|blog|portal|platform|storefront|ecommerce|e-commerce|redesign|build|develop|banana|banani|banwana|banwani)\b|वेबसाइट|साइट|लोगो|ब्रांड|ऐप/i,
  business_context: /\b(run|own|bakery|cafe|restaurant|shop|store|dukaan|dukan|vyapar|karobar|studio|agency|clinic|gym|brand|startup|business|company|coach|coaching|class(?:es)?|tuition|tutor|salon|hotel|freelanc|e-?commerce|b2b|b2c|saas|tool|product|audience|customers?|clients?|grahak|sneakers?|jewel|cloth|food|fitness|edtech|fintech|real ?estate|sell|make|offer|serve|founder|dentist|school|academy|photographer|wedding|boutique|ngo|trust|charity|non-?profit|chalata|chalate|chalati)\b|बेकरी|दुकान|बिजनेस|कंपनी|स्टार्टअप|क्लीनिक|सैलून|ब्रांड|ग्राहक|कैफे|रेस्टोरेंट/i,
  launch_date: /\d|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*|\b(mon|tues|wednes|thurs|fri|satur|sun)day|today|tomorrow|tak|mahine|hafte|week|month|year|day|deadline|launch|live|before|by|until|till|diwali|eid|holi|christmas|festival|season|asap|soon|jaldi|jald|quarter|जल्दी|तारीख|महीने|हफ्ते/i,
  budget: /\d|₹|\$|\brs\b|\binr\b|usd|rupee|rupaye?|dollar|lakh|crore|hazaa?r|budget|kharcha?|\bpaisa\b|\bpaise\b|\bk\b|pay|price|cost|afford|spend|बजट|रुपये|खर्च|लाख|हजार/i,
  payment: /upi|card|paypal|stripe|razorpay|paytm|gpay|cash|\bcod\b|net ?banking|wallet|bank|pay|credit|debit|bhugtan|पेमेंट|यूपीआई|कार्ड|कैश/i,
  online_ordering: /order|book|checkout|cart|shop|store|buy|sell|kharid|bikri|mangwana|donat|reserv|appointment|payment|subscri|commerce|purchase|ऑर्डर|बुकिंग|कार्ट|शॉप/i,
  design_style: /\b(modern|clean|simple|minimal|bold|dark|light|classic|luxury|premium|elegant|sleek|professional|playful|fun|cute|vintage|retro|corporate|creative|attractive|beautiful|nice|cool|good|look|feel|style|design|theme|vibes?|aesthetic|reference|inspired|warm|earthy|vibrant|pastel|bright|neutral|matte|glossy|colou?rs?|browns?|greens?|blues?|reds?|dope|fire|lit|mid|accha|acha|badiya|badhiya|sundar|sunder|mast|saaf)\b|आधुनिक|मॉडर्न|सिंपल|सुंदर|अच्छा|बढ़िया|स्टाइल|डिजाइन|प्रोफेशनल/i,
  pages: /\b(pages?|sections?|home|about|contact|menu|gallery|blog|faq|pricing|services?|portfolio|products?|checkout|login|signup|dashboard|forms?|features?|tabs?|screens?|hero|footer|header|shop|panne|sampark)\b|पेज|सेक्शन|होम|कांटेक्ट|मेन्यू|गैलरी|ब्लॉग/i,
  // Require an actual actor + provision/creation action or explicit possession of named assets.
  // Merely mentioning “client”, “we”, or an unrelated verb is not evidence of content ownership.
  content_owner: /\b(?:i|we|the client|client|you|our team|my team|trainers?|designers?|developers?|writers?|photographers?|the team|the agency)\s+(?:will\s+|'ll\s+)?(?:provide|supply|send|share|write|shoot|create|source|draft|prepare|deliver)\b|\b(?:i|we)\s+(?:already\s+)?have\s+(?:the\s+|our\s+|all\s+)?(?:logo|photos?|text|copy|content|images?|videos?)\b|\b(?:my|our)\s+(?:own\s+)?(?:logo|photos?|text|copy|content|images?|videos?)\b|\b(?:content|copy|photos?|images?|videos?)\s+(?:will\s+be\s+)?(?:provided|supplied|sent)\s+by\s+(?:me|us|the client|client)\b|\b(?:hum|ham|main|mein|client)\b.*\b(?:bhejenge|bhejunga|bhejungi|denge|dunga|dungi|likhenge|likhunga|de denge|de dunga)\b|\b(?:mere|hamare|humare)\s+paas\s+(?:logo|photos?|text|copy|content|images?|videos?)\b|हम\s+(?:भेजेंगे|देंगे|लिखेंगे)|मैं\s+(?:भेजूँगा|भेजूंगी|दूँगा|दूँगी|लिखूँगा|लिखूँगी)|(?:फोटो|कंटेंट|टेक्स्ट)\s+(?:भेजेंगे|देंगे|दे देंगे)/i,
  domain_hosting: /domain|host|\.com|\.in\b|godaddy|hostinger|namecheap|vercel|wordpress|server|dns|डोमेन|होस्टिंग/i,
  file_formats: /png|svg|pdf|jpe?g|eps|\bai\b|vector|file|format|source|print|फ़ाइल|फाइल|पीडीएफ/i,
  colour_type: /\b(colou?rs?|palette|hex|rgb|fonts?|typeface|typography|serif|sans|pastel|bright|dark|light|neon|monochrome|black|white|blue|red|green|yellow|gold|pink|purple|orange|brown|gr[ae]y|teal|navy|rang|kala|safed|neela|laal|hara|peela|gulabi)\b|रंग|कलर|फ़ॉन्ट|फॉन्ट/i,
  revisions: /revision|round|change|iteration|edit|option|badlav|badlaav|sudhar|बदलाव|रिवीजन/i,
  // Match whole words and meaningful usage/ownership phrases, not substrings such as “use” in “because”.
  usage_rights: /\b(?:usage rights?|rights?\s+(?:for|to)|own(?:ership)?|owned|license|licensing|trademark|commercial use|personal use|for use|will use|used on|use it on|use the logo|print|website|web|social media|instagram|merchandise|packaging|signage|signboards?|business cards?|menus?|cups?|mugs?|shirts?|t-?shirts?|banners?|posters?|flyers?|brochures?|labels?|stickers?|bags?|boxes?)\b/i,
};

// "E-commerce site for sneakers" names the product to build, not who the client is.
const IDENTIFIES = /\b(?:my|our|humara|hamara|hamari|humari|mera|meri|apni|apna|called|business|company|brand|clinic|gym|cafe|restaurant|bakery|studio|agency|school|academy|boutique|salon|startup|ngo|hotel|coaching|photographer|customers?|audience|sell|run|own|operate|serve|offer|make|founder)\b|मेरा|मेरी|हमारा|हमारी|अपनी|अपना/i;
const productOnly = (clause: string) => /\b(?:site|website|app|shop|store|landing page)\b/i.test(clause) && !IDENTIFIES.test(clause);

const ORDER = { confirmed: 0, unclear: 1, missing: 2 } as const;
const PRIO = { Blocking: 0, Important: 1, Conditional: 2 } as const;

/**
 * Pipeline: extract (AI, untrusted) -> verify quotes (code) -> classify (code) -> gaps (code).
 * Invariant: a Confirmed item always carries a quote that exists in `text`.
 */
export function buildAnalysis(
  text: string,
  projectType: ProjectTypeT,
  candidates: CandidateT[],
  demo = false,
): Analysis {
  const items: ReviewItem[] = [];
  const nearMisses: NearMiss[] = [];
  const seen = new Set<string>();
  let rejected = 0;
  let n = 0;

  for (const c of candidates) {
    const v = verifyQuote(text, c.quote);
    if (!v) {
      rejected++; // quote-or-nothing: unverifiable suggestions never reach the user as facts
      const near = nearMiss(text, c.quote);
      if (near) nearMisses.push({ category: c.category, label: c.label, proposed: c.quote, closest: near.text });
      continue;
    }
    if (c.category === "business_context" && productOnly(clauseWindow(text, v.start, v.end))) continue;
    const key = `${c.category}:${v.start}:${v.end}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const flags = hedgeFlags(text, v.start, v.end, c.category);
    let guard = "";
    if (c.status === "confirmed" && flags.length === 0) {
      if (cutsWord(text, v.start, v.end)) guard = "Quote starts or ends inside a word.";
      else if (CATEGORY_EVIDENCE[c.category] && !CATEGORY_EVIDENCE[c.category]!.test(v.text)) guard = `Quote does not clearly state ${c.label.toLowerCase()}.`;
      if (guard) flags.push("needs reviewer check");
    }
    const status = c.status === "confirmed" && flags.length === 0 ? "confirmed" : "unclear";
    const id = `${status}-${c.category}-${n++}`;
    items.push({
      id,
      status,
      category: c.category,
      label: c.label,
      quote: v.text,
      start: v.start,
      end: v.end,
      note:
        status === "confirmed"
          ? "Stated in the client's own words."
          : guard
            ? guard
            : flags.length
            ? `Vague or conditional wording: ${flags.map((f) => `"${f}"`).join(", ")}.`
            : c.reason || "Mentioned but ambiguous.",
      flags,
      // AI flags are only trusted when the verified text backs them up.
      exact: c.exact && isExact(c.category, v.text),
      negated: c.negated && isNegated(text, v.start, v.end),
    });
  }

  return { items: computeGaps(applyCorrections([text], items), projectType), rejected, demo, nearMisses };
}

/** Recomputes every Missing item from the evidence-backed items, then sorts. Safe to call again after edits or replies. */
export function computeGaps(current: ReviewItem[], projectType: ProjectTypeT): ReviewItem[] {
  const items = current.filter((i) => i.status !== "missing");
  const missing = (category: MissingCategory, label: string, priority: Priority, note: string) =>
    items.push({
      id: `missing-${category}`,
      status: "missing",
      category,
      label,
      quote: null,
      start: null,
      end: null,
      priority,
      note,
      flags: [],
    });

  const has = (cat: Category) => items.filter((i) => i.category === cat && i.status !== "missing");
  const orderingConfirmed = has("online_ordering").some((i) => i.status === "confirmed" && !i.negated);
  const orderingDeclined = has("online_ordering").some((i) => i.status === "confirmed" && i.negated);

  for (const e of checklistFor(projectType)) {
    const found = has(e.category);
    if (found.length === 0) {
      if (e.category === "payment") {
        if (orderingDeclined) continue;
        missing("payment", e.label, orderingConfirmed ? "Blocking" : "Conditional", orderingConfirmed ? "Online ordering is stated, so a payment method is needed." : "Needed only if online ordering or booking is in scope.");
      } else {
        missing(e.category, e.label, e.priority, "Not stated in the request.");
      }
      continue;
    }
    const ex = EXACT_CATEGORIES[e.category as keyof typeof EXACT_CATEGORIES];
    if (ex) {
      const confirmed = found.filter((i) => i.status === "confirmed");
      if (confirmed.length > 0 && !confirmed.some((i) => i.exact)) {
        missing(ex.missing, ex.label, ex.priority, "A general statement was made, but no specific value.");
      }
    }
  }

  items.sort(
    (a, b) =>
      ORDER[a.status] - ORDER[b.status] ||
      (a.priority ? PRIO[a.priority] : 0) - (b.priority ? PRIO[b.priority] : 0) ||
      (a.source ?? 0) - (b.source ?? 0) ||
      (a.start ?? 0) - (b.start ?? 0),
  );
  return items;
}

export async function analyze(text: string, projectType: ProjectTypeT, extract: Extractor, demo = false): Promise<Analysis> {
  const candidates = await extract(text, projectType);
  return buildAnalysis(text, projectType, candidates, demo);
}
