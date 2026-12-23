import { normalizePlain } from "./normalize";
import type { CandidateT } from "./schema";

export const SAMPLE_TEXT =
  "Hi, I run a bakery in Pune. I need a website, something modern. Maybe online ordering too. I'd like it live before Diwali.";

const c = (p: Partial<CandidateT> & Pick<CandidateT, "category" | "label" | "quote" | "status">): CandidateT => ({
  exact: false,
  negated: false,
  reason: "",
  ...p,
});

/**
 * DEMO ONLY: canned extraction for the built-in sample so the app works without an API key.
 * It still runs through the real verifier/classifier. The last candidate is deliberately
 * unverifiable to show the quote-or-nothing rule discarding it.
 */
export const DEMO_CANDIDATES: CandidateT[] = [
  c({ category: "business_context", label: "Client runs a bakery in Pune", quote: "I run a bakery in Pune", status: "confirmed" }),
  c({ category: "deliverable", label: "A website", quote: "I need a website", status: "confirmed" }),
  c({ category: "launch_date", label: "Live before Diwali", quote: "live before Diwali", status: "confirmed" }),
  c({ category: "design_style", label: "Modern look", quote: "something modern", status: "unclear", reason: "Subjective." }),
  c({ category: "online_ordering", label: "Online ordering", quote: "Maybe online ordering too", status: "confirmed" }),
  c({ category: "budget", label: "Budget of 50,000 rupees", quote: "Budget is 50,000 rupees", status: "confirmed", exact: true }),
];

interface DemoSample {
  text: string;
  candidates: CandidateT[];
}

/** Five built-in demo requests. "Try sample" picks one at random. All run through the real verifier. */
export const DEMO_SAMPLES: DemoSample[] = [
  { text: SAMPLE_TEXT, candidates: DEMO_CANDIDATES },
  {
    text: "Hello, I own a gym in Indore called FitHub. We want a website with class timings and a membership page. Not sure about online payments yet. Need it by 15 January. Budget is around 40k.",
    candidates: [
      c({ category: "business_context", label: "Client owns a gym in Indore", quote: "I own a gym in Indore", status: "confirmed" }),
      c({ category: "deliverable", label: "A website", quote: "We want a website", status: "confirmed" }),
      c({ category: "pages", label: "Class timings and membership page", quote: "class timings and a membership page", status: "confirmed" }),
      c({ category: "payment", label: "Online payments", quote: "Not sure about online payments yet", status: "unclear", reason: "Undecided." }),
      c({ category: "launch_date", label: "Needed by 15 January", quote: "Need it by 15 January", status: "confirmed", exact: true }),
      c({ category: "budget", label: "Budget around 40k", quote: "Budget is around 40k", status: "confirmed" }),
    ],
  },
  {
    text: "We run a small cafe in Jaipur. Looking for a site where people can see our menu and book tables. Colors should be warm, like our logo. We will send all photos ourselves. Domain is cafearoma.in, hosting we haven't decided.",
    candidates: [
      c({ category: "business_context", label: "Small cafe in Jaipur", quote: "We run a small cafe in Jaipur", status: "confirmed" }),
      c({ category: "deliverable", label: "Menu and table-booking site", quote: "a site where people can see our menu and book tables", status: "confirmed" }),
      c({ category: "online_ordering", label: "Table booking", quote: "book tables", status: "confirmed" }),
      c({ category: "design_style", label: "Warm colours, matching logo", quote: "Colors should be warm, like our logo", status: "unclear", reason: "Subjective." }),
      c({ category: "content_owner", label: "Client supplies photos", quote: "We will send all photos ourselves", status: "confirmed" }),
      c({ category: "domain_hosting", label: "Domain cafearoma.in", quote: "Domain is cafearoma.in", status: "confirmed" }),
      c({ category: "budget", label: "Budget of 20,000 rupees", quote: "Budget is 20,000 rupees", status: "confirmed", exact: true }),
    ],
  },
  {
    text: "Need a website for my startup, ASAP. Make it look cool and professional, you know what I mean. Will discuss the rest on a call. Flexible on budget.",
    candidates: [
      c({ category: "deliverable", label: "A website", quote: "Need a website", status: "confirmed" }),
      c({ category: "launch_date", label: "As soon as possible", quote: "ASAP", status: "unclear", reason: "No date." }),
      c({ category: "design_style", label: "Cool and professional look", quote: "look cool and professional", status: "unclear", reason: "Subjective." }),
      c({ category: "budget", label: "Flexible budget", quote: "Flexible on budget", status: "unclear", reason: "No figure." }),
    ],
  },
  {
    text: "Namaste, our NGO Asha Trust needs a donation website. People should donate through UPI. Launch on 1 April. We have no developer, so please handle hosting too. Nothing fancy on design.",
    candidates: [
      c({ category: "business_context", label: "NGO Asha Trust", quote: "our NGO Asha Trust", status: "confirmed" }),
      c({ category: "deliverable", label: "Donation website", quote: "needs a donation website", status: "confirmed" }),
      c({ category: "online_ordering", label: "Online donations", quote: "People should donate through UPI", status: "confirmed" }),
      c({ category: "payment", label: "UPI", quote: "UPI", status: "confirmed" }),
      c({ category: "launch_date", label: "Launch on 1 April", quote: "Launch on 1 April", status: "confirmed", exact: true }),
      c({ category: "domain_hosting", label: "Hosting handled by developer", quote: "please handle hosting too", status: "confirmed" }),
      c({ category: "design_style", label: "Simple design", quote: "Nothing fancy on design", status: "unclear", reason: "Vague." }),
    ],
  },
];

const key = (t: string) => normalizePlain(t);

/** Canned candidates for a built-in sample text, or null if the text is not a built-in sample. */
export function demoCandidatesFor(text: string): CandidateT[] | null {
  const k = key(text);
  return DEMO_SAMPLES.find((s) => key(s.text) === k)?.candidates ?? null;
}

export function isSample(text: string): boolean {
  return demoCandidatesFor(text) !== null;
}

let lastPicked = -1;
/** Random built-in sample text; never the same one twice in a row. */
export function pickSample(): string {
  let i = Math.floor(Math.random() * DEMO_SAMPLES.length);
  if (i === lastPicked) i = (i + 1) % DEMO_SAMPLES.length;
  lastPicked = i;
  return DEMO_SAMPLES[i].text;
}
