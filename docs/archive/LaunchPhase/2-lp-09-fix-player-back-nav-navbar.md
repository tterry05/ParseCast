# LP-09: Fix Now Playing Back Navigation Navbar Bug

## Metadata
- Stage: Launch Phase
- Epic: Bug Fix
- Priority: 2
- Story Type: Launch Execution
- Status: Done
- Depends On: none

## User Story
As a listener closing the Now Playing screen, I want the bottom navigation bar to remain visible, so I can continue browsing the app.

## Scope
- Fix the navigation bug where hitting the back button from the Now Playing screen causes the bottom navbar to disappear.
- Ensure the player overlay remains at the bottom of the screen correctly.

## Acceptance Criteria
- [x] Navigating back from Now Playing correctly restores the bottom navigation bar.
- [x] Now playing overlay remains visible at the bottom.

## Live Session Logs
- Completed: Player dismiss actions now close modal stacks safely with `dismiss()` and fallback navigation to `/(tabs)` when no history exists.
- Completed: Mini-player overlay now respects safe-area bottom inset while staying above the tab bar.
- Completed: Added focused tests for player close fallback behavior and mini-player bottom offset positioning.
