"use client";
import type { Contradiction } from "@/lib/contradictions";
import type { ReplyDiff } from "@/lib/merge";
import { readiness } from "@/lib/readiness";
import { MAX_INPUT_CHARS, type NearMiss } from "@/lib/schema";

const CARD = "rounded-[24px] border bg-[#181818] p-5 sm:p-6";
const HEADING = "font-display text-xl font-bold uppercase tracking-wide";
const where = (source: number) => (source ? `Reply ${source}` : "Original");

export function ReadinessBadge({ state }: { state: ReturnType<typeof readiness> }) {
  const tone = !state.ready ? ["border-[#FF6B6B]/40 bg-[#FF6B6B]/10", "text-[#FF9E9E]"] : state.final ? ["border-[#C9F269]/50 bg-[#C9F269]/10", "text-[#C9F269]"] : ["border-[#E89D4A]/50 bg-[#E89D4A]/10", "text-[#F4B870]"];
  return (
    <div role="status" className={`rounded-[24px] border px-5 py-4 ${tone[0]}`}>
      <p className={`${HEADING} ${tone[1]}`}>{state.label}</p>
      <p className="mt-1 text-xs font-medium text-neutral-100">
        {state.requiredConfirmed} of {state.requiredTotal} key requirement areas confirmed.
      </p>
      <p className="mt-1 text-xs text-neutral-300">
        {!state.ready
          ? "A key detail is still open. It’s worth asking about this before you agree on a price or deadline."
          : state.final
            ? "The main details are in place. Give the brief one last read before sending a quote."
            : "You can prepare an estimate, but keep the open details in view until your client confirms them."}
      </p>
      {!state.ready && <a href="#questions" className="mt-1 inline-block text-xs underline">See the questions to ask</a>}
      {state.outstanding.length > 0 && <p className="mt-1 break-words text-xs text-neutral-300">Important details outstanding: {state.outstanding.join(", ")}.</p>}
    </div>
  );
}

