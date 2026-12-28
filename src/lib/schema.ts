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

export const MISSING_CATEGORIES = [...CATEGORIES, "launch_date_exact", "budget_exact"] as const;

export const ReviewItemSchema = z
  .object({
    id: z.string().min(1).max(160),
    status: z.enum(STATUSES),
    category: z.enum(MISSING_CATEGORIES),
    label: z.string().min(1).max(200),
    quote: z.string().max(600).nullable(),
    start: z.number().int().min(0).nullable(),
    end: z.number().int().min(0).nullable(),
    priority: z.enum(PRIORITIES).optional(),
    note: z.string().max(500),
    flags: z.array(z.string().max(80)).max(20),
    exact: z.boolean().optional(),
    negated: z.boolean().optional(),
    source: z.number().int().min(0).max(50).optional(),
  })
  .superRefine((item, ctx) => {
    if (item.status === "missing") {
      if (item.quote !== null || item.start !== null || item.end !== null) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Missing items cannot carry a quote or span." });
      }
      if (!item.priority) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Missing items must include a priority." });
      }
    } else if (item.quote !== null) {
      if (item.start === null || item.end === null || item.end < item.start) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Quoted items must have valid start/end offsets." });
      }
    } else if (item.start !== null || item.end !== null) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Offsets require a quote." });
    }
  });

export const NearMissSchema = z.object({
  category: z.enum(CATEGORIES),
  label: z.string().min(1).max(200),
  proposed: z.string().max(600),
  closest: z.string().max(600),
  source: z.number().int().min(0).max(50).optional(),
});

/** Client-side check of the API response. */
export const AnalysisResponse = z.object({
  items: z.array(ReviewItemSchema).max(80),
  rejected: z.number().int().min(0).max(200),
  demo: z.boolean(),
  nearMisses: z.array(NearMissSchema).max(40),
});

export const SAVED_REVIEW_VERSION = 1;

export const ChecklistRowSchema = z.object({
  id: z.string().min(1).max(160),
  text: z.string().max(500),
  confirmed: z.boolean(),
});

/** Strict validation for tab-local sessionStorage refresh recovery. */
export const SavedReview = z.object({
  version: z.literal(SAVED_REVIEW_VERSION),
  text: z.string().max(MAX_INPUT_CHARS),
  analysedType: ProjectType,
  result: AnalysisResponse,
  items: z.array(ReviewItemSchema).max(80),
  messages: z.array(z.string().max(MAX_INPUT_CHARS)).min(1).max(50),
  nearMisses: z.array(NearMissSchema).max(80),
  dropped: z.number().int().min(0).max(1000),
  resolved: z.array(z.string().max(200)).max(200),
  brief: z.string().max(20_000),
  briefDirty: z.boolean(),
  rows: z.array(ChecklistRowSchema).max(100),
  rowsDirty: z.boolean(),
});
