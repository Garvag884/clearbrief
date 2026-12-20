"use client";
import { useMemo, useState } from "react";
import { buildBrief, buildChecklist, buildQuestions, type ChecklistRow } from "@/lib/outputs";
import { SAMPLE_TEXT } from "@/lib/demo";
import { MAX_INPUT_CHARS, type Analysis, type ProjectTypeT, type ReviewItem } from "@/lib/schema";

const BADGE = {
  confirmed: "bg-green-100 text-green-900 border-green-300",
  unclear: "bg-amber-100 text-amber-900 border-amber-300",
  missing: "bg-red-100 text-red-900 border-red-300",
} as const;

function Highlighted({ text, items }: { text: string; items: ReviewItem[] }) {
  const spans = items
    .filter((i) => i.start !== null && i.end !== null)
    .sort((a, b) => a.start! - b.start!);
  const out: React.ReactNode[] = [];
  let pos = 0;
  spans.forEach((s) => {
    if (s.start! < pos) return;
    out.push(text.slice(pos, s.start!));
    out.push(
      <mark key={s.id} className={`rounded px-0.5 ${s.status === "confirmed" ? "bg-green-200" : "bg-amber-200"}`}>
        {text.slice(s.start!, s.end!)}
      </mark>,
    );
    pos = s.end!;
  });
  out.push(text.slice(pos));
  return <p className="whitespace-pre-wrap rounded border bg-white p-3 text-sm leading-relaxed">{out}</p>;
}

