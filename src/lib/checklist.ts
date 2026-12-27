import type { Category, Priority, ProjectTypeT } from "./schema";

export interface ChecklistEntry {
  category: Category;
  label: string;
  priority: Priority;
}

export const WEBSITE: ChecklistEntry[] = [
  { category: "deliverable", label: "Deliverable", priority: "Blocking" },
  { category: "business_context", label: "Business and audience", priority: "Important" },
  { category: "launch_date", label: "Launch date", priority: "Blocking" },
  { category: "online_ordering", label: "Online ordering or booking", priority: "Blocking" },
  { category: "payment", label: "Payment method", priority: "Conditional" },
  { category: "design_style", label: "Visual style and references", priority: "Important" },
  { category: "pages", label: "Pages and sections", priority: "Important" },
  { category: "content_owner", label: "Content and photos supplied by", priority: "Important" },
  { category: "domain_hosting", label: "Domain and hosting", priority: "Important" },
  { category: "budget", label: "Budget", priority: "Important" },
];

export const GENERAL: ChecklistEntry[] = [
  { category: "deliverable", label: "Deliverable", priority: "Blocking" },
  { category: "launch_date", label: "Launch date", priority: "Blocking" },
  { category: "content_owner", label: "Content and assets supplied by", priority: "Important" },
  { category: "budget", label: "Budget", priority: "Important" },
];

export const LOGO_BRANDING: ChecklistEntry[] = [
  { category: "deliverable", label: "Deliverable", priority: "Blocking" },
  { category: "business_context", label: "Brand and business context", priority: "Important" },
  { category: "file_formats", label: "Deliverables and file formats", priority: "Important" },
  { category: "design_style", label: "Visual style and references", priority: "Important" },
  { category: "colour_type", label: "Colour and typography preferences", priority: "Important" },
  { category: "usage_rights", label: "Usage rights and platforms", priority: "Important" },
  { category: "revisions", label: "Revision rounds", priority: "Important" },
  { category: "launch_date", label: "Delivery date", priority: "Blocking" },
  { category: "content_owner", label: "Brand assets and content supplied by", priority: "Important" },
  { category: "budget", label: "Budget", priority: "Important" },
];

export function checklistFor(t: ProjectTypeT): ChecklistEntry[] {
  if (t === "logo_branding") return LOGO_BRANDING;
  return t === "general" ? GENERAL : WEBSITE;
}

/** Categories where a stated value can still lack a specific value. */
export const EXACT_CATEGORIES = {
  launch_date: { missing: "launch_date_exact", label: "Exact launch date", priority: "Blocking" },
  budget: { missing: "budget_exact", label: "Exact budget or range", priority: "Important" },
} as const;
