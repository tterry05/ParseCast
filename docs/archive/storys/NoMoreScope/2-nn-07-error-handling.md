# NN-07: Improve Client-Side Error Handling

## Metadata
- Stage: Phase 2
- Epic: NoMoreScope
- Priority: 2
- Story Type: Refactoring
- Status: Pending
- Depends On: none

## User Story
As a user, I want friendly and actionable error messages instead of raw system alerts, and the ability to retry failed generations easily.

## Scope
- Review all client-side error handling to ensure it is user-friendly.
- Specifically address the Reddit 403 error (and other generation/edge function errors) during episode generation: replace the raw system alert with a friendly, styled UI component or toast notification.
- Implement a retry mechanism for generation errors: if an error occurs, present it to the user and allow them to retry exactly one time.
- If the retry fails, inform the user that it cannot be processed and provide a call-to-action to "Report Issue" (linking to the feature built in NN-10).

## Intended Files
- `src/features/generation/...`
- `src/components/ui/...`
- `src/utils/...`

## Validation Checkpoint
- [ ] Trigger a Reddit 403 error during generation and verify a user-friendly error message is displayed in the UI instead of a raw system alert.
- [ ] Trigger a generation edge function error, verify the UI allows one retry, and upon a second failure, prompts the user to "Report Issue".