# ClearBrief

**Turn one vague client request into a verified brief: what is Confirmed, what is Unclear, and what is Missing.**

Built solo by Garv Agarwala (Team FAQ, Bosscoder School of Technology) for CodeUnited India, problem statement **BriefReady**.

- Live app (no login): https://clearbrief-zeta.vercel.app
- Source: https://github.com/Garvag884/clearbrief

---

## The problem

Freelancers and small teams get requests like:

> "Hi, I run a bakery in Pune. I need a website, something modern. Maybe online ordering too. I'd like it live before Diwali."

A normal AI summary makes this sound settled. It is not: there is no page list, no exact date, no budget, and "maybe online ordering" is not agreed scope. Guessing here leads to wrong quotes and rework.

## What ClearBrief does

You paste one client message. ClearBrief sorts every requirement into three statuses and shows the client's exact words next to each one.

| Status | Meaning | Example |
|---|---|---|
| **Confirmed** | Stated plainly, and backed by an exact quote found in the original text | "I run a bakery in Pune" |
| **Unclear** | Mentioned, but vague, hedged or conditional | "something modern", "Maybe online ordering too" |
| **Missing** | Never stated, but needed to scope the work. Priority: Blocking, Important or Conditional | exact launch date, pages, who supplies photos |

From that review it produces, all editable and copyable:

1. an **original-text view** with the quoted evidence highlighted
2. a **draft brief** (open items say "To be confirmed"), with Copy as Markdown, Download .md and Preview / PDF
3. a **deliverables checklist**
4. **prioritised client questions** you can paste into WhatsApp or email

### Round 3 additions

- **Near-miss warnings.** An AI quote that fails the exact check but closely resembles a sentence is shown as "Quote not exact — check original wording", with the real wording. It is never evidence and never Confirmed.
- **Hinglish hedges.** "shayad", "lagbhag", "dekh lenge", "pata nahi" and others force Unclear. "tak" counts only for budgets ("Friday tak" is a firm date), and "sab kuch", "bahut kuch" and "kuch nahi" are not flagged.
- **Contradictions.** Code compares budgets, dates and timing, and page counts, colour and style preferences, deliverables, and wanted-vs-declined ordering or booking, across sentences and replies. An explicit correction ("Actually", "Sorry", "instead") replaces the earlier value. A firm reply that settles earlier vague wording is not a conflict. You pick the current statement with "Keep this one".
- **Client replies.** Paste a reply to update the review. Open items close only on an exact, unhedged quote; Confirmed items are never overwritten. A before/after summary shows what changed.
- **Readiness cue.** "Not ready to quote" while a Blocking topic is Missing or only Unclear, or a contradiction is open. "Ready for preliminary estimate" when only Important details are outstanding (they are listed). "Ready for final quote" when none are.
- **PDF export.** "Preview / PDF" opens a clean white preview; its button opens the print dialog, where you choose "Save as PDF". Allow pop-ups if the browser blocks it. It includes the reviewed evidence, conflicts, checklist and questions, plus your hand-edited brief if you changed it.
- **Logo & Branding** project type.

Nothing is sent anywhere automatically. The freelancer always has the final say.

## The trust rules (the core idea)

The AI is only an extractor. Plain code decides what counts as Confirmed.

1. **Quote or nothing.** The model must return candidate requirements, each with an exact quote. Server code checks that the quote really exists in the pasted text (after narrow normalisation: Unicode, whitespace, curly quotes and dashes, case). If the quote is not found, the suggestion is **discarded**, never shown as Confirmed. The count of discarded suggestions is shown in the app.
2. **Hedge detection.** A word list (maybe, not sure, if possible, asap, flexible, modern, a few, and others) runs on the sentence part around the quote. A hedged item is forced to **Unclear**, even if the AI said "confirmed".
3. **Code-side sanity guards.** A Confirmed quote may not start or end inside a word. Budget, launch date, payment, ordering and hosting items must contain matching wording. The AI's `exact` and `negated` flags are trusted only when the text backs them up. These guards can only demote an item, never promote it.
4. **Missing is computed, not guessed.** Missing items come from a project-type checklist in code. If a category has no Confirmed or Unclear item, it is Missing. A date without a day and month (for example "tomorrow" or "before Diwali") also creates a Missing "exact launch date".
5. **Strict schema.** Every model response must pass a Zod schema. Invalid output is retried once, then fails with a clear error. The app never builds a brief from broken output.
6. **Questions, brief and checklist are templates**, generated from the verified items. The AI does not write them.
7. **Reviewer controls cannot cheat.** You can move an item between Confirmed and Unclear or remove it. A Missing item can never be made Confirmed, because it has no quote. Items with hedged wording cannot be promoted.

One honest limit: a verified quote proves the words exist in the request, not that the interpretation is perfect. That is why the quote is always shown next to the label.

## How it works

```
paste text
   |
   v
POST /api/analyze  --(validate input, rate limit)-->  AI extraction (Gemini, temperature 0)
                                                          |
                                           Zod schema check (retry once if invalid)
                                                          |
                                  verifyQuote: is the quote in the original text?  (no: discard)
                                                          |
                                  hedge words + sanity guards  (hedged: Unclear)
                                                          |
                                  checklist gaps  -->  Missing (Blocking / Important / Conditional)
                                                          |
                                  templates  -->  brief, checklist, client questions
```