export function Conflicts({ list, onResolve }: { list: Contradiction[]; onResolve: (c: Contradiction, keep: "a" | "b") => void }) {
  if (!list.length) return null;
  return (
    <section role="alert" className={`${CARD} space-y-3 border-[#FF6B6B]/40`}>
      <h2 className={`${HEADING} text-[#FF9E9E]`}>Contradictions ({list.length})</h2>
      <p className="text-xs text-neutral-400">Check with the client, then keep the statement that is current.</p>
      {list.map((c) => (
        <div key={c.id} className="rounded-2xl border border-white/10 bg-[#121212] p-3.5">
          <p className="mb-2 text-sm font-semibold text-white">{c.message}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {(["a", "b"] as const).map((side) => (
              <div key={side} className="rounded-xl border border-white/10 p-3 text-xs text-neutral-200">
                <p className="text-neutral-400">{where(c[side].source)}</p>
                <blockquote className="my-1.5 break-words">“{c[side].quote}”</blockquote>
                <button type="button" onClick={() => onResolve(c, side)} className="rounded-full border border-white/20 px-3 py-1 hover:border-[#C9F269]/60 hover:text-[#C9F269]">
                  Keep this one
                </button>
              </div>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}

export function NearMisses({ list }: { list: NearMiss[] }) {
  if (!list.length) return null;
  return (
    <div className="mt-3 space-y-2">
      {list.map((n, i) => (
        <div key={i} className="break-words rounded-2xl border border-dashed border-[#E89D4A]/60 bg-[#E89D4A]/5 p-3 text-xs text-neutral-200">
          <p className="font-semibold text-[#F4B870]">⚠ Quote not exact — check original wording</p>
          <p className="mt-1">AI proposed ({n.label}): “{n.proposed}”</p>
          <p>{where(n.source ?? 0)} actually says: “{n.closest}”</p>
          <p className="mt-1 text-neutral-500">This wording is not used as proof.</p>
        </div>
      ))}
    </div>
  );
}

function DiffGroup({ title, rows }: { title: string; rows: string[] }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-[#121212] p-3">
      <p className="text-xs font-semibold text-white">{title} ({rows.length})</p>
      <ul className="mt-1.5 space-y-1 text-xs text-neutral-300">
        {rows.length ? rows.map((r, i) => <li key={i} className="break-words">{r}</li>) : <li className="text-neutral-500">None.</li>}
      </ul>
    </div>
  );
}

export function ReplyPanel(props: {
  value: string; onChange: (v: string) => void; onSubmit: () => void; onSample?: () => void;
  loading: boolean; error: string | null; diff: ReplyDiff | null; count: number;
}) {
  const { value, diff, loading } = props;
  const over = value.length > MAX_INPUT_CHARS;
  return (
    <section id="reply" className={`${CARD} scroll-mt-6 border-white/10`}>
      <label htmlFor="reply-text" className={`${HEADING} text-white`}>What did your client say back?</label>
      <p className="mb-3 text-xs text-neutral-400">
        Add their reply here. An open item moves to Confirmed only when the reply states it clearly and directly.{props.count > 0 && ` ${props.count} applied so far.`}
      </p>
      <textarea
        id="reply-text" rows={3} value={value} disabled={loading} onChange={(e) => props.onChange(e.target.value)}
        placeholder="Paste your client’s reply…"
        className="w-full resize-y rounded-2xl border border-white/10 bg-[#111111] p-4 text-sm text-neutral-100 outline-none focus:border-[#C9F269]/70"
      />
      {over && <p className="mt-1 text-xs text-[#FF9E9E]">{value.length}/{MAX_INPUT_CHARS} characters. Shorten the reply to continue.</p>}
      <div className="mt-3 flex flex-wrap gap-2.5">
        <button type="button" disabled={loading || over || value.trim().length < 3} onClick={props.onSubmit} className="rounded-full bg-[#C9F269] px-6 py-2.5 text-sm font-semibold text-[#0A0A0A] disabled:opacity-40">
          {loading ? "Updating…" : "Update from reply"}
        </button>
        {props.onSample && (
          <button type="button" disabled={loading} onClick={props.onSample} className="rounded-full border border-white/15 bg-[#222222] px-5 py-2.5 text-sm text-neutral-100 disabled:opacity-40">
            Use sample reply
          </button>
        )}
      </div>
      {props.error && <p role="alert" className="mt-3 rounded-2xl border border-[#FF6B6B]/40 bg-[#FF6B6B]/10 px-4 py-2.5 text-sm text-[#FF9E9E]">{props.error}</p>}
      {diff && (
        <div aria-live="polite" className="mt-4">
          <p className="mb-2 text-sm font-semibold text-white">What changed after reply {props.count}</p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            <DiffGroup title="Moved to Confirmed" rows={diff.confirmed} />
            <DiffGroup title="Replaced by correction" rows={diff.replaced} />
            <DiffGroup title="Newly Unclear" rows={diff.unclear} />
            <DiffGroup title="Still Missing" rows={diff.stillMissing} />
            <DiffGroup title="New contradictions" rows={diff.conflicts.map((c) => `${c.message}: “${c.a.quote}” vs “${c.b.quote}”`)} />
            <DiffGroup title="Quote not exact" rows={diff.nearMisses.map((n) => `“${n.proposed}” (reply says “${n.closest}”)`)} />
          </div>
          <p className="mt-2 text-xs text-neutral-400">{diff.dropped} other reply quote(s) dropped: not found in the text.</p>
        </div>
      )}
    </section>
  );
}

const STEPS = [
  { n: "01", title: "Paste the message", detail: "Use the message they actually sent — email, WhatsApp, DM, and more." },
  { n: "02", title: "Check the evidence", detail: "ClearBrief checks the wording before it calls anything agreed." },
  { n: "03", title: "Send the questions", detail: "Take the questions back to your client, then shape the brief." },
];

export function EmptyPreview() {
  return (
    <div className="space-y-4">
      {/* Three-step strip */}
      <div className="grid gap-3 md:grid-cols-3">
        {STEPS.map((s, idx) => (
          <div key={s.n} className="relative flex items-start gap-3 rounded-[20px] border border-white/10 bg-[#181818] px-4 py-3.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#C9F269]/15 text-xs font-bold text-[#C9F269]">
              {s.n}
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white">
                {s.title}
                {idx < STEPS.length - 1 && (
                  <span className="ml-2 hidden text-neutral-500 md:inline" aria-hidden="true">→</span>
                )}
              </p>
              <p className="mt-0.5 text-xs leading-snug text-neutral-400">{s.detail}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Mini before / after preview */}
      <section className={`${CARD} border-white/10`} aria-label="Example preview">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="rounded-full border border-white/15 bg-[#121212] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-neutral-300">
              Preview
            </span>
            <h2 className="font-display text-lg font-bold uppercase tracking-wide text-white">
              A quick look at what’s settled
            </h2>
          </div>
          <span className="text-xs text-neutral-500">Example only</span>
        </div>

        <div className="grid gap-4 lg:grid-cols-12">
          {/* Before: sample message with highlights */}
          <div className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#121212] p-4 lg:col-span-5">
            <div>
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-neutral-400">
                A message from a client
              </p>
              <p className="text-sm leading-relaxed text-neutral-200">
                “Hi,{" "}
                <mark className="rounded bg-[#C9F269] px-1 py-0.5 font-medium text-[#0A0A0A]">
                  I run a bakery in Pune
                </mark>
                . I need a website,{" "}
                <mark className="rounded bg-[#E89D4A] px-1 py-0.5 font-medium text-[#0A0A0A]">
                  something modern
                </mark>
                .{" "}
                <mark className="rounded bg-[#E89D4A] px-1 py-0.5 font-medium text-[#0A0A0A]">
                  Maybe online ordering too
                </mark>
                . <mark className="rounded bg-[#C9F269] px-1 py-0.5 font-medium text-[#0A0A0A]">
                  I&apos;d like it live before Diwali
                </mark>
                .”
              </p>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-3 text-[11px] text-neutral-400">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#C9F269]" />
                Exact quote
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#E89D4A]" />
                Vague / hedged
              </span>
            </div>
          </div>

          {/* After: three small status cards */}
          <div className="grid gap-3 sm:grid-cols-3 lg:col-span-7">
            <div className="rounded-2xl border border-[#C9F269]/30 bg-[#121212] p-3.5">
              <span className="inline-flex rounded-full bg-[#C9F269] px-2.5 py-0.5 font-display text-xs font-bold uppercase tracking-wide text-[#0A0A0A]">
                Confirmed
              </span>
              <p className="mt-2.5 text-xs font-semibold text-white">Business context</p>
              <p className="mt-1 text-xs leading-snug text-neutral-300">“I run a bakery in Pune”</p>
              <p className="mt-1 text-xs leading-snug text-neutral-300">“I&apos;d like it live before Diwali”</p>
              <p className="mt-2 text-[11px] text-neutral-500">Exact quote verified.</p>
            </div>

            <div className="rounded-2xl border border-[#E89D4A]/30 bg-[#121212] p-3.5">
              <span className="inline-flex rounded-full bg-[#E89D4A] px-2.5 py-0.5 font-display text-xs font-bold uppercase tracking-wide text-[#0A0A0A]">
                Unclear
              </span>
              <p className="mt-2.5 text-xs font-semibold text-white">Online ordering</p>
              <p className="mt-1 text-xs leading-snug text-neutral-300">“Maybe online ordering too”</p>
              <p className="mt-2 text-[11px] text-neutral-500">Hedged by “maybe”.</p>
            </div>

            <div className="rounded-2xl border border-white/15 bg-[#121212] p-3.5">
              <span className="inline-flex rounded-full bg-[#F5F5F5] px-2.5 py-0.5 font-display text-xs font-bold uppercase tracking-wide text-[#0A0A0A]">
                Missing
              </span>
              <p className="mt-2.5 text-xs font-semibold text-white">Exact date, budget &amp; pages</p>
              <p className="mt-1 text-xs leading-snug text-neutral-300">Not stated in the message.</p>
              <p className="mt-2 text-[11px] text-neutral-500">Added to client questions.</p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
