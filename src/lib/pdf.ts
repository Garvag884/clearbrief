import { isConflicted, type Contradiction } from "./contradictions";
import type { ChecklistRow, Question } from "./outputs";
import type { ReviewItem } from "./schema";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const list = (rows: string[], empty: string, tag = "ul") => (rows.length ? `<${tag}>${rows.map((r) => `<li>${r}</li>`).join("")}</${tag}>` : `<p>${empty}</p>`);

/** Self-contained light document for the browser's print dialog ("Save as PDF"). All client text is escaped. */
export function buildPrintHtml(o: { items: ReviewItem[]; rows: ChecklistRow[]; questions: Question[]; conflicts: Contradiction[]; status: string; date: string; editedBrief?: string }): string {
  const agreed = (i: ReviewItem) => i.status === "confirmed" && !isConflicted(i, o.conflicts);
  const conf = o.items.filter(agreed);
  const open = o.items.filter((i) => !agreed(i));
  const unclear = open.filter((i) => i.status !== "missing");
  const missing = open.filter((i) => i.status === "missing");
  const key = o.items.filter((i) => i.quote && ["deliverable", "launch_date", "content_owner"].includes(i.category));
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>ClearBrief project brief</title>
<style>
@page{margin:16mm}
body{font:11pt/1.5 -apple-system,"Segoe UI",Arial,sans-serif;color:#111;background:#fff;max-width:720px;margin:0 auto;padding:24px;overflow-wrap:anywhere}
h1{font-size:20pt;margin:0}h2{font-size:13pt;margin:20px 0 6px;border-bottom:1px solid #ccc;break-after:avoid}
li{margin:4px 0;break-inside:avoid;page-break-inside:avoid}ul,ol{padding-left:22px}h1,h2{break-inside:avoid;page-break-inside:avoid}h2{break-after:avoid-page;page-break-after:avoid}p{orphans:3;widows:3}ul.check{list-style:none;padding-left:0}h1,h2{font-family:Georgia,"Times New Roman",serif}h2{margin-top:22px}p,li,div{overflow-wrap:anywhere;word-break:break-word}q{color:#444}small{color:#555}
button{font:inherit;padding:8px 16px;margin-bottom:16px}
@media print{body{padding:0;max-width:none;font-size:10pt;line-height:1.38}h2{margin:15px 0 5px}li{margin:2px 0}ul.check{padding-left:0}ul.check li{padding:2px 0;border-bottom:1px solid #eee}button{display:none}}
</style></head><body>
<button onclick="window.print()">Print or save as PDF</button>
<h1>ClearBrief project brief</h1>
<small>${esc(o.date)} · ${esc(o.status)}. Draft for review.</small>
<p>${conf.length} confirmed, ${open.length} to be confirmed.</p>
${o.editedBrief !== undefined ? `<h2>Brief (edited by reviewer)</h2><p><small>Hand-edited text. The sections below come from the reviewed evidence.</small></p><div style="white-space:pre-wrap">${esc(o.editedBrief)}</div>` : ""}
${o.conflicts.length ? `<h2>Conflicts to resolve</h2>${list(o.conflicts.map((c) => `${esc(c.message)}: <q>${esc(c.a.quote)}</q> and <q>${esc(c.b.quote)}</q>`), "")}` : ""}
<h2>Confirmed scope</h2>${list(conf.map((i) => `${esc(i.label)}: <q>${esc(i.quote!)}</q>`), "Nothing confirmed yet.")}
<h2>Unclear: needs the client's answer</h2>${list(unclear.map((i) => `${esc(i.label)}: <q>${esc(i.quote!)}</q>`), "Nothing unclear.")}
<h2>Missing: not stated yet</h2>${list(missing.map((i) => esc(i.label)), "Nothing missing.")}
<h2>Deliverables, deadlines and responsibilities</h2>${list(key.map((i) => `${esc(i.label)} (${agreed(i) ? "Confirmed" : "Unclear"}): <q>${esc(i.quote!)}</q>`), "None stated yet.")}
<h2>Deliverables checklist</h2>${list(o.rows.map((r) => `${r.confirmed ? "☑" : "☐"} ${esc(r.text)}`), "No items.").replace("<ul>", '<ul class="check">')}
<h2>Priority questions</h2>${list(o.questions.map((q) => `<strong>${q.priority}:</strong> ${esc(q.text)}`), "No open questions.", "ol")}
</body></html>`;
}
