# LC-09: Fix sticky mini-player position above bottom tab bar

## Metadata

- Stage: LastChanges Phase
- Epic: Player Visual Reliability
- Priority: 2
- Story Type: Bug
- Status: Pending
- Depends On: LC-08

## User Story

As a listener, I want the mini-player to remain sticky directly above the bottom tab bar after navigating back from now playing so that controls stay accessible and aligned.

## Scope

Fix post-navigation layout calculations so mini-player placement is stable and does not overlap or drift onto the bottom tab bar. Ensure safe-area and Android tab offsets are consistently applied when entering and leaving full now-playing.

## Intended Files

- `src/components/ui/MiniPlayer.tsx`
- `app/(tabs)/_layout.tsx`
- `app/player.tsx`
- `test/src/components/ui/mini-player.test.tsx`
  _(Limit context to these files if possible)_

## Validation Checkpoint

- [x] Mini-player remains sticky above tab bar on every return path from now playing.
- [x] `npx jest --runInBand --runTestsByPath test\src\components\ui\mini-player.test.tsx`
- [x] Android manual check confirms no overlap with bottom navigation.

