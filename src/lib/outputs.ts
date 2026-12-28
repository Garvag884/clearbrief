import { checklistFor, EXACT_CATEGORIES } from "./checklist";
import { isConflicted, type Contradiction } from "./contradictions";
import type { MissingCategory, Priority, ProjectTypeT, ReviewItem } from "./schema";

export interface ChecklistRow { id: string; text: string; confirmed: boolean }
export interface Question { id: string; text: string; priority: Priority }

const TBC = "To be confirmed";

export function buildBrief(items: ReviewItem[], projectType: ProjectTypeT, conflicts: Contradiction[] = []): string {
  // A quote in an open conflict is never presented as agreed scope.
  const conf = items.filter((i) => i.status === "confirmed" && !isConflicted(i, conflicts));
  const unclear = items.filter((i) => i.status === "unclear" || (i.status === "confirmed" && isConflicted(i, conflicts)));
  const miss = items.filter((i) => i.status === "missing");
  const L: string[] = ["# Project brief (draft)", "", "## Confirmed (client's own words)"];
  if (!conf.length) L.push("- Nothing confirmed yet.");
  for (const i of conf) L.push(`- ${i.label} (“${i.quote}”)`);
  L.push("", `## ${TBC}`);
  if (!unclear.length && !miss.length) L.push("- Nothing open.");
  for (const i of unclear) L.push(`- ${i.label}: ${TBC}. Client said “${i.quote}”.`);
  for (const i of miss) L.push(`- ${i.label}: ${TBC} (${i.priority}).`);
  if (conflicts.length) {
    L.push("", "## Conflicts to resolve");
    for (const c of conflicts) L.push(`- ${c.message}: “${c.a.quote}” vs “${c.b.quote}”`);
  }
  L.push("", `_Project type: ${projectType}. Drafted from the client's messages only; review before sharing._`);
  return L.join("\n");
}

export function buildChecklist(items: ReviewItem[], projectType: ProjectTypeT, conflicts: Contradiction[] = []): ChecklistRow[] {
  const rows: ChecklistRow[] = [];
  const by = (c: MissingCategory) => items.filter((i) => i.category === c);
  for (const e of checklistFor(projectType)) {
    const found = by(e.category).filter((i) => i.status !== "missing");
    const all = found.filter((i) => i.status === "confirmed");
    const precise = all.filter((i) => i.exact);
    const best = EXACT_CATEGORIES[e.category as keyof typeof EXACT_CATEGORIES] && precise.length ? precise : all;
    const conf = best[0];
    const ex = EXACT_CATEGORIES[e.category as keyof typeof EXACT_CATEGORIES];
    const exMissing = ex ? by(ex.missing).length > 0 : false;
    if (e.category === "payment" && found.length === 0 && by("payment").length === 0) continue;
    if (found.some((i) => isConflicted(i, conflicts))) {
      rows.push({ id: `row-${e.category}`, text: `${e.label}: ${TBC} (conflicting statements)`, confirmed: false });
    } else if (conf && !exMissing) {
      rows.push({ id: `row-${e.category}`, text: `${e.label}: ${best.map((i) => i.label).join(", ")}`, confirmed: true });
    } else if (conf && exMissing && ex) {
      rows.push({ id: `row-${e.category}`, text: `${ex.label} (stated: “${conf.quote}”): ${TBC}`, confirmed: false });
    } else if (found.length) {
      rows.push({ id: `row-${e.category}`, text: `${e.label}: ${TBC} (client said “${found[0].quote}”)`, confirmed: false });
    } else {
      rows.push({ id: `row-${e.category}`, text: `${e.label}: ${TBC}`, confirmed: false });
    }
  }
  return rows;
}

const MISSING_Q: Record<MissingCategory, string> = {
  deliverable: "What would you like me to build? A short description of the main goal is enough.",
  business_context: "Could you tell me a bit about your business and who the website is for?",
  launch_date: "What exact calendar date should this be live?",
  launch_date_exact: "What exact calendar date should this be live?",
  online_ordering: "Should customers be able to order, book or pay online, or should the site only show information and contact details?",
  payment: "Which payment methods should customers be able to use (for example UPI or cards)?",
  design_style: "Could you share two or three websites whose look and feel you like?",
  pages: "Which pages or sections do you need (for example home, menu, about, contact)?",
  content_owner: "Will you provide the text, photos and logo, or should those be created?",
  domain_hosting: "Do you already have a domain name and hosting?",
  budget: "Roughly what budget range should I plan for?",
  budget_exact: "Could you share a specific budget number or range?",
  file_formats: "Which deliverables and file formats do you need (for example SVG, PNG, PDF, social media sizes)?",
  colour_type: "Do you have colour or font preferences, or any to avoid?",
  usage_rights: "Where will the logo be used (web, print, packaging, signage), and do you need full ownership?",
  revisions: "How many rounds of revisions do you expect?",
};
const LOGO_Q: Partial<Record<MissingCategory, string>> = {
  business_context: "Could you tell me about your brand, what it does and who it is for?",
  launch_date: "By what exact calendar date do you need the final files?",
  launch_date_exact: "By what exact calendar date do you need the final files?",
  design_style: "Could you share two or three logos or brands whose style you like?",
  content_owner: "Do you have existing brand assets or a tagline you will supply?",
};
const UNCLEAR_Q: Partial<Record<MissingCategory, string>> = {
  design_style: "Could you share two or three websites whose look and feel you like, so I understand what you mean?",
  online_ordering: "Do you want customers to order or book online, or only see information?",
  launch_date: "What exact calendar date should this be live?",
  budget: "Could you share a specific budget number or range?",
  pages: "Which pages or sections exactly do you need?",
  content_owner: "Who will provide the content, photos and logo?",
  domain_hosting: "Do you already own a domain, and where is it hosted?",
};

export function buildQuestions(items: ReviewItem[], projectType: ProjectTypeT = "website", conflicts: Contradiction[] = []): Question[] {
  const logo = projectType === "logo_branding" ? LOGO_Q : {};
  const out: Question[] = [];
  const seen = new Set<string>();
  const add = (id: string, text: string, priority: Priority) => {
    if (seen.has(text)) return;
    seen.add(text);
    out.push({ id, text, priority });
  };
  for (const c of conflicts) add(`q-${c.id}`, `You mentioned “${c.a.quote}” and also “${c.b.quote}”. Which one is current?`, "Blocking");
  for (const i of items) {
    if (isConflicted(i, conflicts)) continue;
    if (i.status === "unclear") {
      const core = ["launch_date", "online_ordering", "deliverable"].includes(i.category);
      const q = logo[i.category] ?? UNCLEAR_Q[i.category] ?? "Could you clarify this so I can scope it exactly?";
      add(`q-${i.id}`, `You mentioned “${i.quote}”. ${q}`, core ? "Blocking" : "Important");
    } else if (i.status === "missing") {
      const base = logo[i.category] ?? MISSING_Q[i.category];
      add(`q-${i.id}`, i.priority === "Conditional" ? `If online payment is needed: ${base[0].toLowerCase()}${base.slice(1)}` : base, i.priority ?? "Important");
    }
  }
  const rank = { Blocking: 0, Important: 1, Conditional: 2 } as const;
  return out.sort((a, b) => rank[a.priority] - rank[b.priority]);
}

export const QUESTIONS_INTRO =
  "Hi! Thanks for sharing the project details. Before I prepare a quote, could you please clarify a few things?";

export function formatQuestionsMessage(questions: Question[]): string {
  return `${QUESTIONS_INTRO}\n\n${questions.map((q, i) => `${i + 1}. ${q.text}`).join("\n")}`;
}
