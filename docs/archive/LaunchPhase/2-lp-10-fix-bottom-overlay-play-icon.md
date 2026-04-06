# LP-10: Fix Player Bottom Overlay Play Icon Behavior

## Metadata
- Stage: Launch Phase
- Epic: UI/UX Polish
- Priority: 2
- Story Type: Launch Execution
- Status: Done
- Depends On: none

## User Story
As a listener, I want the play icon on the bottom overlay to start audio playback immediately without navigating me away from the current screen.

## Scope
- Update the behavior of the play icon on the mini player overlay at the bottom.
- Ensure it toggles play/pause state instead of navigating to the Now Playing screen.

## Acceptance Criteria
- [x] Tapping the play icon on the bottom overlay starts/pauses audio.
- [x] Navigation to the full Now Playing screen does not occur when tapping the play icon itself.

## Live Session Logs
- Completed: `MiniPlayer` play control uses `togglePlayback()` and calls `event.stopPropagation()` so tapping the icon no longer routes to `/player`.
- Completed: Added/verified focused coverage in `test/src/components/ui/mini-player.test.tsx` for play-toggle behavior and title-area navigation.
