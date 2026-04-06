# LP-07: Fix Hot Stories JWT Validation Failure

## Metadata
- Stage: Launch Phase
- Epic: UI/UX Bugfixes
- Priority: 2
- Story Type: Launch Execution
- Status: Done
- Depends On: none

## User Story
As a mobile user, I want Hot Stories to load successfully on first app entry so I do not need to manually retry after a JWT validation race.

## Scope and Intent
- Prevent mount/focus Hot Stories fetches from firing before Supabase auth session state is ready.
- Add a bounded jittered retry path for first-load JWT validation failures.
- Keep behavior unchanged for manual refresh and non-auth failures.

## Acceptance Criteria
- [x] Hot Stories load on cold start without requiring manual retry when auth session initialization is slightly delayed.
- [x] Initial JWT validation race conditions are absorbed by auth-ready wait + bounded retry logic.
- [x] Regression coverage exists for auth-session wait and JWT first-attempt retry behavior.

## Live Session Logs
- Updated `src/features/hot-stories/hooks/useHotStoriesFeed.ts` to gate auto refetch behind Supabase session token readiness and add a single jittered retry when the first auto fetch returns JWT validation/authorization errors.
- Added targeted regression tests in `test/src/features/hot-stories/useHotStoriesFeed.test.ts` for auth-session wait and JWT-first-attempt retry behavior.
