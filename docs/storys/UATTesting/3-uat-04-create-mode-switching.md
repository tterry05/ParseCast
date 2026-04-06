# UAT-04: Restore Create Mode Switching

## Metadata

- Stage: Phase 3
- Epic: UATTesting
- Priority: 4
- Story Type: Bug
- Status: Pending
- Depends On: none

## User Story

As a creator, I want the narration/podcast toggle to visibly change the create screen so I know what mode I am about to queue.

## Scope

- Make the narration/podcast toggle update more than a silent local state value.
- Show mode-specific controls or copy so switching modes is obvious and meaningful.
- Keep the queued request payload aligned with the selected generation mode and voice choices.
- Fix button text/content rendering issues on this screen if any labels were affected by the recent cleanup.
- Preserve the current generation submission flow and cache behavior.

## Intended Files

- `app/(tabs)/create.tsx`
- `src/features/generation/hooks/useGenerateAudio.ts`
- `test/src/app/create-mode-switching.test.tsx`
  _(Limit context to these files if possible)_

## Validation Checkpoint

- [ ] Add or run a targeted create-screen test that proves narration/podcast mode changes visible UI state and request payloads.
- [ ] Run the repo typecheck and confirm the create screen still queues generations after the UI update.

