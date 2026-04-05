# LP-04: Retire PostgreSQL Cron Schema and Jobs

## Metadata
- Stage: Launch Phase
- Epic: Backend Cleanup
- Priority: 1
- Story Type: Launch Execution
- Status: Done
- Depends On: none

## User Story
As a maintainer, I want to retire the PostgreSQL cron schema and all scheduled jobs to simplify the system architecture.

## Scope
- Drop the `cron` schema and all scheduled jobs.
- Remove all related functions or triggers that interact with the `cron` schema.
- Audit the codebase for any remaining cron-related logic or configurations.

## Acceptance Criteria
- [x] `cron` schema is dropped from the database.
- [x] All scheduled jobs are removed.
- [x] Codebase is clean of cron references.
- [x] Database migrations are updated to reflect the removal.

## Live Session Logs
- Added migration `20260407113000_retire_postgres_cron_schema_and_jobs.sql` to drop `hot_stories_scheduler_tick`, `pg_cron`, and the `cron` schema.
- Removed pg_cron scheduling/bootstrap logic from `20260327113000_hot_stories_automation_and_degraded_mode.sql` so new environments never create cron jobs.
- Updated generated Supabase types to remove `hot_stories_scheduler_tick` RPC.
