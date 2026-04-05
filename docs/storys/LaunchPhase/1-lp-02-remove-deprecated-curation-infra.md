# LP-02: Remove Deprecated Curation Infrastructure

## Metadata
- Stage: Launch Phase
- Epic: Backend Cleanup
- Priority: 1
- Story Type: Launch Execution
- Status: Ready
- Depends On: none

## User Story
As a maintainer, I want to remove the orphaned curation infrastructure to simplify the database schema and reduce technical debt.

## Scope
- Identify and remove all database objects related to:
  - `public.curation_runs`
  - `public.curation_sources`
  - `public.curation_candidates`
- Remove all related triggers, functions, and row-level security (RLS) policies.
- Audit the codebase and remove any references to these tables in edge functions or client-side code.

## Acceptance Criteria
- [ ] Tables `curation_runs`, `curation_sources`, and `curation_candidates` are dropped.
- [ ] Related database functions and triggers are removed.
- [ ] Codebase is searched for references and cleaned of these terms.
- [ ] Database migrations are updated to reflect the removal.

## Live Session Logs
- (Pending)