# NN-04: Fix Voice Selection Default Bug

## Metadata
- Stage: Phase 1
- Epic: NoMoreScope
- Priority: 2
- Story Type: Bug
- Status: Pending
- Depends On: none

## User Story
As a user, I want the default voice setting configured by the admin to actually reflect in the app.

## Scope
- The mobile app currently defaults to "Puck" as the voice, overriding the admin configuration unless an invalid voice is set (which makes it default back).
- Ensure that the new voices (laomedeia, leda, pulcherrima, zephyr) are selectable in the app.
- Ensure the app correctly fetches and applies the admin-configured default voice on load instead of hardcoding or incorrectly falling back to Puck.

## Intended Files
- `src/config/client-toggles.ts` (or similar config)
- `src/features/generation/...`
- `src/store/systemSlice.ts`
- `projects/parsecastweb/src/...`

## Validation Checkpoint
- [ ] Set a default voice in the admin configuration that is not "Puck".
- [ ] Open the mobile app and verify the default voice matches the admin configuration.