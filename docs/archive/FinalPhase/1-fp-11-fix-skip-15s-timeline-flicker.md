# FP-11: Fix Skip 15s timeline flicker

## Metadata
- Stage: Final Phase
- Epic: UI/UX Bugfixes
- Priority: 1
- Story Type: Final Phase Execution
- Status: Ready
- Depends On: none

## User Story
As a user, I want the timeline seeker to update smoothly when I skip 15 seconds, so that I don't see the progress dot jump back to zero.

## Scope and Intent
Fix the UI flicker in the player's progress bar when using the Skip Forward/Backward buttons. The current state update causes the dot to jump to 0 before the next audio position update arrives.

## Implementation Contract

### Product Behavior
- Progress dot moves directly to the new position (or close to it) when skipping.
- No "jump to zero" visual artifact.

### Technical Implementation
- In the player component, optimistically update the local seeker state when skip buttons are pressed.
- Prevent the `playbackStatusUpdate` from resetting the UI if a skip was just initiated and the new position hasn't been confirmed yet.

## Acceptance Criteria
1. Skip buttons result in smooth timeline updates.
2. No flickering to 0% during the skip transition.
