# Round 3 QA Fixes

## Changes in this pass

- Tightened `content_owner` evidence checks: a generic mention of “client” or “we” no longer counts as evidence; the quote must identify an actor and a supply/create action, or explicitly identify possession/provision of named assets.
- Tightened `usage_rights` evidence checks with whole-word and contextual phrases. This prevents incidental substring matches such as `use` inside `because`.
- Added regression tests for false-positive content ownership, named-team content responsibility, incidental “because” matches, and explicit logo usage scope.
- Replaced the minute-bucket Redis counter with an atomic Redis Lua sliding-window limiter. Each request is recorded in a sorted set, expired entries are removed, and the count is checked atomically.
- Production no longer silently falls back to per-instance memory when Upstash is missing or unavailable. It returns a clear 503 `rate_limit_unavailable` response; local development retains an in-memory fallback.
- Prefer platform-provided client IP headers and avoid trusting the client-supplied leftmost `x-forwarded-for` value.
- Added `.env.example` and updated deployment instructions for the Upstash REST credentials.

## Verification status

- Source changes and regression-test additions were inspected.
- `npm test` could not run because dependencies were not installed (`vitest: not found`).
- `npm ci` could not complete because package downloads timed out; an offline retry confirmed the required `zod` package was not cached.
- TypeScript compilation, production build, and live browser tests therefore remain unverified. Run `npm ci`, `npm test`, `npm run typecheck`, and `npm run build` in an environment with npm registry access before deployment.

## Production configuration required

Set these Vercel environment variables:

- `UPSTASH_REDIS_REST_URL`
- `UPSTASH_REDIS_REST_TOKEN`

Also retain the existing Gemini provider variables. Without the Upstash values, production analysis intentionally returns HTTP 503 rather than pretending the in-memory limiter is shared across serverless instances.
