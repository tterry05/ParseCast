# NN-03: Fix Audio Playback Overlap

## Metadata
- Stage: Phase 1
- Epic: NoMoreScope
- Priority: 1
- Story Type: Bug
- Status: Pending
- Depends On: none

## User Story
As a user, I want audio from the previous episode to stop playing when I start a new one, so that I don't hear two tracks at once.

## Scope
- Ensure that when a user navigates to a new episode or starts new audio, any currently playing audio track is immediately paused, stopped, and cleaned up.

## Intended Files
- `src/features/player/...`
- `src/store/audioSlice.ts`
- `src/services/audio.service.ts`

## Validation Checkpoint
- [ ] Play an episode, then immediately play another episode. Verify that only the second episode's audio is heard and the first one stops.