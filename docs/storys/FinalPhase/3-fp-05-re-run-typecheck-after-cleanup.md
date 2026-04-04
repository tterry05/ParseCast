# FP-05: Re-run typecheck after cleanup

## Metadata
- Stage: Final Phase
- Epic: Final Cleanup and Validation
- Priority: 3 (1 = highest, 10 = lowest)
- Story Type: Final Phase Execution
- Source Feature: FP-05
- Status: Ready
- Depends On: FP-01, FP-02, FP-03, FP-04, FP-07, FP-08, FP-09, FP-10, FP-11, FP-12, FP-13, FP-14, FP-15, FP-16, FP-17, FP-18, FP-19, FP-20

## User Story
As a release owner, I want strict TypeScript validation re-run after cleanup work, so that the codebase is compile-safe before final test validation and release sign-off.

## Scope and Intent
This story verifies technical integrity after all cleanup stories complete. It is a validation and fix-forward story focused on strict typing stability, not new feature work.

## Implementation Contract (next-agent execution plan)

### Product Behavior (must deliver)
- Confirm the app remains buildable from a type system perspective after final cleanup.
- Ensure no user-facing behavior regresses due to cleanup-side typing changes.
- Block progression to FP-06 until typecheck passes cleanly.

### Technical Implementation (must deliver)
- From repo root, execute: `npm run --silent typecheck`.
- If failures appear, apply minimal, localized fixes tied directly to cleanup changes.
- Preserve strict TypeScript boundaries (`no any`), especially in services, stores, and feature interfaces.
- Re-run `npm run --silent typecheck` after each fix batch until exit code is 0.
- Record error categories and final pass evidence in PR notes.

### Data and Configuration
- No database/schema changes are allowed in this story.
- No environment variable changes are expected.
- Do not relax `tsconfig` strictness to force a pass.
- Avoid dependency upgrades unless an already-approved cleanup change requires it.

### UX Surfaces
- Primary surface: developer workflow and compile-time safety gates.
- Indirectly protects all app routes/components by guaranteeing typed contracts.
- No intentional UI copy/layout changes are part of FP-05.

### Analytics and Observability
- No new product analytics events are required.
- Use command output and CI logs as observability evidence.
- Include pass/fail timestamps and final successful run output summary in PR validation notes.

## Acceptance Criteria
1. FP-05 does not begin until FP-01 through FP-20 are complete.
2. `npm run --silent typecheck` completes successfully with exit code 0.
3. Any fixes made are minimal and directly related to cleanup-induced typing issues.
4. No `any` is introduced at API/service/store boundaries to bypass errors.
5. Typecheck pass evidence is documented for downstream validation.
6. FP-06 is explicitly unblocked only after FP-05 passes.

## QA Checklist
- [ ] Dependency gate verified (FP-01..FP-20 marked complete).
- [ ] `npm run --silent typecheck` executed from repository root.
- [ ] If failures occurred, fixes were applied and command was re-run to green.
- [ ] Changed files reviewed to confirm no unrelated feature scope creep.
- [ ] PR notes include final successful command output summary.

## Dependencies
- FP-01 through FP-20

## Out of Scope
- Full functional/regression test execution (handled by FP-06).
- New product features, design updates, or monetization changes.
- Schema migrations or edge-function behavior changes unrelated to type errors.

## Definition of Done
- Strict typecheck passes using `npm run --silent typecheck`.
- Any required fixes are merged and scoped to cleanup fallout.
- FP-05 results are documented clearly enough for FP-06 execution.
