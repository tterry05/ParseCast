# LP-19: Consolidate Generation into Single Edge Function

## Metadata
- Stage: Launch Phase
- Epic: Episode Generation Redesign
- Priority: 4
- Story Type: Launch Execution
- Status: Ready
- Depends On: LP-18

## User Story
As a developer, I want a simplified generation pipeline contained in a single edge function to improve reliability and maintainability.

## Scope
- Create/Refactor a single edge function to handle the entire generation lifecycle.
- Lifecycle: Receive request -> Create 'in-progress' record -> Run Gemini extraction/processing -> Run TTS -> Update record with final audio URL and metadata.
- Remove old, complex generation logic and redundant functions.

## Acceptance Criteria
- [x] Generation is handled by a single, consolidated edge function.
- [x] The entire process (Gemini -> TTS -> DB Update) completes reliably.

## Live Session Logs
- Completed: `generation-jobs` now executes generation by calling the reusable `generate-audio` handler directly in-process (no cross-edge HTTP hop), preserving the queue lifecycle in a single orchestrator path.
- Completed: Removed redundant `user_library` upsert in `generation-jobs` because `generate-audio` already owns that post-processing step, preventing duplicate writes from flipping successful jobs to failed.
- Completed: Added regression assertions for the consolidated handler wiring and guarded `generate-audio` runtime registration to `import.meta.main` for safe handler reuse.
