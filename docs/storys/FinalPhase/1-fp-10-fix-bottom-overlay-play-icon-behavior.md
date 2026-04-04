# FP-10: Fix Player bottom overlay play icon behavior

## Metadata
- Stage: Final Phase
- Epic: UI/UX Bugfixes
- Priority: 1
- Story Type: Final Phase Execution
- Status: Ready
- Depends On: none

## User Story
As a user, I want the play icon on the bottom overlay to toggle playback directly, so that I don't have to open the full player screen every time.

## Scope and Intent
Change the behavior of the play/pause icon in the mini-player (bottom overlay). Currently, it might be opening the player screen; it should toggle audio state instead.

## Implementation Contract

### Product Behavior
- Tapping the Play/Pause icon in the mini-player toggles audio.
- Tapping the rest of the mini-player area still opens the full-screen player.

### Technical Implementation
- Update the mini-player component (likely in `app/(tabs)/_layout.tsx` or a shared UI component).
- Ensure the Play/Pause icon has its own `Pressable` with `onPress` that calls `togglePlayback` from `useAudioStore`.
- Stop event propagation to the parent "open player" container.

## Acceptance Criteria
1. Play icon toggles audio without navigating.
2. Clicking the overlay title still opens the player.
