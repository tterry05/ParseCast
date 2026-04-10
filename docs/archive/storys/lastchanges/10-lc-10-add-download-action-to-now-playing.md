# LC-10: Add episode download action on now playing screen

## Metadata

- Stage: LastChanges Phase
- Epic: Player and Library Workflow
- Priority: 2
- Story Type: Feature
- Status: Pending
- Depends On: LC-08

## User Story

As a listener, I want to download an episode directly from now playing so that I can save content offline without leaving playback context.

## Scope

Add a dedicated download action to now-playing UI and wire it into existing download services/state with proper progress, disabled states, and success/error feedback. Ensure duplicate download attempts are handled idempotently and UI reflects current download status.

## Intended Files

- `app/player.tsx`
- `src/services/downloads/download.service.ts`
- `src/services/download-cache.service.ts`
- `src/features/library/hooks/useLibrary.ts`
- `test/src/app/player.save-to-playlist.test.tsx`
  _(Limit context to these files if possible)_

## Validation Checkpoint

- [x] Download action is visible, tappable, and stateful on now-playing screen.
- [x] Episode download appears in library/download list and survives app restart.
- [x] `npx jest --runInBand --runTestsByPath test\src\app\player.save-to-playlist.test.tsx`

