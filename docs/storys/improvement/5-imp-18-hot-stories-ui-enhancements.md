# IMP-18: UI Enhancements for Hot Stories & Filters

## Metadata
- Stage: Improvement Phase
- Epic: UI/UX Polish & Feature Updates
- Priority: 2
- Story Type: Enhancement
- Status: Pending
- Depends On: none

## User Story
As a user, I want to see subreddit, voice, and generation mode on episode cards in Hot Stories so I can find content more easily.

## Scope
- **Episode Cards**: Show "Subreddit" and "Voice" labels on the episode cards in the `Hot Stories` feed.
- **Generation Mode**: Show if an episode is "Narration" or "Podcast" mode on the `Hot Stories` feed.
- **Filters**: Add filters to "More Filters" to allow users to search/filter by generation mode (Narration/Podcast).

## Implementation Steps
1. [ ] Update `HotStoriesEpisodeCard` (or equivalent) in `src/features/hot-stories` to include the new labels.
2. [ ] Redesign the card layout to accommodate the additional meta-info without cluttering.
3. [ ] Add "Narration" and "Podcast" toggles to the Search/Filter modal.
4. [ ] Ensure these filters are applied to the backend query or the local list.

## Acceptance Criteria
- [ ] Users see subreddit, voice, and mode at a glance on the hot stories page.
- [ ] Filtering by mode is verified and works.
- [ ] UI remains clean and consistent with the ParseCast design system.
