# LP-17: Refactor Edge Function Validation to Zod

## Metadata
- Stage: Launch Phase
- Epic: Security & Maintenance
- Priority: 3
- Story Type: Launch Execution
- Status: Ready
- Depends On: none

## User Story
As a developer, I want to replace manual validation logic in edge functions with `Zod` schemas to reduce boilerplate and improve long-term security.

## Scope
- Introduce `Zod` to edge functions.
- Replace manual `validateRedditPayload` and similar logic with `Zod` schemas.

## Acceptance Criteria
- [x] `Zod` is used for payload validation in critical edge functions.

## Live Session Logs
- Implemented `Zod` validation in `supabase/functions/generate-audio/index.ts` for Reddit payload parsing (`redditPayloadSchema`) with deterministic issue-to-problem-detail mapping.
- Implemented `Zod` validation in `supabase/functions/generation-jobs/index.ts` for request mode/status checks and podcast dual-voice submit requirements.
- Updated regression coverage in:
  - `test/src/supabase/functions/generate-audio.security.test.ts`
  - `test/src/supabase/functions/generation-jobs.security.test.ts`
