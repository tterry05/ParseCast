# NN-09: Implement Account and Data Deletion

## Metadata
- Stage: Phase 3
- Epic: NoMoreScope
- Priority: 2
- Story Type: Feature
- Status: Pending
- Depends On: none

## User Story
As a user, I want the ability to delete my account or just my identifiable data for privacy reasons.

## Scope
- Create a `/delete` page on the website (`projects/parsecastweb`).
- Users must be signed in to access it.
- Option 1: Delete Account (completely remove user).
- Option 2: Delete Data (turn the user into an anonymous user, delete playlists, and wipe identifiable data in the database).

## Intended Files
- `projects/parsecastweb/src/app/...`
- `supabase/functions/...`
- `src/services/profile.service.ts`

## Validation Checkpoint
- [ ] Navigate to `/delete` on the website while logged in, execute a "Delete Data" action, and verify the user profile becomes anonymous and playlists are removed.
- [ ] Execute a "Delete Account" action with a test user and verify the user account and all associated data are completely removed from the database.