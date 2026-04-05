# LP-06: Fix Premium Like Popup Fullscreen Bleed

## Metadata
- Stage: Launch Phase
- Epic: UI/UX Polish
- Priority: 2
- Story Type: Launch Execution
- Status: Done
- Depends On: none

## User Story
As a free user encountering the Parsecast Premium popup after liking, I want the popup to take up the entire screen without the top bleeding into the previous page, for a polished experience.

## Scope
- Fix the layout/styling of the Premium subscription popup triggered by the like action.
- Ensure it covers the full screen correctly without transparency or bleeding at the top edge.

## Acceptance Criteria
- [x] The Premium popup takes up the full screen height and width.
- [x] The top of the popup does not bleed into the underlying screen content.

## Live Session Logs
- Updated paywall route options in `app/_layout.tsx` and `app/(modals)/paywall.tsx` from `formSheet` to `fullScreenModal` and disabled the native header to enforce true edge-to-edge coverage.
- Added `test/src/app/paywall-modal-presentation.test.tsx` to lock the full-screen presentation configuration and prevent regressions.
