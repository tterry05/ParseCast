# FP-24: UI Polish for Likes and Hot-Week Header Controls

## Metadata
- Stage: Final Phase
- Epic: UI/UX Polish
- Priority: 2
- Story Type: Final Phase Execution
- Status: Ready
- Depends On: none

## User Story
As a user browsing Hot this week, I want likes to feel immediate and header controls to be clear, so the feed feels responsive and easy to understand.

## Scope
- Implement optimistic UI behavior for Like actions (immediate visual toggle, rollback on failure).
- Remove the confusing "podcast mode" button from the Hot this week screen/header.

## Implementation Contract
### Product Behavior
1. Tapping Like updates the UI immediately.
2. If the request fails, the UI reverts and users get existing error feedback.
3. The Hot this week header no longer shows the podcast mode button.

### Technical Implementation
1. Keep mutation/state updates scoped to existing Home/Hot Stories surfaces.
2. Reuse existing like service/mutation paths; do not fork backend contracts.
3. Preserve anonymous-user prompt behavior introduced in FP-08.

## Acceptance Criteria
1. Like state updates optimistically on tap and rolls back on error.
2. No duplicate server mutations are introduced by optimistic updates.
3. Podcast mode button is removed from Hot this week UI.
4. Existing navigation and auth CTA behavior remain unchanged.

## QA Checklist
- Like toggles instantly on success path.
- Forced-like failure reverts state and surfaces error.
- Hot this week header has no podcast mode button.

## Dependencies
- None

## Out of Scope
- Backend changes to like APIs.
- Player transition changes.

## Definition of Done
- ACs met with targeted tests updated/added.
- SQL todo status updated to done/blocked with validation evidence.

