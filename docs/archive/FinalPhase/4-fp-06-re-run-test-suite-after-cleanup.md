# FP-06: Re-run test suite after cleanup

## Metadata
- Stage: Final Phase
- Epic: Final Cleanup and Validation
- Priority: 4 (1 = highest, 10 = lowest)
- Story Type: Final Phase Execution
- Source Feature: FP-06
- Status: Ready
- Depends On: FP-05

## User Story
As a release owner, I want the full automated test suite re-run after cleanup and typecheck validation, so that we confirm no behavioral regressions before final release readiness.

## Scope and Intent
This story is the final automated quality gate in Final Phase. It validates runtime behavior after cleanup and strict typing checks have already passed.

## Implementation Contract (next-agent execution plan)

### Product Behavior (must deliver)
- Verify the app’s tested behavior remains stable after cleanup changes.
- Fail the gate when regressions are detected; fix-forward only for issues caused by cleanup work.
- Produce clear pass/fail evidence to support release decisioning.

### Technical Implementation (must deliver)
- From repo root, execute: `npm test -- --runInBand`.
- If failures occur, triage by first actionable stack frame and prioritize cleanup-related regressions.
- Use focused reruns for debugging when needed: `npx jest --runInBand --runTestsByPath test\src\<path-to-test>.test.ts`.
- Apply minimal fixes, then re-run `npm test -- --runInBand` until the suite passes.
- Keep tests under `test\src\**` and mocks under `test\mocks\**` per repo conventions.

### Data and Configuration
- No database/schema changes are expected for FP-06.
- No new test frameworks or tooling should be introduced.
- Do not disable or skip failing tests to force green without explicit approval.
- Preserve existing Jest config and script behavior.

### UX Surfaces
- Primary surface: quality assurance and release confidence.
- Indirectly covers Home, generation, player, library, auth/account, and monetization flows that already have tests.
- No direct UI redesign work is included in this story.

### Analytics and Observability
- No new in-app analytics events are required.
- Use Jest output/CI logs for observability.
- Capture failing test names, root cause, and final pass evidence in PR validation notes.

## Acceptance Criteria
1. FP-06 does not start until FP-05 is complete and typecheck is green.
2. `npm test -- --runInBand` completes with all tests passing.
3. Any test or code fixes are minimal and directly tied to cleanup regressions.
4. No tests are permanently skipped or disabled to fabricate a pass.
5. Final validation notes include command evidence and any remediation applied.
6. Final Phase automated validation gate is considered complete when FP-06 passes.

## QA Checklist
- [ ] Dependency gate verified (FP-05 complete).
- [ ] `npm test -- --runInBand` executed from repository root.
- [ ] For failures, targeted reruns executed with `npx jest --runInBand --runTestsByPath ...`.
- [ ] Full suite re-run after fixes confirms green status.
- [ ] PR notes include regression summary (if any) and final successful run evidence.

## Dependencies
- FP-05

## Out of Scope
- Major feature refactors unrelated to failing tests.
- Introducing or migrating to new test runners/frameworks.
- Product requirement changes outside cleanup regression handling.

## Definition of Done
- Full test suite passes via `npm test -- --runInBand`.
- Cleanup-induced regressions are resolved with scoped fixes.
- FP-06 validation artifacts are documented for release sign-off.
