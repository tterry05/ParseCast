# LC-08: Fix now playing icon rendering on screen and mini navbar

## Metadata

- Stage: LastChanges Phase
- Epic: Player Visual Reliability
- Priority: 2
- Story Type: Bug
- Status: Pending
- Depends On: none

## User Story

As a listener, I want playback icons to render correctly in now playing and in the bottom mini-player so that controls are visually reliable.

## Scope

Audit icon sources, conditional rendering, and state transitions in now-playing surfaces. Fix missing/incorrect icon states for play/pause and related controls in both full player and mini-player contexts, including return navigation from player back to tabs.

## Intended Files

- `app/player.tsx`
- `src/components/ui/MiniPlayer.tsx`
- `src/features/player/hooks/usePlayer.ts`
- `test/src/app/player.imp-16-fixes.test.tsx`
- `test/src/components/ui/mini-player.test.tsx`
  _(Limit context to these files if possible)_

## Validation Checkpoint

- [x] Icons render correctly for idle, loading, playing, paused, and error states.
- [x] `npx jest --runInBand --runTestsByPath test\src\app\player.imp-16-fixes.test.tsx`
- [x] `npx jest --runInBand --runTestsByPath test\src\components\ui\mini-player.test.tsx`

