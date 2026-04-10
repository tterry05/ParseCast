# IMP-09: Refactor GenerationJobs to use GenerationEngine

## Metadata
- Stage: Improvement Phase
- Epic: Backend Generation Engine Refactor
- Priority: 2
- Story Type: Refactoring
- Status: Completed
- Depends On: IMP-07

## User Story
As a backend developer, I want the `generation-jobs` (async queue) to use the same `GenerationEngine` as the synchronous flow.

## Scope
- Refactor `supabase/functions/generation-jobs/index.ts`.
- Instead of manually reimplementing generation logic or calling `generate-audio` via HTTP, invoke `GenerationEngine.execute()` directly.
- Ensure consistent entitlement and quota application between sync and async flows.

## Acceptance Criteria
- [x] `generation-jobs` uses the centralized `GenerationEngine`.
- [x] Async generation results match synchronous results perfectly.
- [x] Technical debt in `generation-jobs` is eliminated.

## Implementation Plan (IMP-09 Session)

1. **Replace queue worker handoff in `generation-jobs`**
   - File: `supabase/functions/generation-jobs/index.ts`
   - Remove the in-process `handleGenerateAudioRequest(...)` invocation path from `processGenerationJob(...)`.
   - Introduce a dedicated engine-backed execution path that builds `GenerationEngineInput` from queued job data + hydrated Reddit payload.

2. **Wire `GenerationEngine` dependencies for async job execution**
   - File: `supabase/functions/generation-jobs/index.ts`
   - Add a typed `createGenerationEngine(...)` helper that encapsulates:
     - entitlement check,
     - quota snapshot read,
     - cache lookup / cache-hit bookkeeping,
     - Gemini generation,
     - storage + episode persistence,
     - final quota/event commit.
   - Keep all stage contracts explicit and strict-typed (no `any`).

3. **Preserve queue + retry semantics**
   - File: `supabase/functions/generation-jobs/index.ts`
   - Update `processGenerationJob(...)` to map engine results:
     - `cache_hit` / `generated` -> mark job `succeeded` with `episode_id`.
     - entitlement denial -> mark job `failed` with `retryable=false`.
     - stage exceptions -> bounded error message with retryability based on failure class/stage.
   - Keep `pending -> in_progress -> succeeded|failed` transitions and idempotent pending lock unchanged.

4. **Update documentation note tied to this behavior**
   - File: `supabase/EDGE_FUNCTION_TESTING.md`
   - Update `generation-jobs` behavior summary to state background processing now runs through `GenerationEngine` directly.

5. **Add regression coverage for success/failure protections**
   - File: `test/src/supabase/functions/generation-jobs.security.test.ts`
   - Replace obsolete assertions that require local `generate-audio` handler calls.
   - Add assertions that `GenerationEngine` is imported/instantiated, execution is awaited, and engine-result failure guards (entitlement/stage errors) are present.
   - Add/update focused tests validating queue lifecycle guardrails remain intact.

6. **Verify with existing repo commands**
   - Run targeted function tests for generation-jobs + generation-engine suites.
   - Run repository verification commands required by project workflow:
     - `npm run --silent typecheck`
     - `npm test -- --runInBand --watchAll=false`
     - `npm run --silent test:smoke`
