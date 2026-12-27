/* Real-model evaluation. Needs GEMINI_API_KEY (or ANTHROPIC_API_KEY). Run: npm run eval
 * Compares per-category status with hand labels in eval/samples.json. Writes eval/results.json and eval/FAILURE_LOG.md. */
import { readFileSync, writeFileSync } from "node:fs";
import { buildAnalysis } from "../src/lib/analyze";
import { detectContradictions } from "../src/lib/contradictions";
import { extractCandidates } from "../src/lib/llm";
import { withRules } from "../src/lib/rules";
import type { ProjectTypeT, ReviewItem } from "../src/lib/schema";

interface Sample { id: string; text: string; labelNote: string; expected: { confirmed: string[]; unclear: string[]; missing: string[]; notApplicable?: string[] }; projectType?: ProjectTypeT; contradictions?: number }
const { universe, logoUniverse, samples } = JSON.parse(readFileSync("eval/samples.json", "utf8")) as { universe: string[]; logoUniverse: string[]; samples: Sample[] };

const DERIVED: Record<string, string> = { launch_date_exact: "launch_date", budget_exact: "budget" };
function actualStatus(items: ReviewItem[], cat: string): string {
  // analyze.ts emits *_exact only as a Missing item. Absent means: exact value satisfied if the base category is Confirmed, otherwise still missing.
  const base = DERIVED[cat];
  if (base) {
    if (items.some((i) => i.category === cat && i.status === "missing")) return "missing";
    return items.some((i) => i.category === base && i.status === "confirmed") ? "confirmed" : "missing";
  }
  const hit = items.filter((i) => i.category === cat);
  if (hit.some((i) => i.status === "confirmed")) return "confirmed";
  if (hit.some((i) => i.status === "unclear")) return "unclear";
  if (hit.some((i) => i.status === "missing")) return "missing";
  return "absent";
}
const expectedStatus = (s: Sample, cat: string) =>
  s.expected.confirmed.includes(cat) ? "confirmed" : s.expected.unclear.includes(cat) ? "unclear" : s.expected.notApplicable?.includes(cat) ? "absent" : "missing";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Retries only transient provider errors (429/5xx/timeouts). Schema and logic errors are NOT retried, so real failures stay visible. */
async function withRetry<T>(fn: () => Promise<T>, label: string): Promise<T> {
  const waits = [3000, 8000, 15000, 30000];
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e) {
      const msg = String(e);
      const transient = /status (429|500|502|503|504)|timed out|Could not reach/.test(msg);
      if (!transient || i >= waits.length) throw e;
      console.log(`${label}: transient provider error (${msg.slice(0, 60)}), retry ${i + 1}/${waits.length} in ${waits[i] / 1000}s`);
      await sleep(waits[i]);
    }
  }
}

async function main() {
  if (!process.env.GEMINI_API_KEY && !process.env.ANTHROPIC_API_KEY) { console.error("No API key set (GEMINI_API_KEY or ANTHROPIC_API_KEY). No results produced."); process.exit(1); }
  let total = 0, correct = 0, falseConfirmed = 0, blockingExpected = 0, blockingFound = 0, parseFail = 0, rejectedTotal = 0;
  const rows: unknown[] = [];
  const failures: string[] = [];
  for (const s of samples) {
    const t0 = Date.now();
    const type = s.projectType ?? "website";
    try {
      const cands = await withRetry(() => withRules((t, p) => extractCandidates(t, p))(s.text, type), s.id);
      await sleep(1500);
      const a = buildAnalysis(s.text, type, cands);
      rejectedTotal += a.rejected;
      const diffs: string[] = [];
      const found = detectContradictions([s.text], a.items).length;
      if (found !== (s.contradictions ?? 0)) diffs.push(`contradictions: expected ${s.contradictions ?? 0}, got ${found}`);
      for (const cat of type === "logo_branding" ? logoUniverse : universe) {
        const exp = expectedStatus(s, cat), got = actualStatus(a.items, cat);
        total++;
        if (exp === got) correct++;
        else {
          diffs.push(`${cat}: expected ${exp}, got ${got}`);
          if (got === "confirmed") falseConfirmed++;
        }
        if (exp === "missing" && ["launch_date", "launch_date_exact", "deliverable", "online_ordering"].includes(cat)) {
          blockingExpected++;
          if (got === "missing" || got === "unclear") blockingFound++;
        }
      }
      rows.push({ id: s.id, ms: Date.now() - t0, rejected: a.rejected, diffs });
      if (diffs.length) failures.push(`### ${s.id}\nInput: ${s.text}\nLabel note: ${s.labelNote}\n${diffs.map((d) => `- ${d}`).join("\n")}\n`);
    } catch (e) {
      parseFail++;
      rows.push({ id: s.id, error: String(e) });
      failures.push(`### ${s.id}\nPipeline error: ${String(e)}\n`);
    }
  }
  const summary = {
    scored: samples.length - parseFail, model: (process.env.LLM_PROVIDER === "anthropic" ? process.env.ANTHROPIC_MODEL : process.env.GEMINI_MODEL) || "default", samples: samples.length,
    categoryAccuracy: +(correct / total).toFixed(3), falseConfirmed, blockingGapRecall: blockingExpected ? +(blockingFound / blockingExpected).toFixed(3) : null,
    pipelineErrors: parseFail, quotesRejected: rejectedTotal,
  };
  writeFileSync("eval/results.json", JSON.stringify({ summary, rows }, null, 1));
  writeFileSync("eval/FAILURE_LOG.md", `# Failure log (real model run)\n\nGenerated by \`npm run eval\` on ${new Date().toISOString()}.\n\n\`\`\`json\n${JSON.stringify(summary, null, 1)}\n\`\`\`\n\n${failures.join("\n") || "No mismatches against hand labels."}\n`);
  console.log(summary);
  if (falseConfirmed > 0) process.exitCode = 1; // release gate
}
main();
