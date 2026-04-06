# FP-12: Harden audio state management and sessions

## Metadata
- Stage: Final Phase
- Epic: Audio Engine & State
- Priority: 1
- Story Type: Final Phase Execution
- Status: Ready
- Depends On: none

## User Story
As a user, I want the app's audio state to be consistent across different screens and actions, so that I don't encounter multiple sessions or incorrect play/pause states.

## Scope and Intent
Address various audio state bugs reported: mini-player not reflecting playing state, "Now Playing" screen saying not playing when audio is active, and hitting play starting a new session instead of resuming.

## Implementation Contract

### Product Behavior
- Mini-player always correctly reflects the active playback state (Play/Pause/Title).
- Now Playing screen is always in sync with the global audio state.
- Hitting Play on an already loaded episode resumes playback instead of starting a new session.
- Next/Previous buttons work reliably without state corruption.

### Technical Implementation
- Refactor `useAudioStore` (Zustand) and its interaction with `expo-audio`.
- Ensure there is a single source of truth for the "active player" and "active status".
- Listen to `playbackStatusUpdate` globally and update the store reactively.

## Acceptance Criteria
1. Global state is in sync (Mini-player, Full Player, Card list).
2. Resuming playback is seamless.
3. No duplicate audio sessions when navigating.
