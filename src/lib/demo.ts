import { normalizePlain } from "./normalize";
import type { CandidateT, ProjectTypeT } from "./schema";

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
  projectType?: ProjectTypeT;
  reply: { text: string; candidates: CandidateT[] };
}

/** Shorthand for a plainly stated candidate. */
const yes = (category: CandidateT["category"], label: string, quote: string, exact = false) =>
  c({ category, label, quote, status: "confirmed", exact });

/** Six built-in demo requests, each with a follow-up reply. "Try sample" picks one at random. All run through the real verifier. */
export const DEMO_SAMPLES: DemoSample[] = [
  {
    text: SAMPLE_TEXT,
    candidates: DEMO_CANDIDATES,
    reply: {
      text: "Yes, we do want online ordering. Customers should pay by UPI. Please launch on 1 November. Our budget is 35,000 rupees.",
      candidates: [
        yes("online_ordering", "Online ordering", "we do want online ordering"),
        yes("payment", "UPI", "Customers should pay by UPI"),
        yes("launch_date", "Launch on 1 November", "Please launch on 1 November", true),
        yes("budget", "Budget of 35,000 rupees", "Our budget is 35,000 rupees", true),
        yes("pages", "Menu page", "Please launch a menu page"),
        yes("design_style", "Modern design", "we do want modern ordering"),
      ],
    },
  },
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
    reply: {
      text: "Online payments by UPI, yes. Our budget is 45,000 rupees. Trainers will write the text.",
      candidates: [
        yes("payment", "UPI payments", "Online payments by UPI, yes"),
        yes("budget", "Budget of 45,000 rupees", "Our budget is 45,000 rupees", true),
        yes("content_owner", "Trainers write the text", "Trainers will write the text"),
      ],
    },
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
    reply: {
      text: "Go live by 1 March. Budget is 30,000 rupees. We need home, menu and contact pages.",
      candidates: [
        yes("launch_date", "Live by 1 March", "Go live by 1 March", true),
        yes("budget", "Budget of 30,000 rupees", "Budget is 30,000 rupees", true),
        yes("pages", "Home, menu and contact", "home, menu and contact pages"),
      ],
    },
  },
  {
    text: "Need a website for my startup, ASAP. Make it look cool and professional, you know what I mean. Will discuss the rest on a call. Flexible on budget.",
    candidates: [
      c({ category: "deliverable", label: "A website", quote: "Need a website", status: "confirmed" }),
      c({ category: "launch_date", label: "As soon as possible", quote: "ASAP", status: "unclear", reason: "No date." }),
      c({ category: "design_style", label: "Cool and professional look", quote: "look cool and professional", status: "unclear", reason: "Subjective." }),
      c({ category: "budget", label: "Flexible budget", quote: "Flexible on budget", status: "unclear", reason: "No figure." }),
    ],
    reply: {
      text: "We sell invoicing software to freelancers. Launch on 3 March. Budget is 60,000 rupees.",
      candidates: [
        yes("business_context", "Invoicing software for freelancers", "We sell invoicing software to freelancers"),
        yes("launch_date", "Launch on 3 March", "Launch on 3 March", true),
        yes("budget", "Budget of 60,000 rupees", "Budget is 60,000 rupees", true),
      ],
    },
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
    reply: {
      text: "We will send photos and text. Budget is 25,000 rupees.",
      candidates: [
        yes("content_owner", "Client sends photos and text", "We will send photos and text"),
        yes("budget", "Budget of 25,000 rupees", "Budget is 25,000 rupees", true),
      ],
    },
  },
  {
    text: "Hi, I am starting a tea brand called Chai Katha. I need a logo, earthy colours, maybe a hand-drawn feel. I want SVG and PNG files. Need it by 10 February. Budget is 15,000 rupees.",
    projectType: "logo_branding",
    candidates: [
      yes("business_context", "Tea brand Chai Katha", "I am starting a tea brand called Chai Katha"),
      yes("deliverable", "A logo", "I need a logo"),
      yes("colour_type", "Earthy colours", "earthy colours"),
      c({ category: "design_style", label: "Hand-drawn feel", quote: "maybe a hand-drawn feel", status: "unclear", reason: "Undecided." }),
      yes("file_formats", "SVG and PNG", "I want SVG and PNG files"),
      yes("launch_date", "Needed by 10 February", "Need it by 10 February", true),
      yes("budget", "Budget of 15,000 rupees", "Budget is 15,000 rupees", true),
    ],
    reply: {
      text: "Two rounds of revisions please. We will use it on packaging and Instagram. Our budget is 25,000 rupees.",
      candidates: [
        yes("revisions", "Two revision rounds", "Two rounds of revisions please"),
        yes("usage_rights", "Packaging and Instagram", "We will use it on packaging and Instagram"),
        yes("budget", "Budget of 25,000 rupees", "Our budget is 25,000 rupees", true),
      ],
    },
  },
];

const key = (t: string) => normalizePlain(t);

/** Canned candidates for a built-in sample text, or null if the text is not a built-in sample. */
export function demoCandidatesFor(text: string): CandidateT[] | null {
  const k = key(text);
  return DEMO_SAMPLES.flatMap((s) => [s, s.reply]).find((s) => key(s.text) === k)?.candidates ?? null;
}

export function demoSampleFor(text: string): DemoSample | null {
  return DEMO_SAMPLES.find((s) => key(s.text) === key(text)) ?? null;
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
