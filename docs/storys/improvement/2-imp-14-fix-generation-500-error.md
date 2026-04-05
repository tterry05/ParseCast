# IMP-14: Fix Internal Server Error in generate-audio Function

## Metadata
- Stage: Improvement Phase
- Epic: Backend & Generation Engine
- Priority: 0 (Critical)
- Story Type: Bug Fix
- Status: Pending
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
1. [ ] Check Supabase dashboard logs for recent 500 errors.
2. [ ] Reproduce the error locally using the Reddit URL from the logs: `/r/CrimsonDesert/s/e9RVCJOaNR`.
3. [ ] Debug the `generate-audio` flow, focusing on the Reddit extraction and Gemini call phases.
4. [ ] Apply fixes for stability (retries, timeouts, or normalization fixes).
5. [ ] Verify fix with local Edge Function invocation.

## Acceptance Criteria
- [ ] Generation no longer fails with 500 error for the identified Reddit URL.
- [ ] Error handling returns standardized Problem Details if a legitimate failure occurs.
- [ ] The Edge Function is verified to work correctly via direct testing.