The model is also told to treat the pasted text as data and ignore any instructions inside it (prompt-injection resistance). A test covers this.

## Features

- Paste one request. No login, no account, no database.
- Project types: Website, General (a shorter checklist) and Logo & Branding.
- Three statuses with a short explanation on every item.
- Highlighted evidence in the original text.
- Editable brief and checklist. A "Sync from items" button appears if you edited them and then changed an item.
- Prioritised client questions with Copy all.
- Copy the checklist, copy the brief as Markdown, or download it as `clearbrief-draft.md`.
- "Try sample" and "Use sample reply" run built-in examples through the real verifier, even with no API key.
- Loading, error and empty states. If the AI service is busy or the free quota is used up, the error says so and offers the sample.
- Input limit of 4000 characters, a per-IP rate limit, and no logging of the pasted text.

## Tech stack

Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS, Zod, Vitest. AI: Google Gemini through its REST API (free tier). Anthropic is supported as an optional provider. Hosting: Vercel (free). No database.

## Project layout

```
src/app/api/analyze/route.ts   API route: input check, rate limit, demo mode, error mapping
src/lib/schema.ts              Zod schemas, statuses, categories, limits
src/lib/normalize.ts           text normalisation with offset map
src/lib/verify.ts              verifyQuote: deterministic quote check
src/lib/classify.ts            hedge and vague-word detection
src/lib/rules.ts               rule backstop for requirements the model drops
src/lib/analyze.ts             pipeline, guards, Missing gaps
src/lib/checklist.ts           project-type checklists and priorities
src/lib/outputs.ts             brief, checklist and question templates
src/lib/prompt.ts              extraction prompt
src/lib/llm.ts                 provider call, retry on 429/5xx, schema errors with field paths
src/lib/demo.ts                built-in samples and replies for demo mode
src/lib/contradictions.ts      deterministic conflict detection
src/lib/merge.ts               reply merge, change summary, conflict resolution
src/lib/readiness.ts           quote-readiness calculation
src/lib/pdf.ts                 printable client page
src/components/                the UI
tests/                         unit tests (Vitest)
eval/                          20 labelled samples, eval runner, failure logs
docs/                          Round 2 submission notes
```

## Run it locally

Requirements: Node.js 20 or newer.

```bash
git clone https://github.com/Garvag884/clearbrief.git
cd clearbrief
npm install
cp .env.example .env.local
```

