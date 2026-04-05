# LP-03: Remove Deprecated Weekly Collection Infrastructure

## Metadata
- Stage: Launch Phase
- Epic: Backend Cleanup
- Priority: 1
- Story Type: Launch Execution
- Status: Ready
- Depends On: none

## User Story
As a maintainer, I want to remove the orphaned weekly collection infrastructure to simplify the database schema and reduce technical debt.

## Scope
- Identify and remove all database objects related to:
  - `public.weekly_collections`
  - `public.weekly_collection_picks`
  - `public.weekly_hot_stories_current` (view)
- Remove all related triggers, functions, and row-level security (RLS) policies.
- Audit the codebase and remove any references to these tables in edge functions or client-side code.

## Acceptance Criteria
- [ ] Tables `weekly_collections`, `weekly_collection_picks`, and view `weekly_hot_stories_current` are dropped.
- [ ] Related database functions and triggers are removed.
- [ ] Codebase is searched for references and cleaned of these terms.
- [ ] Database migrations are updated to reflect the removal.

## Live Session Logs
- (Pending)