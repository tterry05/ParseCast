# IMP-08: Refactor GenerateAudio to use GenerationEngine

## Metadata
- Stage: Improvement Phase
- Epic: Backend Generation Engine Refactor
- Priority: 2
- Story Type: Refactoring
- Status: Pending
- Depends On: IMP-07

## User Story
As a backend developer, I want to reduce the complexity of the `generate-audio` Edge Function by delegating the core logic to the `GenerationEngine`.

## Scope
- Refactor `supabase/functions/generate-audio/index.ts`.
- Remove the 2,000+ lines of redundant orchestration logic.
- Replace with a thin wrapper that:
  - Parses the HTTP request.
  - Calls `GenerationEngine.execute()`.
  - Maps the result to an HTTP response (Success/Problem Details).

## Acceptance Criteria
- [ ] `generate-audio` function is reduced to < 200 lines.
- [ ] Functional parity is maintained (all generation tests pass).
- [ ] Error reporting remains detailed (using Problem Details).