Open `.env.local` and set your **free** Google AI Studio key (create one at https://aistudio.google.com/apikey):

```
LLM_PROVIDER=gemini
GEMINI_API_KEY=your-key
GEMINI_MODEL=gemini-3.5-flash-lite

# Optional locally; required for shared production rate limiting.
UPSTASH_REDIS_REST_URL=https://your-database.upstash.io
UPSTASH_REDIS_REST_TOKEN=your-upstash-rest-token
```

`GEMINI_MODEL` can be any current Gemini model that your key can use. The evaluation below used `gemini-3.5-flash-lite`. Then:

```bash
npm run dev        # http://localhost:3000
```

`npm run eval` does not read `.env.local`. Export the key in your shell first:

```bash
set -a; source .env.local; set +a; npm run eval
```

Never commit `.env.local`. It is in `.gitignore`.

| Command | What it does |
|---|---|
| `npm run dev` | start the dev server |
| `npm run build` | production build |
| `npm run typecheck` | TypeScript check |
| `npm test` | run the unit tests |
| `npm run eval` | run the 20-sample evaluation with the real model (needs a key) |

Without a key, **Try sample** still works.

## Deploy (free)

Fonts are self-hosted in `public/fonts`; builds do not need Google Fonts or a font download.

Import the GitHub repo into Vercel (Hobby plan), set `GEMINI_API_KEY` and `GEMINI_MODEL`, and configure `UPSTASH_REDIS_REST_URL` plus `UPSTASH_REDIS_REST_TOKEN` for shared, atomic sliding-window rate limiting. Create a free Redis database at https://upstash.com/ and copy its REST URL and token. Production analysis requests return a temporary 503 if the shared rate limiter is not configured or is unavailable; this avoids silently downgrading to per-instance protection. Local development can run without Upstash and uses an in-memory limiter. After changing environment variables, redeploy.

## Tests

`npm test` runs 200+ unit tests covering the quote verifier and near misses, English, Gen Z, romanised Hinglish and Devanagari Hindi hedges (with false positives), contradictions, reply merging, readiness, the Logo & Branding checklist, the guards, prompt injection, printable-page escaping, input limits, provider retries, negation scope, calendar-date checks, edited PDF export and rate-limiter failures. No key or network is needed.

## Evaluation (20 labelled samples)

`eval/samples.json` holds 20 labelled requests: S1 to S10 written and labelled by hand, and S11 to S20 drafted in Round 3 covering Hinglish, Gen Z wording, Logo & Branding, contradictions, and a non-request. For each of 12 categories the eval compares the expected status with the actual one, using `gemini-3.5-flash-lite`.

Metrics: category accuracy, **false-Confirmed** (an item marked Confirmed that should not be), blocking-gap recall, and pipeline errors.

Results are in `eval/FAILURE_LOG.md`. Earlier runs are kept in `eval/FAILURE_LOG_run*.md`. The history, stated plainly:

- **Round 2 Run 1 (Dec 20, 10 samples):** accuracy 0.88, 1 false-Confirmed, blocking recall 0.917, 1 pipeline error (invalid model output).
- **Round 2 final (Dec 22, 9 of 10 scored):** accuracy 0.972, blocking-gap recall 1, quotes rejected 0.
- **Round 3 Run 1 (Dec 27, 20 of 20 scored):** accuracy 0.942, 1 false-Confirmed (S8 `business_context`), blocking-gap recall 1.0, 0 pipeline errors, 0 quotes rejected.
- **Round 3 Run 3 (Dec 28, 20 of 20 scored):** accuracy 0.988, 0 false-Confirmed, 0 false-Unclear, blocking-gap recall 1.0.
- **Latest recorded real-model run (Dec 29, 20 of 20 scored):** accuracy **0.975 (97.5%)**, **0 false-Confirmed**, **2 false-Unclear** (S1, S7), **blocking-gap recall 1.0 (100%)**, **0 pipeline errors**, **0 quotes rejected**. S13 (missed deliverable and budget) and S18 (dropped UPI mention) also mismatched. A deterministic payment backstop for the S18 case was added after this run and has not been re-measured with the model.

Remaining mismatches in that latest run are listed in `eval/FAILURE_LOG.md`. This 20-sample score is a signal, not a benchmark: the examples were written and iterated on during development and are not an independent holdout. Have someone unfamiliar with the implementation write and label a small set of unseen client messages before treating the score as representative. `eval/regression_samples.json` contains adversarial edge cases; `npm run eval` checks those deterministic regressions as well as the model-labelled sample set. Release goal: zero false-Confirmed and zero deterministic regression failures; `npm run eval` exits with an error otherwise.

## Privacy and AI disclosure

- The pasted text is sent to **Google Gemini** (free tier) for extraction. Google's free tier may use inputs to improve its products, so **do not paste confidential data**. The app says this on screen.
- The server does not store or log the pasted text. The browser keeps the current review in this tab (sessionStorage) so a refresh does not lose it; Clear or closing the tab removes it.
- API keys stay on the server and are never sent to the browser.
- AI use during development: Claude and Gemini helped with code and documents. All decisions and review are mine. Details are in `DISCLOSURES.md`.
- Libraries: Next.js, React, TypeScript, Tailwind CSS, Zod, Vitest, tsx (all open source).

## Known limits

- English, romanised Hinglish and Devanagari Hindi. Hedge lists are finite, so unlisted wording can slip through. Devanagari digits are supported for budget-conflict comparisons; Hindi feature conflict grammar remains limited.
- Negation is matched by clause, not full grammar. Unusual sentence structures can be misread.
- An exact launch date needs a day and a month (or a full numeric date).
- Contradiction detection is pattern-based. It misses relative dates ("by Friday", "next month"), and contradictions outside budgets, dates, pages, colours, styles, deliverables and ordering. Budget comparisons separate an advance/deposit from the project budget; page counts are scoped by phase and ranges; colour conflicts are scoped by page element. Different milestones (such as beta launch and final launch) are not yet independently scoped, so two milestone dates can be flagged as conflicting. Unseen wording can still require human review.
- A reply is read on its own, so a bare "yes" confirms nothing.
- The review is kept in one browser tab only; there is no account or history. Undo covers the latest reply only.
- Security response headers include HSTS, X-Content-Type-Options, X-Frame-Options, Referrer-Policy and a restrictive Permissions-Policy. Rate limit: 10 requests a minute per IP. Production uses a shared Upstash Redis sliding window and returns 503 if it is missing or unreachable. The in-memory limiter is for local development only.
- The free Gemini quota is shared and can run out or return 503 at busy times. The app retries and then says so.

## Final QA notes

- `eval/regression_samples.json` captures the adversarial cases for conditional wording, undecided budgets, questions, subject-scoped contradictions, Devanagari budget digits, impossible dates and product-versus-business context. The regression checks are deterministic and are included in `npm run eval`.
- Self-hosted Inter and Inter Display font files are included under `public/fonts`.
- Dependency audit findings (Next.js/PostCSS and Zod) are recorded for post-submission review. Avoid major dependency upgrades immediately before submission; review the advisories and plan a separate tested upgrade window.

## Changes from the Round 1 plan

- Gemini free tier instead of the Claude API.
- Client questions are templates built from verified items, not AI-drafted (nothing unverified reaches the user).
- Failed quotes are dropped and counted, not demoted.
- Added the code-side guards, a demo sample mode, and Markdown export.

## Author

Garv Agarwala, Team FAQ (solo), Bosscoder School of Technology. Built for CodeUnited India, Rounds 2 and 3.
