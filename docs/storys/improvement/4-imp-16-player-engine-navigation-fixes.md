# IMP-16: Player Engine Fixes & Now Playing UI Transition

## Metadata
- Stage: Improvement Phase
- Epic: Player Engine & Navigation
- Priority: 1
- Story Type: Bug Fix
- Status: Pending
- Depends On: none

## User Story
As a user, I want a smooth, reliable player experience where navigation is intuitive and only one episode plays at a time.

## Scope
- **Multi-audio Bug**: Fix the issue where hitting "next" causes both the previous and next episodes to play concurrently.
- **Navbar Overlap**: Fix the `Now Playing` view overlap with the bottom navbar when using the back button.
- **Transition Polish**: Solve the "page flicker" during transition from `Now Playing` back to the main app screen.
- **Player Actions**: Add "Download" (Premium required) and "Save to Playlist" (Auth required) buttons on the `Now Playing` screen. Hide if criteria are not met.

## Implementation Steps
1. [ ] Audit `audioSlice.ts` for multiple `Audio.Sound` instances; ensure previous sound is *unloaded* before new playback starts.
2. [ ] Redesign the navigation logic between `Now Playing` (modal) and the main tabs. Use `presentation: "modal"` and ensure the navbar is correctly handled.
3. [ ] Apply smooth `reanimated` or native modal transitions to eliminate flicker.
4. [ ] Implement conditional rendering for Download and Playlist actions based on user tier and auth status.

## Acceptance Criteria
- [ ] No multiple episodes play simultaneously when skipping/playing next.
- [ ] No visual overlap or flickering during navigation back from the player.
- [ ] UI is smooth and responsive on the `Now Playing` screen.
- [ ] Action buttons are correctly hidden/visible.
