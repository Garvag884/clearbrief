"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { buildBrief, buildChecklist, buildQuestions, formatQuestionsMessage, type ChecklistRow } from "@/lib/outputs";
import { DEMO_SAMPLES, demoSampleFor, pickSample } from "@/lib/demo";
import { computeGaps } from "@/lib/analyze";
import { detectContradictions, isConflicted, spanKey, type Contradiction } from "@/lib/contradictions";
import { applyReply, isRepeat, resolveContradiction, type ReplyDiff } from "@/lib/merge";
import { buildPrintHtml } from "@/lib/pdf";
import { readiness } from "@/lib/readiness";
import { Conflicts, EmptyPreview, NearMisses, ReadinessBadge, ReplyPanel } from "./ReviewExtras";
import { AnalysisResponse, MAX_INPUT_CHARS, SAVED_REVIEW_VERSION, SavedReview, type Analysis, type NearMiss, type Priority, type ProjectTypeT, type ReviewItem } from "@/lib/schema";

const STATUS_STYLE = {
  confirmed: {
    pill: "bg-[#C9F269] text-[#0A0A0A]",
    dot: "bg-[#C9F269]",
    ring: "border-[#C9F269]/30",
    mark: "bg-[#C9F269] text-[#0A0A0A] px-1 py-0.5 rounded font-medium",
    label: "Confirmed",
  },
  unclear: {
    pill: "bg-[#E89D4A] text-[#0A0A0A]",
    dot: "bg-[#E89D4A]",
    ring: "border-[#E89D4A]/30",
    mark: "bg-[#E89D4A] text-[#0A0A0A] px-1 py-0.5 rounded font-medium",
    label: "Unclear",
  },
  missing: {
    pill: "bg-[#F5F5F5] text-[#0A0A0A]",
    dot: "bg-[#F5F5F5]",
    ring: "border-white/15",
    mark: "",
    label: "Missing",
  },
} as const;

// Refresh recovery: this tab only (sessionStorage). Cleared by Clear and when the tab closes. Never sent anywhere.
const SAVE_KEY = "clearbrief-review";

async function requestAnalysis(body: { text: string; projectType: ProjectTypeT; demo: boolean; mode?: "reply" }, signal: AbortSignal): Promise<Analysis> {
  const ctrl = new AbortController();
  let timedOut = false;
  const onAbort = () => ctrl.abort();
  if (signal.aborted) ctrl.abort();
  else signal.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(() => { timedOut = true; ctrl.abort(); }, 35_000);
  let res: Response;
  try {
    res = await fetch("/api/analyze", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: ctrl.signal });
  } catch {
    if (timedOut) throw new Error("This is taking too long. Your text is still here, so try again.");
    if (signal.aborted) throw new Error("Cancelled. Your text is still here.");
    throw new Error("Network error. Check your connection and try again.");
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", onAbort);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error?.message ?? "The server could not finish the request. Try again.");
  if (!AnalysisResponse.safeParse(data).success) throw new Error("The server returned an unexpected response. Try again.");
  return data as Analysis;
}

const PRIORITY_STYLE: Record<Priority, string> = {
  Blocking: "bg-[#FF6B6B]/20 text-[#FF8C8C] border border-[#FF6B6B]/40",
  Important: "bg-[#E89D4A]/20 text-[#F4B870] border border-[#E89D4A]/40",
  Conditional: "bg-white/10 text-neutral-300 border border-white/15",
};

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
      <mark key={s.id} className={STATUS_STYLE[s.status].mark}>
        {text.slice(s.start!, s.end!)}
      </mark>,
    );
    pos = s.end!;
  });
  out.push(text.slice(pos));
  return (
    <p tabIndex={0} className="max-h-96 overflow-y-auto whitespace-pre-wrap break-words rounded-2xl border border-white/10 bg-[#121212] p-4 text-sm leading-relaxed text-neutral-200">
      {out}
    </p>
  );
}

function CoverageDots({ confirmed, unclear, missing }: { confirmed: number; unclear: number; missing: number }) {
  const total = Math.max(confirmed + unclear + missing, 1);
  const cells = 24;
  const cCount = Math.round((confirmed / total) * cells);
  const uCount = Math.round((unclear / total) * cells);
  const dots = Array.from({ length: cells }, (_, idx) => {
    if (idx < cCount) return "bg-[#C9F269]";
    if (idx < cCount + uCount) return "bg-[#E89D4A]";
    return "bg-white/25";
  });
  return (
    <div className="grid grid-cols-12 gap-1.5 pt-2" aria-hidden="true">
      {dots.map((cls, i) => (
        <span key={i} className={`h-2 w-2 rounded-full ${cls}`} />
      ))}
    </div>
  );
}

