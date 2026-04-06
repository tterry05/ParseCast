# FP-26: Now Playing Dismiss Transition and Player Visual Consistency

## Metadata
- Stage: Final Phase
- Epic: UI/UX Polish
- Priority: 2
- Story Type: Final Phase Execution
- Status: Ready
- Depends On: none

## User Story
As a listener closing Now Playing, I want a smooth minimize transition and consistent playback visuals, so player navigation feels polished and predictable.

## Scope
- Implement a smooth close/minimize transition from full Now Playing to mini player.
- Ensure play/pause icon treatment stays consistent between full player and mini player.

## Implementation Contract
### Product Behavior
1. Back/close from Now Playing uses a smooth top-to-bottom minimize transition.
2. No flicker or layout jump appears during dismissal.
3. Playback control icon style/semantics are consistent across full and mini player.

### Technical Implementation
1. Use existing Expo Router/React Native animation primitives and current player route structure.
2. Preserve tab bar restoration behavior fixed in FP-09.
3. Keep interaction semantics unchanged (play icon still toggles playback, not navigation).

## Acceptance Criteria
1. Closing Now Playing produces a smooth minimize transition.
2. Transition no longer exhibits the previously reported flicker.
3. Mini/full player play controls are visually consistent.
4. Existing player interaction tests remain green (or are updated with equivalent coverage).

## QA Checklist
- Open/close Now Playing repeatedly; verify no flicker.
- Confirm minimized player appears correctly after close.
- Confirm play icon behavior remains correct on both surfaces.

## Dependencies
- None

## Out of Scope
- New navigation architecture.
- Reworking full player information layout.

## Definition of Done
- ACs met with targeted verification and updated tests as needed.
- SQL todo status updated to done/blocked.

