# FP-13: Fix play counter increment logic

## Metadata
- Stage: Final Phase
- Epic: Analytics & Business Logic
- Priority: 1
- Story Type: Final Phase Execution
- Status: Ready
- Depends On: none

## User Story
As a content creator/owner, I want episode plays to be counted accurately, even for anonymous users, so that I have a true view of engagement.

## Scope and Intent
Fix the issue where episode "plays" are not increasing in the database. Ensure both authenticated and anonymous users trigger the play count increment when an episode is listened to.

## Implementation Contract

### Product Behavior
- Episode "plays" counter increases by 1 when a user starts listening.
- Anonymous plays are tracked and persisted in the database.

### Technical Implementation
- Verify `supabase/functions/record-play` edge function.
- Check `ProfileService` and `ParseCastService` in the client for where `record_play` is called.
- Ensure the Supabase client used for anonymous users has permission to call the `record_play` RPC or that the RPC handles anonymous device IDs.

## Acceptance Criteria
1. Play count increases in `episodes` table for both auth and anon users.
2. Verified through logs that `record-play` is successfully triggered.
