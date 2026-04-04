# FP-07: Fix Hot Stories JWT validation on load

## Metadata
- Stage: Final Phase
- Epic: UI/UX Bugfixes
- Priority: 1
- Story Type: Final Phase Execution
- Status: Ready
- Depends On: none

## User Story
As a mobile user, I want the Hot Stories feed to load correctly on the first attempt without JWT validation errors, so that I don't have to manually retry to see content.

## Scope and Intent
Address the race condition or session sync issue where the first request to fetch Hot Stories fails with "JWT validation failed" even if the user is authenticated (or anonymous with a valid device session).

## Implementation Contract

### Product Behavior
- App loads and successfully fetches Hot Stories on the first entry.
- No "unable to load stories" error toast or screen shown on cold start if connectivity is present.

### Technical Implementation
- Investigate `src/features/hot-stories/hooks/useHotStoriesFeed.ts` (or equivalent) and its interaction with `parsecast.service.ts`.
- Ensure `bootstrapSession` or auth state is fully resolved before the first API call to `hot_stories_refresh_run` or similar endpoints.
- Add a small retry jitter or wait-for-auth logic in the hook to prevent firing before the JWT is ready in the Supabase client.

## Acceptance Criteria
1. Hot Stories load on cold start without needing a manual retry.
2. Error logs no longer show JWT validation failures for the initial fetch.
