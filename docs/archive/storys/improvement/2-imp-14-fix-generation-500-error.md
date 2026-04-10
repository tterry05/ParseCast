# IMP-14: Fix Internal Server Error in generate-audio Function

## Metadata
- Stage: Improvement Phase
- Epic: Backend & Generation Engine
- Priority: 0 (Critical)
- Story Type: Bug Fix
- Status: Done
- Depends On: none

## User Story
As a user, I want to generate episodes without encountering "Internal Server Error" (500), so that the core functionality of the app is reliable.

## Scope
- Investigate Supabase Edge Function logs for `generate-audio` to identify the root cause of the 500 error.
- The error is reported during `generation-job.submit`.
- Potentially related to Reddit URL resolution or Gemini API timeouts.
- **Mandatory**: Test the Edge Function directly using `supabase functions serve` or by invoking it via CLI/CURL to verify the fix before committing.
- Ensure proper error mapping so "Internal Server Error" is replaced with descriptive Problem Details.

## Implementation Steps
1. [x] Check Supabase dashboard logs for recent 500 errors.
2. [x] Reproduce the error locally using the Reddit URL from the logs: `/r/CrimsonDesert/s/e9RVCJOaNR`.
3. [x] Debug the `generate-audio` flow, focusing on the Reddit extraction and Gemini call phases.
4. [x] Apply fixes for stability (retries, timeouts, or normalization fixes).
5. [x] Verify fix with local Edge Function invocation.

## Acceptance Criteria
- [x] Generation no longer fails with 500 error for the identified Reddit URL.
- [x] Error handling returns standardized Problem Details if a legitimate failure occurs.
- [x] The Edge Function is verified to work correctly via direct testing.

## Detailed Implementation Plan (IMP-14 Session)
1. **Harden Reddit share-link canonicalization in `generate-audio`**
   - Update `supabase/functions/generate-audio/index.ts` inside `validateRedditPayload(...)`.
   - Add explicit guard logic for share-style IDs (`/s/...`) during canonicalization:
     - Attempt resolution with `resolveRedditShareUrlToCanonicalPostUrl(...)`.
     - Catch resolver exceptions and map them to a 400 Problem Details response (instead of allowing an unhandled throw).
     - If resolver returns a value, re-normalize inside a guarded `try/catch` so malformed resolver output cannot bubble into a runtime 500.
   - Return actionable detail for unresolved share links (same style used by `generation-jobs`), not generic server errors.

2. **Prevent uncaught throws from surfacing as raw platform 500**
   - Add a safe wrapper in `supabase/functions/generate-audio/index.ts` around the main request handler path.
   - Ensure unexpected exceptions are converted to a structured `problem(...)` response with `type`, `title`, `status`, `detail`, and `instance`.
   - Preserve current generation semantics and existing validation/authorization checks.

3. **Regression coverage for the failing edge path**
   - Update/add tests under `test/src/supabase/functions/**` to assert:
     - Share-link resolution guardrails are present in `generate-audio`.
     - Unhandled exceptions are mapped to Problem Details response flow (no raw Internal Server Error leakage).
   - Include the problematic token pattern (`/r/CrimsonDesert/s/e9RVCJOaNR`) in deterministic validation coverage.

4. **Empirical verification**
   - Run deterministic backend-path validation for the failing share-link canonicalization flow (direct invocation or equivalent deterministic harness).
   - Run repository validation commands after the fix:
     - `npm run --silent typecheck`
     - `npm test -- --runInBand`
     - `npm run --silent test:smoke`
