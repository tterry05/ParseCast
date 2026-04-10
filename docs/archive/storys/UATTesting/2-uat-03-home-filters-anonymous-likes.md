# UAT-03: Restore Home Filters and Anonymous Like Gating

## Metadata

- Stage: Phase 2
- Epic: UATTesting
- Priority: 3
- Story Type: Bug
- Status: Pending
- Depends On: none

## User Story

As a listener browsing the home feed, I want the filter toggle to reveal working controls and I want likes disabled until I sign in so the feed behaves predictably.

## Scope

- Make the `Show Filters` toggle expand an actual filter panel instead of switching a no-op state.
- Wire the visible filter controls back into the hot-stories feed state so the selected filters affect the list.
- Disable or no-op the like action for anonymous users so pressing like does not optimistically flip and then revert.
- Keep the home feed button labels and pressable content visible and readable after the recent UI cleanup.
- Preserve the existing search loading and feed refresh behavior.

## Intended Files

- `app/(tabs)/index.tsx`
- `src/features/hot-stories/hooks/useHotStoriesFeed.ts`
- `src/features/hot-stories/filters.ts`
- `test/src/app/anon-like-button-feedback.test.tsx`
- `test/src/app/nn-06-search-loading.test.tsx`
- `test/src/app/hot-this-week-card-polish.test.tsx`
  _(Limit context to these files if possible)_

## Validation Checkpoint

- [ ] Run the home-feed Jest coverage that exercises filters, search loading, and anonymous like behavior.
- [ ] Run the repo typecheck and confirm the filter toggle changes visible UI state instead of doing nothing.

