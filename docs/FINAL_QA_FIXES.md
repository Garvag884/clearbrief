# Final QA fixes

## Fixed

- Corrected README evaluation reporting to match the checked-in latest run: 98.8%, not 99.6%.
- Added regression coverage for conditional funding, undecided budgets, question-form online ordering, product-only sneaker requests, impossible dates, subject-scoped colour/page/budget checks and Devanagari numeric budgets.
- Budget conflict checks now distinguish a project budget from an advance/deposit and compare numeric ranges as ranges.
- Page-count conflict checks now scope counts by phase and treat overlapping ranges (for example, 5 pages and 5–6 pages) as compatible.
- Colour conflict checks scope colours to the nearest page element, so a red header and black text are not treated as opposing choices.
- Style contradiction checks ignore business/product descriptions such as vintage furniture when they are not website design directions.
- Added Hindi danda sentence splitting so separate Devanagari budget statements are compared.
- Impossible calendar dates such as 31 February no longer count as exact dates.
- Added the missing hedge/question handling for “if funding”, “no one has decided” and “why not” questions.
- Product categories in requests such as “I need an e-commerce site for sneakers” no longer establish the client's business context on their own.
- Added security response headers in Next.js configuration.
- Replaced remote Google font loading with bundled, self-hosted Inter font files and included the font licence.
- Added an independent unseen-message test plan.
- `npm run eval` now also checks the deterministic adversarial regression fixture and fails if any regression check fails.

## Verification performed in this environment

- TypeScript/TSX syntax transpilation: passed for changed TypeScript files.
- JSON parsing: passed for package files and evaluation fixtures/results.
- Direct runtime harness using the actual TypeScript modules: passed all 8 contradiction regression cases and all 5 extraction/date/business-context checks exercised in the harness.
- Additional checks: budget range overlap and outside-range comparison passed.

## Verification not completed

- `npm ci` could not complete because this environment has no network/DNS access and the npm package cache is empty.
- `npm test` could not run because Vitest dependencies are not installed (`vitest: not found`).
- Full project typecheck and production build remain unverified because project dependencies and type declarations could not be installed.
- The real-model evaluation was not rerun because provider credentials/network access are unavailable. The checked-in 98.8% result is the previous recorded run, not a post-fix result.
- The independent unseen-message test set still needs to be authored and labelled by someone who did not work on the implementation.

## Dependency audit

The reported Next.js/PostCSS and Zod advisories were not force-upgraded in this final correction pass because the suggested upgrades may be breaking and the submission is close. Review and upgrade them in a separate tested maintenance change after submission.
