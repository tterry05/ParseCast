# FP-16: Investigate Reddit generation failure

## Metadata
- Stage: Final Phase
- Epic: Reliability & Diagnostics
- Priority: 1
- Story Type: Final Phase Execution
- Status: Ready
- Depends On: none

## User Story
As a user, I want the app to successfully generate audio from valid Reddit URLs, so that I can listen to the content I'm interested in.

## Scope and Intent
Investigate and fix the specific generation failure for input like `/s/lcVghEfmgc`. The current error is `Internal Server Error` (500) from the edge function.

## Implementation Contract

### Product Behavior
- Reddit URLs of the specified format are correctly parsed and processed.
- Helpful error message shown if the content cannot be extracted, instead of a generic 500.

### Technical Implementation
- Use Supabase CLI/Logs to debug the `generate-audio` or `generation-job` edge function.
- Check `reddit-url.ts` and `reddit-normalization.ts` in the client for parsing logic.
- Ensure the backend handles various Reddit URL shorteners and formats.

## Acceptance Criteria
1. Specified URL format works or provides a clear reason for failure.
2. Backend robustness for Reddit extraction is improved.
