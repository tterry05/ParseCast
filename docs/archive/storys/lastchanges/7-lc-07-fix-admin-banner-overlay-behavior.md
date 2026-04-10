# LC-07: Make admin banner a top overlay popup in app

## Metadata

- Stage: LastChanges Phase
- Epic: Mobile UX Stability
- Priority: 2
- Story Type: Bug
- Status: Pending
- Depends On: LC-04

## User Story

As a user, I want the admin banner to appear as a dismissible top overlay so that it does not push the app layout down or cause inconsistent rendering.

## Scope

Refactor banner rendering so it behaves like an overlay/popup at the top of the screen with proper z-index layering above content, not as an in-flow layout block. Keep dismiss behavior deterministic and ensure screen content does not jump when banner appears/disappears. Verify behavior across tabs and modal/screen transitions.

## Intended Files

- `src/components/ui/AppBanner.tsx`
- `app/_layout.tsx`
- `app/(tabs)/_layout.tsx`
- `test/src/components/ui/app-banner.test.tsx`
  _(Limit context to these files if possible)_

## Validation Checkpoint

- [x] Banner no longer changes page layout height; it overlays at top and dismisses cleanly.
- [x] `npx jest --runInBand --runTestsByPath test\src\components\ui\app-banner.test.tsx`
- [x] Mobile verification confirms no clipping/overlap regressions on Android.

