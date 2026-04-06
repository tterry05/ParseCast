# FP-09: Fix Player back button navigation

## Metadata
- Stage: Final Phase
- Epic: UI/UX Bugfixes
- Priority: 1
- Story Type: Final Phase Execution
- Status: Ready
- Depends On: none

## User Story
As a user, I want the bottom navbar to remain visible when I navigate back from the Now Playing screen, so that I can continue browsing the app.

## Scope and Intent
Fix the navigation bug where hitting the back button on the Now Playing screen causes the bottom tab bar to disappear, leaving the app in a broken state.

## Implementation Contract

### Product Behavior
- Navigating back from the full-screen player restores the tab bar and the previously active tab.
- The "Now Playing" mini-overlay remains visible at the bottom of the tab screen if audio is still active.

### Technical Implementation
- Investigate `app/player.tsx` and its navigation config.
- Ensure the player is treated as a modal or a nested route that doesn't clear the parent tab navigation state.
- Check `app/(tabs)/_layout.tsx` for visibility conditions of the tab bar.

## Acceptance Criteria
1. Back from player -> Tabs are visible.
2. No manual app restart required to recover navigation.
