# IMP-19: UI Cleanup (Create Screen, Voice Badges, Podcast Label)

## Metadata
- Stage: Improvement Phase
- Epic: UI/UX Polish & Feature Updates
- Priority: 2
- Story Type: Cleanup
- Status: Pending
- Depends On: none

## User Story
As a user, I want a polished UI where badges don't overlap and screens are clear of irrelevant content.

## Scope
- **Create Screen**: Remove the "Now Playing" card from the `Create` screen.
- **Voice Badges**: Fix badge overlap for long voice names on the `Voice Settings` screen.
- **Podcast Label**: Add "(Experimental)" label to the Podcast mode selection.

## Implementation Steps
1. [ ] Remove `NowPlayingCard` or related component from `src/features/generation/screens/CreateScreen`.
2. [ ] Redesign the `VoiceItem` layout to use flex or wrapping for badges with long names.
3. [ ] Add `(Experimental)` text to the Podcast mode toggle/card in the `Generation` feature.

## Acceptance Criteria
- [ ] `Create` screen is cleaner and more focused.
- [ ] `Voice Settings` screen handles long names gracefully without overlap.
- [ ] Users understand Podcast mode is experimental.
- [ ] UI is polished and professional.
