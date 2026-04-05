# IMP-09: Refactor GenerationJobs to use GenerationEngine

## Metadata
- Stage: Improvement Phase
- Epic: Backend Generation Engine Refactor
- Priority: 2
- Story Type: Refactoring
- Status: Pending
- Depends On: IMP-07

## User Story
As a backend developer, I want the `generation-jobs` (async queue) to use the same `GenerationEngine` as the synchronous flow.

## Scope
- Refactor `supabase/functions/generation-jobs/index.ts`.
- Instead of manually reimplementing generation logic or calling `generate-audio` via HTTP, invoke `GenerationEngine.execute()` directly.
- Ensure consistent entitlement and quota application between sync and async flows.

## Acceptance Criteria
- [ ] `generation-jobs` uses the centralized `GenerationEngine`.
- [ ] Async generation results match synchronous results perfectly.
- [ ] Technical debt in `generation-jobs` is eliminated.
