# LP-21: Investigate Reddit Generation Failure for Specific Formats

## Metadata
- Stage: Launch Phase
- Epic: Episode Generation Redesign
- Priority: 4
- Story Type: Launch Execution
- Status: Done
- Depends On: LP-19

## User Story
As a user, I want the app to handle all valid Reddit URL formats, including shorteners like `/s/`, so that I can generate content without errors.

## Scope
- Perform a deep dive into the failure for input `/s/lcVghEfmgc`.
- Fix the 500 Internal Server Error in the generation edge function for these formats.
- Ensure helpful error messages are returned if extraction fails.

## Acceptance Criteria
- [x] URL `/s/lcVghEfmgc` generates correctly or provides a clear error.
- [x] Edge function is robust against various Reddit URL shorteners.

## Live Session Logs
- Added submit-time share-link resolution guardrails in `generation-jobs` so unresolved `/s/{token}` inputs do not queue and later crash.
- Added actionable detail (`Could not resolve this Reddit share link...`) when canonical extraction fails for shortener formats.
- Added regression coverage for the exact LP-21 sample token (`/s/lcVghEfmgc`) in URL normalization and share-resolution tests:
  - `test/src/utils/reddit-url.test.ts`
  - `test/src/utils/reddit-share.test.ts`
  - `test/src/supabase/functions/generation-jobs.security.test.ts`
- Revalidated existing generation/url regression suites plus strict typecheck after updates.
