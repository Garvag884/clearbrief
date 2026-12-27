import { z } from "zod";

export const STATUSES = ["confirmed", "unclear", "missing"] as const;
export type Status = (typeof STATUSES)[number];
export const PRIORITIES = ["Blocking", "Important", "Conditional"] as const;
export type Priority = (typeof PRIORITIES)[number];

export const CATEGORIES = [
  "deliverable",
  "business_context",
  "launch_date",
  "online_ordering",
  "payment",
  "design_style",
  "pages",
  "content_owner",
  "domain_hosting",
  "budget",
  // Logo & Branding only
  "file_formats",
  "colour_type",
  "usage_rights",
  "revisions",
] as const;
export type Category = (typeof CATEGORIES)[number];

/** Missing-only derived categories (value stated but not specific enough). */
export type MissingCategory = Category | "launch_date_exact" | "budget_exact";

export const ProjectType = z.enum(["website", "general", "logo_branding"]);
export type ProjectTypeT = z.infer<typeof ProjectType>;

export const MAX_INPUT_CHARS = 4000;

export const AnalyzeRequest = z.object({
  text: z.string().trim().min(3, "Paste a client request first.").max(MAX_INPUT_CHARS, `Max ${MAX_INPUT_CHARS} characters.`),
  projectType: ProjectType.default("website"),
  demo: z.boolean().optional(),
  mode: z.enum(["request", "reply"]).optional(),
});

/** What the model must return. The model is an extractor, never the authority. */
export const Candidate = z.object({
  category: z.enum(CATEGORIES),
  label: z.string().trim().min(1).max(160),
  quote: z.string().trim().min(2).max(400),
  status: z.enum(["confirmed", "unclear"]),
  exact: z.boolean().default(false),
  negated: z.boolean().default(false),
  reason: z.string().trim().max(240).default(""),
});
export type CandidateT = z.infer<typeof Candidate>;

export const ExtractResponse = z.object({ candidates: z.array(Candidate).max(40) });

export interface ReviewItem {
  id: string;
  status: Status;
  category: MissingCategory;
  label: string;
  /** Verified quote exactly as it appears in the original text (null only for Missing). */
  quote: string | null;
  start: number | null;
  end: number | null;
  priority?: Priority; // Missing only
  note: string;
  flags: string[];
  exact?: boolean; // code-checked: a specific date/amount is stated
  negated?: boolean; // code-checked: the client explicitly declined it
  source?: number; // 0 = original request, n = nth client reply
}

/** A dropped AI quote that closely resembles the source. A warning, never evidence. */
export interface NearMiss {
  category: Category;
  label: string;
  proposed: string;
  closest: string;
  source?: number;
}

export interface Analysis {
  items: ReviewItem[];
  rejected: number; // AI candidates discarded because the quote could not be verified
  demo: boolean;
  nearMisses: NearMiss[];
}

/** Client-side check of the API response. */
export const AnalysisResponse = z.object({
  items: z.array(z.object({
    id: z.string(), status: z.enum(STATUSES), category: z.string(), label: z.string(),
    quote: z.string().nullable(), start: z.number().nullable(), end: z.number().nullable(),
    note: z.string(), flags: z.array(z.string()),
  }).passthrough()),
  rejected: z.number(),
  demo: z.boolean(),
  nearMisses: z.array(z.object({ category: z.string(), label: z.string(), proposed: z.string(), closest: z.string() }).passthrough()),
});
