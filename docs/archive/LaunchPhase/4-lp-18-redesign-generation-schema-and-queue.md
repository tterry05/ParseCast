# LP-18: Redesign Generation Schema and Queue

## Metadata

- Stage: Launch Phase
- Epic: Episode Generation Redesign
- Priority: 4
- Story Type: Launch Execution
- Status: Ready
- Depends On: 1-lp-01..1-lp-04

## User Story

As a user, I want a robust and transparent episode generation process that allows me to see my in-progress generations in my library.

## Scope

- Redesign the generation process to be queue-based.
- Update the `episodes` table or create a `generation_jobs` table to track an "in-progress" state for new generations.
- Ensure the client can see these pending episodes in the user's library.
- The goal of this is to consolidate our schema around generations and episodes.

## Acceptance Criteria

- [x] New generation requests create a record in a "pending/in-progress" state.
- [x] User library displays pending generations to the user.

## Live Session Logs

- Completed: Added migration `20260405183000_lp18_generation_job_pending_states.sql` to migrate queue statuses from `queued/running` to `pending/in_progress` and enforce the new status constraint/default.
- Completed: Updated `supabase/functions/generation-jobs` and shared client/server types to use the `pending` -> `in_progress` lifecycle.
- Completed: Library data flow now fetches active generation jobs and the Library Episodes tab renders a queue section so users can see in-progress generations before they are playable.
