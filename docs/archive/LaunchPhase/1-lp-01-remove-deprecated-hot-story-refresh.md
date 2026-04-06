# LP-01: Remove Deprecated Hot Story Refresh Infrastructure

## Metadata
- Stage: Launch Phase
- Epic: Backend Cleanup
- Priority: 1
- Story Type: Launch Execution
- Status: Done
- Depends On: none

## User Story
As a maintainer, I want to remove the orphaned hot story refresh infrastructure to simplify the database schema and reduce technical debt.

## Scope
- Identify and remove all database objects related to:
  - `public.hot_story_refresh_state`
  - `public.hot_story_refresh_transitions`
  - `public.hot_story_refresh_events`
- Remove all related triggers, functions, and row-level security (RLS) policies.
- Audit the codebase and remove any references to these tables in edge functions or client-side code.

## Acceptance Criteria
- [x] Tables `hot_story_refresh_state`, `hot_story_refresh_transitions`, and `hot_story_refresh_events` are dropped.
- [x] Related database functions and triggers are removed.
- [x] Codebase is searched for references and cleaned of these terms.
- [x] Database migrations are updated to reflect the removal.

## Live Session Logs
- Completed: Added migration `20260407103000_lp01_remove_deprecated_hot_story_refresh_infrastructure.sql` to drop refresh tables, related policies/trigger, scheduler jobs, and refresh RPC functions.
- Completed: Removed stale `hot_story_refresh_*` table and `hot_stories_*refresh*` function types from `src/types/supabase.generated.ts`.
