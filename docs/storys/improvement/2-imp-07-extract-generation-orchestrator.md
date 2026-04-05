# IMP-07: Extract GenerationOrchestrator to Supabase _shared

## Metadata
- Stage: Improvement Phase
- Epic: Backend Generation Engine Refactor
- Priority: 1
- Story Type: Refactoring
- Status: Pending
- Depends On: IMP-06

## User Story
As a backend developer, I want to extract the cross-functional orchestration of audio generation (entitlements, quotas, AI, persistence) into a shared module.

## Scope
- Create `supabase/functions/_shared/generation-engine.ts`.
- Implement a `GenerationEngine` class or functional orchestrator.
- Encapsulate the high-level workflow:
  1. Entitlement check.
  2. Quota check.
  3. Cache lookup.
  4. AI Generation (using `GeminiService`).
  5. Audio post-processing.
  6. Persistence (Storage + Database).
  7. Final quota commitment.

## Acceptance Criteria
- [ ] `GenerationEngine` is available in `_shared`.
- [ ] It hides the complexity of coordinating multiple Supabase services.
- [ ] It provides a single entry point for generating an episode.