export default function ReviewApp() {
  const [text, setText] = useState("");
  const [projectType, setProjectType] = useState<ProjectTypeT>("website");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<string[]>([]); // [original, ...replies]
  const [analysedType, setAnalysedType] = useState<ProjectTypeT>("website");
  const [nearMisses, setNearMisses] = useState<NearMiss[]>([]);
  const [dropped, setDropped] = useState(0);
  const [resolved, setResolved] = useState<string[]>([]);
  const [replyText, setReplyText] = useState("");
  const [replyError, setReplyError] = useState<string | null>(null);
  const [replyLoading, setReplyLoading] = useState(false);
  const [diff, setDiff] = useState<ReplyDiff | null>(null);
  const [restored, setRestored] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const abort = useRef<AbortController | null>(null);
  const inFlight = useRef(false); // blocks double clicks before React re-renders
  const session = useRef(0); // lets Clear discard a response that arrives late
  const [result, setResult] = useState<Analysis | null>(null);
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [brief, setBrief] = useState("");
  const [briefDirty, setBriefDirty] = useState(false);
  const [rows, setRows] = useState<ChecklistRow[]>([]);
  const [rowsDirty, setRowsDirty] = useState(false);
  const [copied, setCopied] = useState("");
  const [undo, setUndo] = useState<null | { items: ReviewItem[]; messages: string[]; nearMisses: NearMiss[]; dropped: number; brief: string; briefDirty: boolean; rows: ChecklistRow[]; rowsDirty: boolean; resolved: string[] }>(null);

  const analysedText = messages[0] ?? "";
  const conflictsFor = (list: ReviewItem[], msgs: string[], done: string[]) => detectContradictions(msgs, list, done);
  const conflicts = useMemo(() => conflictsFor(items, messages, resolved), [items, messages, resolved]);
  const questions = useMemo(() => buildQuestions(items, analysedType, conflicts), [items, analysedType, conflicts]);

  useEffect(() => {
    try {
      const raw = JSON.parse(sessionStorage.getItem(SAVE_KEY) ?? "null");
      const parsed = SavedReview.safeParse(raw);
      if (parsed.success) {
        const d = parsed.data;
        setText(d.text); setProjectType(d.analysedType); setAnalysedType(d.analysedType); setResult(d.result);
        setItems(d.items); setMessages(d.messages); setNearMisses(d.nearMisses); setDropped(d.dropped); setResolved(d.resolved);
        setBrief(d.brief); setBriefDirty(d.briefDirty); setRows(d.rows); setRowsDirty(d.rowsDirty);
        setRestored(true);
      } else if (raw !== null) {
        sessionStorage.removeItem(SAVE_KEY);
      }
    } catch {
      try { sessionStorage.removeItem(SAVE_KEY); } catch {}
    }
    setHydrated(true);
  }, []);
  useEffect(() => {
    if (!hydrated) return;
    try {
      if (result) sessionStorage.setItem(SAVE_KEY, JSON.stringify({ version: SAVED_REVIEW_VERSION, text, analysedType, result, items, messages, nearMisses, dropped, resolved, brief, briefDirty, rows, rowsDirty }));
      else sessionStorage.removeItem(SAVE_KEY);
    } catch {}
  }, [hydrated, text, analysedType, result, items, messages, nearMisses, dropped, resolved, brief, briefDirty, rows, rowsDirty]);
  useEffect(() => {
    if (!loading && !replyLoading) return;
    setElapsed(0);
    const t = setInterval(() => setElapsed((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [loading, replyLoading]);

  /** Rebuild the drafts from the items, leaving hand-edited ones alone. */
  function redraft(next: ReviewItem[], msgs: string[], done: string[], pt = analysedType, keepEdits = true) {
    setItems(next);
    if (!keepEdits || !briefDirty) {
      setBrief(buildBrief(next, pt, conflictsFor(next, msgs, done)));
      setBriefDirty(false);
    }
    if (!keepEdits || !rowsDirty) {
      setRows(buildChecklist(next, pt, conflictsFor(next, msgs, done)));
      setRowsDirty(false);
    }
  }

  function clearReview() {
    setResult(null);
    setItems([]);
    setMessages([]);
    setNearMisses([]);
    setDropped(0);
    setResolved([]);
    setDiff(null);
    setReplyText("");
    setReplyError(null);
    setUndo(null);
    setRestored(false);
  }

  async function run(demo: boolean, value = text) {
    if (inFlight.current) return;
    inFlight.current = true;
    const mine = session.current;
    const pt = demo ? (demoSampleFor(value)?.projectType ?? "website") : projectType;
    if (demo) setProjectType(pt);
    setLoading(true);
    setError(null);
    abort.current = new AbortController();
    try {
      const a = await requestAnalysis({ text: value, projectType: pt, demo }, abort.current.signal);
      if (mine !== session.current) return;
      const msgs = [value.trim()];
      clearReview();
      setResult(a);
      setAnalysedType(pt);
      setMessages(msgs);
      setNearMisses(a.nearMisses);
      setDropped(a.rejected);
      redraft(a.items, msgs, [], pt, false);
    } catch (e) {
      if (mine === session.current) setError(e instanceof Error ? e.message : "Network error. Try again.");
    } finally {
      if (mine === session.current) {
        inFlight.current = false;
        setLoading(false);
      }
    }
  }

  async function sendReply(value = replyText, demo = false) {
    if (inFlight.current) return;
    if (isRepeat(messages, value)) {
      setReplyError("This message has already been applied.");
      return;
    }
    inFlight.current = true;
    const mine = session.current;
    setReplyLoading(true);
    setReplyError(null);
    abort.current = new AbortController();
    try {
      const a = await requestAnalysis({ text: value, projectType: analysedType, demo, mode: "reply" }, abort.current.signal);
      if (mine !== session.current) return;
      const merged = applyReply(items, messages, value, a, analysedType, resolved);
      setUndo({ items, messages, nearMisses, dropped, brief, briefDirty, rows, rowsDirty, resolved });
      setMessages(merged.messages);
      setNearMisses((n) => [...n, ...merged.diff.nearMisses]);
      setDropped((d) => d + a.rejected);
      setDiff(merged.diff);
      setReplyText("");
      redraft(merged.items, merged.messages, resolved);
    } catch (e) {
      if (mine === session.current) setReplyError(e instanceof Error ? e.message : "Network error. Try again.");
    } finally {
      if (mine === session.current) {
        inFlight.current = false;
        setReplyLoading(false);
      }
    }
  }

  function undoReply() {
    if (!undo) return;
    setItems(undo.items); setMessages(undo.messages); setNearMisses(undo.nearMisses); setDropped(undo.dropped);
    setBrief(undo.brief); setBriefDirty(undo.briefDirty); setRows(undo.rows); setRowsDirty(undo.rowsDirty); setResolved(undo.resolved);
    setDiff(null);
    setUndo(null);
  }

  // Review edits: only Confirmed <-> Unclear. Missing can never become Confirmed (no quote exists).
  function update(next: ReviewItem[]) {
    redraft(computeGaps(next, analysedType), messages, resolved);
  }
  const syncBrief = () => {
    setBrief(buildBrief(items, analysedType, conflicts));
    setBriefDirty(false);
  };
  const syncRows = () => {
    setRows(buildChecklist(items, analysedType, conflicts));
    setRowsDirty(false);
  };
  const demote = (id: string) =>
    update(items.map((i) => (i.id === id ? { ...i, status: "unclear", note: "Moved to Unclear by reviewer." } : i)));
  const promote = (id: string) =>
    update(
      items.map((i) =>
        i.id === id && i.quote && i.flags.length === 0
          ? { ...i, status: "confirmed", note: "Confirmed by reviewer; quote verified." }
          : i,
      ),
    );
  const remove = (id: string) => update(items.filter((i) => i.id !== id));
  function resolve(c: Contradiction, keep: "a" | "b") {
    const done = [...resolved, spanKey(c.kind, keep === "a" ? c.b : c.a)];
    setResolved(done);
    redraft(resolveContradiction(items, c, keep, analysedType), messages, done);
  }

  function downloadPdf() {
    const w = window.open("", "_blank");
    if (!w) {
      setError("The print view was blocked. Allow pop-ups for this site and try again.");
      return;
    }
    w.opener = null;
    const status = ready.outstanding.length ? `${ready.label}. Important details outstanding: ${ready.outstanding.join(", ")}` : ready.label;
    w.document.write(buildPrintHtml({ items, rows, questions, conflicts, status, date: new Date().toLocaleDateString(), editedBrief: briefDirty ? brief : undefined }));
    w.document.close();
    w.focus();
  }

  async function copy(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      setTimeout(() => setCopied(""), 1500);
    } catch {
      setError("Copy failed. Select the text and copy manually.");
    }
  }
  function downloadBrief() {
    const url = URL.createObjectURL(new Blob([brief], { type: "text/markdown;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "clearbrief-draft.md";
    a.click();
    URL.revokeObjectURL(url);
  }
  function reset() {
    if (result && !window.confirm("Clear this review? Your edits and replies will be lost.")) return;
    abort.current?.abort();
    session.current++;
    inFlight.current = false;
    setLoading(false);
    setReplyLoading(false);
    clearReview();
    setText("");
    setBriefDirty(false);
    setRowsDirty(false);
    setError(null);
  }

  const confirmedList = items.filter((i) => i.status === "confirmed");
  const unclearList = items.filter((i) => i.status === "unclear");
  const missingList = items.filter((i) => i.status === "missing");
  const ready = readiness(items, conflicts.length, analysedType);
  const blockingCount = ready.blocking;
  const totalItems = items.length;
  const confirmedPct = totalItems ? Math.round((confirmedList.length / totalItems) * 100) : 0;
  const unclearPct = totalItems ? Math.round((unclearList.length / totalItems) * 100) : 0;

  const groups = (
    [
      { s: "confirmed", list: confirmedList },
      { s: "unclear", list: unclearList },
      { s: "missing", list: missingList },
    ] as const
  );

  const home = !result; // start screen: one centred composer
  const chips = [["Bakery website", 0], ["Gym website", 1], ["Cafe bookings", 2], ["Logo design", 5]] as const;

  return (
    <div className={`min-h-screen bg-[#0A0A0A] text-[#F5F5F5]${home ? " pixel" : ""}`}>
      <div className="mx-auto max-w-[1380px] px-4 py-5 sm:px-6 lg:px-8">
        {/* Top pill navbar */}
        <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <a
              href="#input"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#F5F5F5] text-base font-black tracking-tight text-[#0A0A0A]"
              aria-label="ClearBrief home"
            >
              CB
            </a>
            <nav className={home ? "hidden" : "flex flex-wrap items-center gap-2"} aria-label="Workspace sections">
              <a
                href="#input"
                className="flex items-center gap-2 rounded-full border border-white/10 bg-[#181818] px-4 py-2 text-xs font-medium text-neutral-100 transition hover:border-white/25 hover:bg-[#222222]"
              >
                <span className="h-2 w-2 rounded-full bg-[#C9F269]" />
                Review
              </a>
              <a
                href="#triage"
                className="flex items-center gap-2 rounded-full border border-white/10 bg-[#181818] px-4 py-2 text-xs font-medium text-neutral-300 transition hover:border-white/25 hover:bg-[#222222] hover:text-white"
              >
                Evidence
              </a>
              <a
                href="#workspace"
                className="flex items-center gap-2 rounded-full border border-white/10 bg-[#181818] px-4 py-2 text-xs font-medium text-neutral-300 transition hover:border-white/25 hover:bg-[#222222] hover:text-white"
              >
                Brief &amp; Checklist
              </a>
              <a
                href="#questions"
                className="flex items-center gap-2 rounded-full border border-white/10 bg-[#181818] px-4 py-2 text-xs font-medium text-neutral-300 transition hover:border-white/25 hover:bg-[#222222] hover:text-white"
              >
                Questions
              </a>
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-xs font-semibold text-neutral-100">No database · No login</p>
              <p className="text-[11px] text-neutral-400">Sent to Google Gemini API</p>
            </div>
            <span
              className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-[#181818] text-xs font-bold text-[#C9F269]"
              title="Team FAQ · ClearBrief"
            >
              FAQ
            </span>
          </div>
        </header>

        <div className="flex gap-5">
          {/* Slim left icon rail (desktop) */}
          <aside className={`hidden w-12 shrink-0 flex-col items-center justify-between py-2 ${home ? "" : "md:flex"}`} aria-label="Quick navigation">
            <div className="flex flex-col gap-3">
              <a
                href="#input"
                title="Request input"
                className="flex h-11 w-11 items-center justify-center rounded-full border border-white/10 bg-[#181818] text-neutral-300 transition hover:border-[#C9F269]/50 hover:text-[#C9F269]"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                </svg>
              </a>
              <a
                href="#triage"
                title="Confirmed, Unclear & Missing"
                className="flex h-11 w-11 items-center justify-center rounded-full border border-white/10 bg-[#181818] text-neutral-300 transition hover:border-[#C9F269]/50 hover:text-[#C9F269]"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h10" />
                </svg>
              </a>
              <a
                href="#workspace"
                title="Draft brief & checklist"
                className="flex h-11 w-11 items-center justify-center rounded-full border border-white/10 bg-[#181818] text-neutral-300 transition hover:border-[#C9F269]/50 hover:text-[#C9F269]"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
                </svg>
              </a>
              <a
                href="#questions"
                title="Questions for client"
                className="flex h-11 w-11 items-center justify-center rounded-full border border-white/10 bg-[#181818] text-neutral-300 transition hover:border-[#C9F269]/50 hover:text-[#C9F269]"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
                </svg>
              </a>
            </div>
            <button
              type="button"
              onClick={reset}
              title="New blank review"
              className="mt-8 flex h-11 w-11 items-center justify-center rounded-full border border-white/10 bg-[#181818] text-xl font-light text-neutral-200 transition hover:border-[#C9F269]/50 hover:text-[#C9F269]"
            >
              +
            </button>
          </aside>

          {/* Main bento workspace */}
          <main className="min-w-0 flex-1 space-y-6">
            {/* Hero header + pill filter bar */}
            <section id="input" className={home ? "mx-auto flex min-h-[55vh] w-full max-w-3xl flex-col justify-center space-y-6" : "scroll-mt-6 space-y-5"}>
              <div className={home ? "flex flex-col items-center gap-4 text-center" : "flex flex-wrap items-end justify-between gap-4"}>
                <div>
                  <h1 className={home ? "bg-gradient-to-r from-[#C9F269] via-[#F5F5F5] to-[#E89D4A] bg-clip-text pb-1 text-3xl font-medium text-transparent sm:text-5xl" : "font-display text-4xl font-extrabold uppercase tracking-wide text-white sm:text-5xl"}>
                    {home ? "What did your client ask for?" : <button type="button" onClick={reset} title="Back to start page" className="uppercase transition hover:text-[#C9F269]">ClearBrief</button>}
                  </h1>
                  <p className="mt-1 text-sm text-neutral-400">
                    Paste the message here. We’ll separate what your client said from what still needs a conversation. Every <span className="text-[#C9F269]">Confirmed</span> item is backed by an exact quote.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label className="sr-only" htmlFor="project-type">Project type</label>
                  <select
                    id="project-type"
                    value={result ? analysedType : projectType}
                    disabled={loading || replyLoading || !!result}
                    title={result ? "Click Clear to change project type and start a new review" : undefined}
                    onChange={(e) => setProjectType(e.target.value as ProjectTypeT)}
                    className="rounded-full border border-white/15 bg-[#181818] px-4 py-2 text-xs font-medium text-neutral-100 outline-none transition hover:border-white/30 focus:border-[#C9F269] disabled:cursor-not-allowed disabled:opacity-55"
                  >
                    <option value="website">Type: Website project</option>
                    <option value="general">Type: General project</option>
                    <option value="logo_branding">Type: Logo &amp; Branding</option>
                  </select>
                  <span className="rounded-full border border-white/10 bg-[#181818] px-4 py-2 text-xs text-neutral-400">
                    <span className={text.length > MAX_INPUT_CHARS ? "text-[#FF9E9E]" : ""}>{text.length}/{MAX_INPUT_CHARS}</span>
                  </span>
                </div>
              </div>

              {/* Input card */}
              <div className={home ? "rounded-[32px] border border-white/10 bg-[#1b1b1b] p-4 shadow-2xl shadow-black/50 transition focus-within:border-white/30 sm:p-5" : "rounded-[24px] border border-white/10 bg-[#181818] p-5 sm:p-6"}>
                <div className={home ? "sr-only" : "mb-3 flex flex-wrap items-center justify-between gap-2"}>
                  <label htmlFor="req" className="font-display text-lg font-bold uppercase tracking-wide text-neutral-200">
                    Client Request
                  </label>
                  <span className="text-[11px] text-neutral-400">
                    Sent to Google Gemini; saved only in this tab. Avoid pasting confidential data.
                  </span>
                </div>
                <textarea
                  id="req"
                  value={text}
                  disabled={loading || replyLoading}
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && text.trim().length >= 3 && text.length <= MAX_INPUT_CHARS) { e.preventDefault(); run(false); }
                  }}
                  rows={home ? 3 : 5}
                  className={`w-full resize-y leading-relaxed text-neutral-100 placeholder:text-neutral-500 outline-none disabled:cursor-not-allowed disabled:opacity-60 ${home ? "bg-transparent px-2 py-1 text-base" : "rounded-2xl border border-white/10 bg-[#111111] p-4 text-sm transition focus:border-[#C9F269]/70"}`}
                  placeholder="Paste the message your client sent — an email, WhatsApp message, or DM…"
                />
                {(text.length > MAX_INPUT_CHARS || (text.length > 0 && text.trim().length < 3)) && (
                  <p className="mt-2 text-xs text-[#FF9E9E]">
                    {text.length > MAX_INPUT_CHARS ? `Too long. Keep it under ${MAX_INPUT_CHARS} characters.` : "Type or paste the client's message to analyse it."}
                  </p>
                )}
                {restored && (
                  <p role="status" className="mt-2 text-xs text-[#F4B870]">
                    Review restored after a reload. It is kept in this tab only; Clear removes it.
                  </p>
                )}
                <div className="mt-4 flex flex-wrap items-center gap-2.5">
                  <button
                    disabled={loading || replyLoading || text.trim().length < 3 || text.length > MAX_INPUT_CHARS}
                    onClick={() => run(false)}
                    className="rounded-full bg-[#C9F269] px-6 py-2.5 text-sm font-semibold text-[#0A0A0A] transition hover:bg-[#d8fa88] disabled:opacity-40"
                  >
                    {loading ? "Taking a look…" : "Review message"}
                  </button>
                  {!home && (
                  <button
                    disabled={loading || replyLoading}
                    onClick={() => {
                      const s = pickSample(); setText(s);
                      run(true, s);
                    }}
                    className="rounded-full border border-white/15 bg-[#222222] px-5 py-2.5 text-sm font-medium text-neutral-100 transition hover:border-white/30 hover:bg-[#2a2a2a] disabled:opacity-40"
                  >
                    Try sample
                  </button>
                  )}
                  {result && (
                    <button
                      onClick={reset}
                      className="rounded-full border border-white/10 bg-transparent px-4 py-2.5 text-sm text-neutral-400 transition hover:border-white/25 hover:text-white"
                    >
                      Clear
                    </button>
                  )}
                </div>
                {error && (
                  <div role="alert" className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#FF6B6B]/40 bg-[#FF6B6B]/10 px-4 py-2.5 text-sm text-[#FF9E9E]">
                    <span>{error}</span>
                    <button
                      disabled={loading}
                      onClick={() => {
                        const s = pickSample(); setText(s);
                        run(true, s);
                      }}
                      className="rounded-full bg-[#F5F5F5] px-3.5 py-1 text-xs font-semibold text-[#0A0A0A] transition hover:bg-white disabled:opacity-40"
                    >
                      Try sample instead
                    </button>
                  </div>
                )}
              </div>
              {home && (
                <>
                  <div className="flex flex-wrap justify-center gap-2" aria-label="Try an example">
                    {chips.map(([label, n]) => (
                      <button
                        key={label}
                        type="button"
                        disabled={loading}
                        onClick={() => {
                          const v = DEMO_SAMPLES[n].text;
                          setText(v);
                          run(true, v);
                        }}
                        className="rounded-full border border-white/10 bg-[#181818] px-4 py-2 text-sm text-neutral-300 transition hover:border-white/30 hover:text-white disabled:opacity-40"
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <p className="text-center text-[11px] text-neutral-500">Text is sent to Google Gemini. This app saves it only in this tab.</p>
                </>
              )}
            </section>

            {/* Empty & loading states */}
            {home && !loading && !error && (
              <details className="mx-auto w-full max-w-5xl">
                <summary className="cursor-pointer text-center text-sm text-neutral-400 hover:text-white">See how it works</summary>
                <div className="mt-4">
                  <EmptyPreview />
                </div>
              </details>
            )}
            {loading && (
              <div className="rounded-[24px] border border-white/10 bg-[#181818] px-6 py-5 text-sm text-[#C9F269]" aria-live="polite">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>{elapsed < 4 ? "Extracting requirements…" : elapsed < 12 ? "Checking every quote against the text…" : "The AI service is slow. Still trying…"} ({elapsed}s)</span>
                  <button type="button" onClick={() => abort.current?.abort()} className="rounded-full border border-white/20 px-3 py-1 text-xs text-neutral-200">Cancel</button>
                </div>
                <progress aria-label="Analysis in progress" className="mt-3 h-1 w-full" />
              </div>
            )}

            {result && (
              <>
                {result.demo && (
                  <div className="rounded-full border border-[#E89D4A]/40 bg-[#E89D4A]/10 px-5 py-2.5 text-xs font-medium text-[#F4B870]">
                    Demo mode (canned extraction): quotes below still pass through the real deterministic verifier.
                  </div>
                )}

                {/* Locked while a reply is merging, so edits cannot be overwritten */}
                <fieldset disabled={replyLoading} className="min-w-0 space-y-6">
                <ReadinessBadge state={ready} />
                <Conflicts list={conflicts} onResolve={resolve} />

                {/* Top Bento KPI Row */}
                <section className="grid gap-4 md:grid-cols-3">
                  <div className="flex flex-col justify-between rounded-[24px] border border-white/10 bg-[#181818] p-5">
                    <div className="flex items-center justify-between">
                      <h2 className="font-display text-lg font-bold uppercase tracking-wide text-neutral-200">Evidence</h2>
                      <span className="text-xs text-neutral-500">Quote-backed</span>
                    </div>
                    <div className="mt-4 flex items-end gap-6">
                      <div>
                        <span className="mb-1 inline-block h-0 w-0 border-x-[5px] border-b-[8px] border-x-transparent border-b-[#C9F269]" />
                        <p className="font-display text-4xl font-extrabold leading-none text-white">{confirmedPct}%</p>
                        <p className="mt-1 text-xs text-neutral-400">Confirmed ({confirmedList.length})</p>
                      </div>
                      <div>
                        <span className="mb-1 inline-block h-0 w-0 border-x-[5px] border-t-[8px] border-x-transparent border-t-[#E89D4A]" />
                        <p className="font-display text-4xl font-extrabold leading-none text-white">{unclearPct}%</p>
                        <p className="mt-1 text-xs text-neutral-400">Unclear ({unclearList.length})</p>
                      </div>
                    </div>
                    <CoverageDots confirmed={confirmedList.length} unclear={unclearList.length} missing={missingList.length} />
                  </div>

                  <div className="flex flex-col justify-between rounded-[24px] border border-white/10 bg-[#181818] p-5">
                    <div className="flex items-center justify-between">
                      <h2 className="font-display text-lg font-bold uppercase tracking-wide text-neutral-200">Open Gaps</h2>
                      <span className="text-xs text-neutral-500">Checklist</span>
                    </div>
                    <div className="mt-4 flex items-end gap-6">
                      <div>
                        <span className="mb-1 inline-block h-2.5 w-2.5 rounded-full bg-[#F5F5F5]" />
                        <p className="font-display text-4xl font-extrabold leading-none text-white">{missingList.length}</p>
                        <p className="mt-1 text-xs text-neutral-400">Missing items</p>
                      </div>
                      <div>
                        <span className="mb-1 inline-block h-2.5 w-2.5 rounded-full bg-[#FF6B6B]" />
                        <p className="font-display text-4xl font-extrabold leading-none text-white">{blockingCount}</p>
                        <p className="mt-1 text-xs text-neutral-400">Blocking gaps</p>
                      </div>
                    </div>
                    <p className="mt-4 text-xs text-neutral-400">
                      {dropped > 0
                        ? `${dropped} AI suggestion(s) rejected: ${nearMisses.length} near miss(es), ${dropped - nearMisses.length} not found in the text.`
                        : "All AI suggestions matched verbatim quotes."}
                    </p>
                  </div>

                  <div className="flex flex-col justify-between rounded-[24px] border border-white/10 bg-[#181818] p-5">
                    <div className="flex items-center justify-between">
                      <h2 className="font-display text-lg font-bold uppercase tracking-wide text-neutral-200">Breakdown</h2>
                      <span className="text-xs text-neutral-500">Total: {totalItems}</span>
                    </div>
                    <div className="mt-4 flex h-16 items-end gap-3">
                      {[
                        { label: "Confirmed", count: confirmedList.length, cls: "bg-[#C9F269] text-[#0A0A0A]" },
                        { label: "Unclear", count: unclearList.length, cls: "bg-[#E89D4A] text-[#0A0A0A]" },
                        { label: "Missing", count: missingList.length, cls: "bg-[#F5F5F5] text-[#0A0A0A]" },
                      ].map((bar) => {
                        const max = Math.max(confirmedList.length, unclearList.length, missingList.length, 1);
                        const hPct = Math.max(28, Math.round((bar.count / max) * 100));
                        return (
                          <div key={bar.label} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                            <div
                              className={`flex w-full items-center justify-center rounded-full text-xs font-bold ${bar.cls}`}
                              style={{ height: `${hPct}%` }}
                            >
                              {bar.count}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    <div className="mt-3 flex items-center justify-between text-[11px] text-neutral-400">
                      <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[#C9F269]" />Confirmed</span>
                      <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[#E89D4A]" />Unclear</span>
                      <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[#F5F5F5]" />Missing</span>
                    </div>
                  </div>
                </section>

                {/* Highlighted Original Request */}
                <section id="triage" className="scroll-mt-6 rounded-[24px] border border-white/10 bg-[#181818] p-5 sm:p-6">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-display text-xl font-bold uppercase tracking-wide text-white">
                      Original Request (Evidence Highlighted)
                    </h2>
                    <div className="flex items-center gap-3 text-xs text-neutral-400">
                      <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#C9F269]" />Confirmed</span>
                      <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#E89D4A]" />Unclear</span>
                    </div>
                  </div>
                  <Highlighted text={analysedText} items={items.filter((i) => !i.source)} />
                  {messages.slice(1).map((m, idx) => (
                    <div key={idx} className="mt-3">
                      <p className="mb-1 text-xs text-neutral-400">Reply {idx + 1}</p>
                      <Highlighted text={m} items={items.filter((i) => i.source === idx + 1)} />
                    </div>
                  ))}
                  <NearMisses list={nearMisses} />
                </section>

                {undo && !replyLoading && (
                  <button type="button" onClick={undoReply} className="rounded-full border border-white/20 px-4 py-2 text-xs text-neutral-200 hover:border-[#C9F269]/60">
                    Undo last reply
                  </button>
                )}
                <ReplyPanel
                  value={replyText}
                  onChange={setReplyText}
                  onSubmit={() => sendReply()}
                  onSample={
                    result.demo && demoSampleFor(analysedText)
                      ? () => sendReply(demoSampleFor(analysedText)!.reply.text, true)
                      : undefined
                  }
                  loading={replyLoading}
                  error={replyError}
                  diff={diff}
                  count={messages.length - 1}
                />

                {/* 3-Column Triage */}
                <section className="grid gap-4 md:grid-cols-3">
                  {groups.map(({ s, list }) => (
                    <div key={s} className={`flex flex-col rounded-[24px] border bg-[#181818] p-5 ${STATUS_STYLE[s].ring}`}>
                      <div className="mb-4 flex items-center justify-between">
                        <span className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1 font-display text-base font-bold uppercase tracking-wide ${STATUS_STYLE[s].pill}`}>
                          {STATUS_STYLE[s].label} ({list.length})
                        </span>
                      </div>
                      <div className="space-y-3">
                        {list.length === 0 && (
                          <p className="rounded-2xl border border-dashed border-white/10 p-3 text-xs text-neutral-500">None.</p>
                        )}
                        {list.map((i) => (
                          <article key={i.id} className="space-y-2 rounded-2xl border border-white/10 bg-[#121212] p-3.5 text-sm">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="font-semibold text-white">{i.label}</p>
                              {i.priority && (
                                <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${PRIORITY_STYLE[i.priority]}`}>
                                  {i.priority}
                                </span>
                              )}
                            </div>
                            {i.quote && (
                              <blockquote className="rounded-xl border-l-2 border-white/25 bg-white/[0.03] break-words px-3 py-2 text-xs leading-relaxed text-neutral-200">
                                “{i.quote}”
                              </blockquote>
                            )}
                            <p className="text-[11px] leading-snug text-neutral-400">{i.source ? `From reply ${i.source}. ` : ""}{i.note}</p>
                            {i.status !== "missing" && (
                              <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px]">
                                {i.status === "confirmed" ? (
                                  <button
                                    className="rounded-full border border-[#E89D4A]/40 px-2.5 py-0.5 text-[#F4B870] transition hover:bg-[#E89D4A]/15"
                                    onClick={() => demote(i.id)}
                                  >
                                    Mark unclear
                                  </button>
                                ) : isConflicted(i, conflicts) ? (
                                  <span className="text-[#FF9E9E]">Resolve the contradiction first</span>
                                ) : i.flags.length === 0 ? (
                                  <button
                                    className="rounded-full border border-[#C9F269]/40 px-2.5 py-0.5 text-[#C9F269] transition hover:bg-[#C9F269]/15"
                                    onClick={() => promote(i.id)}
                                  >
                                    Mark confirmed
                                  </button>
                                ) : (
                                  <span className="text-neutral-500">Hedged wording: cannot confirm</span>
                                )}
                                <button
                                  className="text-neutral-500 underline-offset-2 transition hover:text-neutral-200 hover:underline"
                                  onClick={() => remove(i.id)}
                                >
                                  Remove
                                </button>
                              </div>
                            )}
                          </article>
                        ))}
                      </div>
                    </div>
                  ))}
                </section>

                {/* Editable Brief & Checklist */}
                <section id="workspace" className="scroll-mt-6 grid gap-4 md:grid-cols-2">
                  <div className="flex flex-col rounded-[24px] border border-white/10 bg-[#181818] p-5">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <h2 className="font-display text-xl font-bold uppercase tracking-wide text-white">
                        Draft Brief
                      </h2>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {briefDirty && (
                          <button
                            className="rounded-full border border-white/15 px-3 py-1 text-neutral-300 transition hover:border-white/30 hover:text-white"
                            onClick={syncBrief}
                          >
                            Sync from items
                          </button>
                        )}
                        <button
                          className="rounded-full border border-white/15 px-3 py-1 text-neutral-300 transition hover:border-white/30 hover:text-white"
                          onClick={downloadBrief}
                        >
                          Download .md
                        </button>
                        <button
                          className="rounded-full border border-white/15 px-3 py-1 text-neutral-300 transition hover:border-white/30 hover:text-white"
                          onClick={downloadPdf}
                        >
                          Preview / PDF
                        </button>
                        <button
                          className="rounded-full bg-[#C9F269] px-3.5 py-1 font-semibold text-[#0A0A0A] transition hover:bg-[#d8fa88]"
                          onClick={() => copy("brief", brief)}
                        >
                          {copied === "brief" ? "Copied" : "Copy as Markdown"}
                        </button>
                      </div>
                    </div>
                    {briefDirty && brief !== buildBrief(items, analysedType, conflicts) && (
                      <p role="status" className="mb-2 text-xs text-[#F4B870]">You edited this brief. Later item changes are not in it until you use “Sync from items” (replaces your edits).</p>
                    )}
                    <textarea
                      aria-label="Draft brief"
                      value={brief}
                      onChange={(e) => {
                        setBrief(e.target.value);
                        setBriefDirty(true);
                      }}
                      rows={14}
                      className="w-full flex-1 rounded-2xl border border-white/10 bg-[#111111] p-4 font-mono text-xs leading-relaxed text-neutral-200 outline-none focus:border-[#C9F269]/60"
                    />
                  </div>

                  <div className="flex flex-col rounded-[24px] border border-white/10 bg-[#181818] p-5">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <h2 className="font-display text-xl font-bold uppercase tracking-wide text-white">
                        Deliverables Checklist
                      </h2>
                      <div className="flex items-center gap-2 text-xs">
                        {rowsDirty && (
                          <button
                            className="rounded-full border border-white/15 px-3 py-1 text-neutral-300 transition hover:border-white/30 hover:text-white"
                            onClick={syncRows}
                          >
                            Sync from items
                          </button>
                        )}
                        <button
                          className="rounded-full bg-[#C9F269] px-3.5 py-1 font-semibold text-[#0A0A0A] transition hover:bg-[#d8fa88]"
                          onClick={() =>
                            copy(
                              "rows",
                              rows.map((r) => `[${r.confirmed ? "x" : " "}] ${r.text}`).join("\n"),
                            )
                          }
                        >
                          {copied === "rows" ? "Copied" : "Copy"}
                        </button>
                      </div>
                    </div>
                    <div className="flex-1 space-y-2">
                      {rows.map((r, idx) => (
                        <div
                          key={r.id}
                          className="flex items-center gap-2.5 rounded-2xl border border-white/10 bg-[#111111] px-3.5 py-2"
                        >
                          <input
                            type="checkbox"
                            checked={r.confirmed}
                            onChange={(e) => {
                              setRows(rows.map((x, j) => (j === idx ? { ...x, confirmed: e.target.checked } : x)));
                              setRowsDirty(true);
                            }}
                            aria-label={`Done: ${r.text}`}
                            className="h-4 w-4 shrink-0 accent-[#C9F269]"
                          />
                          <textarea
                            rows={2}
                            aria-label="Checklist item"
                            value={r.text}
                            onChange={(e) => {
                              setRows(rows.map((x, j) => (j === idx ? { ...x, text: e.target.value } : x)));
                              setRowsDirty(true);
                            }}
                            className="w-full resize-y bg-transparent text-xs text-neutral-100 outline-none"
                          />
                        </div>
                      ))}
                    </div>
                    <button
                      className="mt-3 self-start rounded-full border border-white/15 bg-[#222222] px-4 py-1.5 text-xs font-medium text-neutral-200 transition hover:border-[#C9F269]/50 hover:text-[#C9F269]"
                      onClick={() => {
                        setRows([...rows, { id: `row-${Date.now()}`, text: "To be confirmed", confirmed: false }]);
                        setRowsDirty(true);
                      }}
                    >
                      + Add row
                    </button>
                  </div>
                </section>

                </fieldset>

                {/* Questions for the client — timeline pill bars */}
                <section id="questions" className="scroll-mt-6 rounded-[24px] border border-white/10 bg-[#181818] p-5 sm:p-6">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-xl font-bold uppercase tracking-wide text-white">
                        Questions for the Client ({questions.length}, {questions.filter((q) => q.priority === "Blocking").length} blocking)
                      </h2>
                      <p className="text-xs text-neutral-400">Priority-ordered and quoting the client&apos;s own wording.</p>
                    </div>
                    <button
                      className="rounded-full bg-[#C9F269] px-4 py-1.5 text-xs font-semibold text-[#0A0A0A] transition hover:bg-[#d8fa88]"
                      onClick={() => copy("q", formatQuestionsMessage(questions))}
                    >
                      {copied === "q" ? "Copied" : "Copy all"}
                    </button>
                  </div>
                  {questions.length === 0 ? (
                    <p className="rounded-2xl border border-dashed border-white/10 p-4 text-sm text-neutral-500">
                      No open questions.
                    </p>
                  ) : (
                    <ol className="space-y-2.5">
                      {questions.map((q, idx) => (
                        <li
                          key={q.id}
                          className="flex flex-wrap items-center gap-3 rounded-2xl border border-white/10 bg-[#121212] px-4 py-3 text-sm sm:flex-nowrap"
                        >
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs font-bold text-white">
                            {idx + 1}
                          </span>
                          <span
                            className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${PRIORITY_STYLE[q.priority]}`}
                          >
                            {q.priority}
                          </span>
                          <span className="text-xs leading-relaxed text-neutral-200 sm:text-sm">{q.text}</span>
                        </li>
                      ))}
                    </ol>
                  )}
                </section>
              </>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
