# IMP-07: Extract GenerationOrchestrator to Supabase _shared

## Metadata
- Stage: Improvement Phase
- Epic: Backend Generation Engine Refactor
- Priority: 1
- Story Type: Refactoring
- Status: Completed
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
- [x] `GenerationEngine` is available in `_shared`.
- [x] It hides the complexity of coordinating multiple Supabase services.
- [x] It provides a single entry point for generating an episode.

## Implementation Plan (Session)

1. **Create shared GenerationEngine module**
   - Add `supabase/functions/_shared/generation-engine.ts`.
   - Implement a typed `GenerationEngine` class with a single `execute()` entrypoint.
   - Model execution stages as explicit typed steps: entitlement check, quota snapshot read, cache lookup, Gemini generation, audio post-processing, persistence, and quota commit.

2. **Define explicit contracts for integration lanes**
   - Add strict interfaces in `generation-engine.ts` for orchestration inputs/outputs and dependency hooks (`checkEntitlement`, `readQuotaSnapshot`, `lookupCache`, `persistEpisode`, `commitQuotaUsage`).
   - Keep Gemini generation bound to IMP-06 shared service by using `_shared/gemini.ts` types and default `callGeminiAudio` execution path.
   - Add stage-specific error wrappers so callers (IMP-08/IMP-09) can map failures to Problem Details without duplicating branch logic.

3. **Add orchestrator-focused unit tests**
   - Add `test/src/supabase/functions/_shared/generation-engine.test.ts`.
   - Verify ordered stage execution on cache miss and that persistence/quota commit only run after successful generation.
   - Verify cache-hit short-circuit behavior skips Gemini/persist/commit.
   - Verify entitlement denial short-circuits downstream stages.
   - Verify stage errors are surfaced as typed orchestration errors with the failing stage.

4. **Add lightweight integration guard tests**
   - Update `test/src/supabase/functions/generate-audio.security.test.ts` to assert the shared orchestrator module exists and exports the `GenerationEngine` entrypoint for upcoming IMP-08/IMP-09 adoption.

5. **Verification**
   - Run targeted tests for `_shared/generation-engine` and generate-audio security assertions.
   - Run repository verification commands (`typecheck`, full Jest, smoke test) to ensure extraction adds no regressions.
