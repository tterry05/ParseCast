# FinalPhase Master Control

Use this file as the orchestration contract for parallel implementation of FinalPhase stories.

## Source and assumptions

- Primary source file `thingsfromtesting.md` is empty in this repo snapshot.
- Stories were derived from explicit release-gap docs:
  - `docs/MVP_GAPS.md`
  - `docs/CURRENT_STATE_SUMMARY.md`

## Story manifest

| ID | Story | Depends On | Story Spec |
|---|---|---|---|
| FP-01 | Remove stale search quota backend artifacts | none | [FP-01](./1-fp-01-remove-stale-search-quota-backend-artifacts.md) |
| FP-02 | Remove retired search config and plumbing | none | [FP-02](./1-fp-02-remove-retired-search-config-and-plumbing.md) |
| FP-04 | Archive non-authoritative historical planning docs | none | [FP-04](./1-fp-04-archive-non-authoritative-historical-planning-docs.md) |
| FP-03 | Remove abuse-control backend infrastructure | FP-01 | [FP-03](./2-fp-03-remove-abuse-control-backend-infrastructure.md) |
| FP-05 | Re-run typecheck after cleanup | FP-01, FP-02, FP-03, FP-04 | [FP-05](./3-fp-05-re-run-typecheck-after-cleanup.md) |
| FP-06 | Re-run test suite after cleanup | FP-05 | [FP-06](./4-fp-06-re-run-test-suite-after-cleanup.md) |

## Parallel execution plan

1. **Wave 1 (parallel, start immediately)**
   - Agent A: FP-01
   - Agent B: FP-02
   - Agent C: FP-04
2. **Wave 2**
   - Agent D: FP-03 (start only after FP-01 is done)
3. **Wave 3**
   - Agent E: FP-05 (start only after FP-01, FP-02, FP-03, FP-04 are done)
4. **Wave 4**
   - Agent F: FP-06 (start only after FP-05 is done)

## Conflict-avoidance boundaries

- FP-01 owns search-quota DB artifacts and related config retirement only.
- FP-02 owns retired search plumbing/code/test/doc references only.
- FP-03 owns search-abuse DB artifacts only.
- FP-04 owns documentation archival only (`docs/**`).
- FP-05 and FP-06 are validation gates; avoid feature/scope expansion in these stories.

## Execution rules for coding agents

1. Read and follow the linked story spec verbatim before coding.
2. Stay inside assigned scope; do not absorb work from other stories.
3. Use forward-safe cleanup (no destructive history rewrites).
4. Keep strict typing (`no any`) and existing architecture boundaries.
5. If blocked by dependency or missing context, stop and report blocker instead of improvising cross-story changes.

## Acceptance gates

- **Wave 1 gate:** FP-01, FP-02, FP-04 each satisfy their acceptance criteria and document outputs.
- **Wave 2 gate:** FP-03 passes with FP-01 dependency honored.
- **Wave 3 gate:** `npm run --silent typecheck` passes (FP-05).
- **Wave 4 gate:** `npm test -- --runInBand` passes (FP-06).

## Final completion criteria

- All six stories are marked complete with no unresolved blockers.
- Dependency order is respected.
- Validation gates (FP-05 and FP-06) are green.
- Final PR notes include what changed per story and evidence for each acceptance gate.
