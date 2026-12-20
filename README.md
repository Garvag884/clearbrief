# ClearBrief (Team FAQ, CodeUnited India Round 2)

Paste one client request. ClearBrief extracts requirements, verifies every quote in code, and shows **Confirmed** (exact-quote backed), **Unclear** (vague/conditional), **Missing** (Blocking / Important / Conditional), plus an editable draft brief ("To be confirmed" for open items), an editable deliverables checklist and copyable client questions. No login. Stateless: nothing is stored.

## Trust rules (enforced in code, covered by tests)
1. AI only proposes candidates `{category, quote, status}`; output must pass the Zod schema (`src/lib/schema.ts`).
2. `verifyQuote` (`src/lib/verify.ts`) must find the quote in the original text (normalised, offset-mapped). Failed quotes are dropped, never shown as Confirmed.
3. Hedge lexicon (`src/lib/classify.ts`) forces Unclear around hedged wording, even if the AI said confirmed.
4. Missing is computed from the checklist (`src/lib/checklist.ts`), not by the AI. UI cannot promote Missing to Confirmed.
5. Questions, brief and checklist are deterministic templates (`src/lib/outputs.ts`).

## Setup
```
npm install
cp .env.example .env.local   # set GEMINI_API_KEY (free tier from Google AI Studio; optional: GEMINI_MODEL)
npm run dev                  # http://localhost:3000
npm test && npm run typecheck && npm run build
```
Without a key, **Try sample** still works (canned extraction, labelled Demo, real verifier).

## Deploy (Vercel Free / Hobby)
Import the repo, set `GEMINI_API_KEY` (optional: `GEMINI_MODEL`), deploy. No database, credit card, or auth required.

## Evaluation
`GEMINI_API_KEY=... npm run eval` runs 10 hand-labelled samples (`eval/samples.json`) and writes `eval/results.json` and `eval/FAILURE_LOG.md`. See `eval/FAILURE_LOG.md` for current status.

## Limits
4000-char input, ~10 requests/min/IP (in-memory, per instance), 22s model timeout, one retry on invalid JSON. English-first; Hinglish and multi-message threads are Round 3.
