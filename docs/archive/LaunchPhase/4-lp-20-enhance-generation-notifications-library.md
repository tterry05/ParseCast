# LP-20: Enhance Generation Notifications and Library Sync

## Metadata
- Stage: Launch Phase
- Epic: Episode Generation Redesign
- Priority: 4
- Story Type: Launch Execution
- Status: Ready
- Depends On: LP-19

## User Story
As a user, I want to be notified when my generated episode is ready, so I can start listening immediately.

## Scope
- Implement a notification mechanism (e.g., push notification or in-app alert) that triggers when the generation edge function completes.
- Ensure the library automatically syncs or provides a "refresh" state when a generation finishes.

## Acceptance Criteria
- [x] Users receive an alert when generation is finished.
- [x] The generated episode is immediately playable from the library.

## Live Session Logs
- Completed: Home generation polling now differentiates first-load hydration from newly observed terminal jobs, so users get in-app "Episode ready" / failure alerts even when a job finishes between polling cycles.
- Completed: Library Episodes tab now auto-refreshes every 10 seconds while pending jobs are present and surfaces an explicit refresh-state hint, so completed generations land in the playable list without manual reloads.
- Completed: Added regression coverage in `test/src/app/paywall-route-triggers.test.tsx` and `test/src/app/library.deletion.test.tsx` for notification and auto-sync behavior.
