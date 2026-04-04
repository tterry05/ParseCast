# Final Phase

This folder contains implementation-ready FinalPhase cleanup stories with dependency-safe sequencing for parallel execution.

- Stage: Final Phase
- Status: Ready
- Total stories: 6
- Source note: asks were derived from fallback docs (`docs/MVP_GAPS.md`, `docs/CURRENT_STATE_SUMMARY.md`) because `thingsfromtesting.md` was empty.

| Priority | ID | Story | Status | Depends On | File |
|---|---|---|---|---|---|
| 1 | FP-01 | Remove stale search quota backend artifacts | Ready | none | [Open](./1-fp-01-remove-stale-search-quota-backend-artifacts.md) |
| 1 | FP-02 | Remove retired search config and plumbing | Ready | none | [Open](./1-fp-02-remove-retired-search-config-and-plumbing.md) |
| 1 | FP-04 | Archive non-authoritative historical planning docs | Ready | none | [Open](./1-fp-04-archive-non-authoritative-historical-planning-docs.md) |
| 2 | FP-03 | Remove abuse-control backend infrastructure | Ready | FP-01 | [Open](./2-fp-03-remove-abuse-control-backend-infrastructure.md) |
| 3 | FP-05 | Re-run typecheck after cleanup | Ready | FP-01, FP-02, FP-03, FP-04 | [Open](./3-fp-05-re-run-typecheck-after-cleanup.md) |
| 4 | FP-06 | Re-run test suite after cleanup | Ready | FP-05 | [Open](./4-fp-06-re-run-test-suite-after-cleanup.md) |

## Suggested execution waves

1. Wave 1 (parallel): FP-01, FP-02, FP-04
2. Wave 2: FP-03
3. Wave 3: FP-05
4. Wave 4: FP-06
