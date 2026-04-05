# LP-04: Retire PostgreSQL Cron Schema and Jobs

## Metadata
- Stage: Launch Phase
- Epic: Backend Cleanup
- Priority: 1
- Story Type: Launch Execution
- Status: Ready
- Depends On: none

## User Story
As a maintainer, I want to retire the PostgreSQL cron schema and all scheduled jobs to simplify the system architecture.

## Scope
- Drop the `cron` schema and all scheduled jobs.
- Remove all related functions or triggers that interact with the `cron` schema.
- Audit the codebase for any remaining cron-related logic or configurations.

## Acceptance Criteria
- [ ] `cron` schema is dropped from the database.
- [ ] All scheduled jobs are removed.
- [ ] Codebase is clean of cron references.
- [ ] Database migrations are updated to reflect the removal.

## Live Session Logs
- (Pending)