export default function ReviewApp() {
  const [text, setText] = useState("");
  const [projectType, setProjectType] = useState<ProjectTypeT>("website");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [analysedText, setAnalysedText] = useState("");
  const [result, setResult] = useState<Analysis | null>(null);
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [brief, setBrief] = useState("");
  const [briefDirty, setBriefDirty] = useState(false);
  const [rows, setRows] = useState<ChecklistRow[]>([]);
  const [rowsDirty, setRowsDirty] = useState(false);
  const [copied, setCopied] = useState("");

  const questions = useMemo(() => buildQuestions(items), [items]);

  function load(a: Analysis, t: string, pt: ProjectTypeT) {
    setResult(a);
    setItems(a.items);
    setAnalysedText(t);
    setBrief(buildBrief(a.items, pt));
    setBriefDirty(false);
    setRows(buildChecklist(a.items, pt));
    setRowsDirty(false);
  }

  async function run(demo: boolean, value = text) {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: value, projectType, demo }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message ?? "Something went wrong.");
      load(data as Analysis, value.trim(), projectType);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Network error. Try again.");
    } finally {
      setLoading(false);
    }
  }

  // Review edits: only Confirmed <-> Unclear. Missing can never become Confirmed (no quote exists).
  function update(next: ReviewItem[]) {
    setItems(next);
    if (!briefDirty) setBrief(buildBrief(next, projectType));
    if (!rowsDirty) setRows(buildChecklist(next, projectType));
  }
  const syncBrief = () => {
    setBrief(buildBrief(items, projectType));
    setBriefDirty(false);
  };
  const syncRows = () => {
    setRows(buildChecklist(items, projectType));
    setRowsDirty(false);
  };
  const demote = (id: string) => update(items.map((i) => (i.id === id ? { ...i, status: "unclear", note: "Moved to Unclear by reviewer." } : i)));
  const promote = (id: string) =>
    update(items.map((i) => (i.id === id && i.quote && i.flags.length === 0 ? { ...i, status: "confirmed", note: "Confirmed by reviewer; quote verified." } : i)));
  const remove = (id: string) => update(items.filter((i) => i.id !== id));

  async function copy(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      setTimeout(() => setCopied(""), 1500);
    } catch {
      setError("Copy failed. Select the text and copy manually.");
    }
  }
  function reset() {
    setResult(null);
    setItems([]);
    setText("");
    setBriefDirty(false);
    setRowsDirty(false);
    setError(null);
  }

  const groups = (["confirmed", "unclear", "missing"] as const).map((s) => ({ s, list: items.filter((i) => i.status === s) }));

  return (
    <main className="mx-auto max-w-5xl space-y-6 p-4 sm:p-8">
      <header>
        <h1 className="text-2xl font-bold">ClearBrief</h1>
        <p className="text-sm text-slate-600">Paste one client request. Every Confirmed item is backed by an exact quote.</p>
        <p className="mt-1 rounded border border-slate-200 bg-white p-2 text-xs text-slate-600">
          Your text is sent to an AI provider (Google Gemini API) for extraction and is not stored by this app. Avoid pasting confidential data.
        </p>
      </header>

      <section className="space-y-2">
        <label htmlFor="req" className="text-sm font-medium">Client request</label>
        <textarea
          id="req"
          value={text}
          maxLength={MAX_INPUT_CHARS}
          onChange={(e) => setText(e.target.value)}
          rows={6}
          className="w-full rounded border p-3 text-sm"
          placeholder="Paste the client's message here…"
        />
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <select value={projectType} onChange={(e) => setProjectType(e.target.value as ProjectTypeT)} className="rounded border p-2" aria-label="Project type">
            <option value="website">Website project</option>
            <option value="general">General project</option>
          </select>
          <button disabled={loading || text.trim().length < 3} onClick={() => run(false)} className="rounded bg-slate-900 px-4 py-2 text-white disabled:opacity-40">
            {loading ? "Analysing…" : "Analyse"}
          </button>
          <button
            disabled={loading}
            onClick={() => {
              setText(SAMPLE_TEXT);
              run(true, SAMPLE_TEXT);
            }}
            className="rounded border px-4 py-2"
          >
            Try sample
          </button>
          {result && <button onClick={reset} className="rounded border px-4 py-2">Clear</button>}
          <span className="ml-auto text-xs text-slate-500">{text.length}/{MAX_INPUT_CHARS}</span>
        </div>
        {error && <p role="alert" className="rounded border border-red-300 bg-red-50 p-2 text-sm text-red-900">{error}</p>}
      </section>

      {!result && !loading && !error && <p className="text-sm text-slate-500">Nothing analysed yet. Paste a request or try the sample.</p>}
      {loading && <p className="text-sm text-slate-600" aria-live="polite">Extracting and verifying quotes…</p>}

      {result && (
        <>
          {result.demo && <p className="rounded border border-blue-300 bg-blue-50 p-2 text-sm text-blue-900">Demo (canned extraction): the quotes below still pass through the real verifier.</p>}
          <section className="space-y-2">
            <h2 className="font-semibold">Original request (quoted evidence highlighted)</h2>
            <Highlighted text={analysedText} items={items} />
            {result.rejected > 0 && <p className="text-xs text-slate-500">{result.rejected} AI suggestion(s) discarded because their quote was not found in the text.</p>}
          </section>

          <section className="grid gap-4 md:grid-cols-3">
            {groups.map(({ s, list }) => (
              <div key={s} className="space-y-2">
                <h2 className={`rounded border px-2 py-1 text-sm font-semibold capitalize ${BADGE[s]}`}>{s} ({list.length})</h2>
                {list.length === 0 && <p className="text-xs text-slate-500">None.</p>}
                {list.map((i) => (
                  <article key={i.id} className="space-y-1 rounded border bg-white p-2 text-sm">
                    <p className="font-medium">{i.label}{i.priority && <span className={`ml-2 rounded border px-1 text-xs ${BADGE.missing}`}>{i.priority}</span>}</p>
                    {i.quote && <blockquote className="border-l-2 pl-2 text-slate-700">“{i.quote}”</blockquote>}
                    <p className="text-xs text-slate-500">{i.note}</p>
                    {i.status !== "missing" && (
                      <div className="flex gap-2 text-xs">
                        {i.status === "confirmed" ? (
                          <button className="underline" onClick={() => demote(i.id)}>Mark unclear</button>
                        ) : i.flags.length === 0 ? (
                          <button className="underline" onClick={() => promote(i.id)}>Mark confirmed</button>
                        ) : (
                          <span className="text-slate-400">Hedged wording: cannot confirm</span>
                        )}
                        <button className="underline" onClick={() => remove(i.id)}>Remove</button>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            ))}
          </section>

          <section className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-semibold">Draft brief (editable)</h2>
                <div className="flex items-center gap-3 text-sm">
                  {briefDirty && <button className="underline text-slate-600" onClick={syncBrief}>Sync from items</button>}
                  <button className="underline" onClick={() => copy("brief", brief)}>{copied === "brief" ? "Copied" : "Copy"}</button>
                </div>
              </div>
              <textarea value={brief} onChange={(e) => { setBrief(e.target.value); setBriefDirty(true); }} rows={14} className="w-full rounded border p-2 font-mono text-xs" />
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-semibold">Deliverables checklist (editable)</h2>
                <div className="flex items-center gap-3 text-sm">
                  {rowsDirty && <button className="underline text-slate-600" onClick={syncRows}>Sync from items</button>}
                  <button className="underline" onClick={() => copy("rows", rows.map((r) => `[${r.confirmed ? "x" : " "}] ${r.text}`).join("\n"))}>{copied === "rows" ? "Copied" : "Copy"}</button>
                </div>
              </div>
              {rows.map((r, idx) => (
                <div key={r.id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={r.confirmed} onChange={(e) => { setRows(rows.map((x, j) => (j === idx ? { ...x, confirmed: e.target.checked } : x))); setRowsDirty(true); }} aria-label="Done" />
                  <input value={r.text} onChange={(e) => { setRows(rows.map((x, j) => (j === idx ? { ...x, text: e.target.value } : x))); setRowsDirty(true); }} className="w-full rounded border p-1" />
                </div>
              ))}
              <button className="text-sm underline" onClick={() => { setRows([...rows, { id: `row-${Date.now()}`, text: "To be confirmed", confirmed: false }]); setRowsDirty(true); }}>Add row</button>
            </div>
          </section>

          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">Questions for the client</h2>
              <button className="text-sm underline" onClick={() => copy("q", questions.map((q, i) => `${i + 1}. ${q.text}`).join("\n"))}>{copied === "q" ? "Copied" : "Copy all"}</button>
            </div>
            {questions.length === 0 && <p className="text-sm text-slate-500">No open questions.</p>}
            <ol className="list-decimal space-y-1 pl-5 text-sm">
              {questions.map((q) => (
                <li key={q.id}><span className={`mr-2 rounded border px-1 text-xs ${BADGE.missing}`}>{q.priority}</span>{q.text}</li>
              ))}
            </ol>
          </section>
        </>
      )}
    </main>
  );
}
