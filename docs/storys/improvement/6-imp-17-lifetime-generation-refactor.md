# IMP-17: Character Quota to Lifetime Generation Refactor

## Metadata
- Stage: Improvement Phase
- Epic: Business Logic Alignment
- Priority: 1
- Story Type: Refactoring
- Status: Pending
- Depends On: none

## User Story
As a user, I don't want to see messages about "0 characters left" or ad-unlocks for podcast mode; I want a clear "Lifetime Generations" model that is easy to understand.

## Scope
- **Remove Character Logic**: Delete all UI elements and backend checks referring to "character counts" or "character limits".
- **Lifetime Generations**: Implement a model where users get a set number of lifetime generations upon app start/sign-up.
- **Remove Ad-Unlocks**: Remove the "Watch a video to add +5000 characters" and "Unlock podcast mode by watching an ad" logic.
- **Podcast Mode**: Mark Podcast mode as an "experimental" feature with a clear label.

## Implementation Steps
1. [ ] Remove character count logic from `src/features/monetization` and the `userSlice`.
2. [ ] Redesign the quota status display (if any) to show "Remaining Generations" rather than characters.
3. [ ] Update `generate-audio` Edge Function to remove ad-unlock check for Podcast mode.
4. [ ] Add `(Experimental)` tag next to "Podcast Mode" in the generation UI.

## Acceptance Criteria
- [ ] No mention of "characters" remains in the app UI.
- [ ] Podcast mode is accessible to eligible users without watching an ad.
- [ ] User experience is simplified and more focused on generations.
