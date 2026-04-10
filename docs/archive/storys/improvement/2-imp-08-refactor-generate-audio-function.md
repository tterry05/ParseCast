# IMP-08: Refactor GenerateAudio to use GenerationEngine

## Metadata
- Stage: Improvement Phase
- Epic: Backend Generation Engine Refactor
- Priority: 2
- Story Type: Refactoring
- Status: Done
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
- [x] `generate-audio` function is reduced to < 200 lines.
- [x] Functional parity is maintained (all generation tests pass).
- [x] Error reporting remains detailed (using Problem Details).

## Implementation Plan (IMP-08 Session)
1. **Split handler entrypoint from orchestration**
   - Keep `supabase/functions/generate-audio/index.ts` as a thin runtime wrapper only:
     - import/re-export `handleGenerateAudioRequest`
     - register `serveWithSentry`
   - Move request parsing + execution flow to `supabase/functions/generate-audio/handler.ts`.

2. **Adopt `GenerationEngine` for core generation flow**
   - In `handler.ts`, import `GenerationEngine` and `GenerationEngineError` from `_shared/generation-engine.ts`.
   - Build a typed execution context from current request/auth/config state.
   - Replace in-function orchestration branches with `engine.execute(...)` and dependency callbacks for:
     - entitlement check
     - quota snapshot read
     - cache lookup + cache-hit side effects
     - persistence (storage upload + episodes insert/collision recovery)
     - quota/event commit stage

3. **Preserve existing behavior and error contracts**
   - Keep existing validation, auth/device handling, cache selection semantics, model allowlist checks, and Problem Details payload shapes.
   - Map `GenerationEngineError.stage` to existing generate-audio Problem Details types/statuses.
   - Ensure cache-hit paths do not consume generation entitlement.

4. **Update regression/security tests for new architecture**
   - Update `test/src/supabase/functions/generate-audio.security.test.ts` to assert:
     - thin `index.ts` wrapper and runtime registration gate
     - `handler.ts` uses `GenerationEngine.execute(...)`
     - existing guardrails remain (voice validation, zod payload validation, share-link safeguards, unhandled exception mapping)
   - Keep `generation-jobs` integration expectations intact (`handleGenerateAudioRequest` import path unchanged).

5. **Verification**
   - Run targeted tests for `_shared/generation-engine`, `generate-audio.security`, and `generation-jobs.security`.
   - Run repo validation commands: `npm run --silent typecheck`, `npm test -- --runInBand`, `npm run --silent test:smoke`.
