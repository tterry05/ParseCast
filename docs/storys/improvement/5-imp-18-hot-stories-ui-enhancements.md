# IMP-18: UI Enhancements for Hot Stories & Filters

## Metadata
- Stage: Improvement Phase
- Epic: UI/UX Polish & Feature Updates
- Priority: 2
- Story Type: Enhancement
- Status: COMPLETE ✅
- Depends On: none

## User Story
As a user, I want to see subreddit, voice, and generation mode on episode cards in Hot Stories so I can find content more easily.

## Scope
- **Episode Cards**: Show subreddit and voice metadata on cards in the `Hot Stories` feed. ✅
- **Generation Mode**: Show whether an episode is `Narration` or `Podcast` on each hot story card. ✅
- **Filters**: Add generation mode filters (`All Modes`, `Narration`, `Podcast`) in `More Filters`. ✅

## Implementation Steps
1. [x] Update the hot stories card rendering in `app/(tabs)/index.tsx` to surface subreddit/voice/mode metadata.
2. [x] Polish metadata row styling to keep cards compact and readable.
3. [x] Add mode toggles in the expanded `More Filters` section.
4. [x] Apply mode filters through local filtering (`filterHotStoryCards`) used by the feed.

## Acceptance Criteria
- [x] Users see subreddit, voice, and mode at a glance on the hot stories page.
- [x] Filtering by mode is verified and works.
- [x] UI remains clean and consistent with the ParseCast design system.

## Implementation Notes
- `app/(tabs)/index.tsx`
  - Renders card metadata row with subreddit, optional voice, and mode label (`🎙️ Narration` / `🎧 Podcast`).
  - Adds `Generation Mode` chip filters in `More Filters`.
  - Applies selected mode to `filteredCards` via `filterHotStoryCards(cards, filters)`.
- `src/features/hot-stories/filters.ts`
  - Defines `HotStoriesGenerationModeFilter` and enforces mode filtering in `filterHotStoryCards`.

## Verification
- `test/src/features/hot-stories/hot-stories-generation-mode-filter.test.ts`
  - Covers narration/podcast/all filtering and mixed-filter combinations.
- `test/src/app/hot-this-week-card-polish.test.tsx`
  - Verifies card metadata includes subreddit, voice, and narration mode label.
- `npm run --silent typecheck`
  - Passes for IMP-18 touched files after strict typing cleanup.
