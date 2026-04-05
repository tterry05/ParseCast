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
- [ ] Generation is handled by a single, consolidated edge function.
- [ ] The entire process (Gemini -> TTS -> DB Update) completes reliably.

## Live Session Logs
- (Pending)