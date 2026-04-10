# LC-18: Create per-story integration report loop and failure protocol

## Metadata

- Stage: LastChanges Phase
- Epic: Integration Governance
- Priority: 3
- Story Type: Feature
- Status: Done
- Depends On: LC-06

## User Story

As release lead, I want a mandatory report format for every story integration run so that we can compare before/after behavior and enforce rework when outcomes miss expectations.

## Scope

Create and enforce a per-story integration report template containing: behavior before, changes implemented, behavior after, expected behavior, pass/fail, evidence, and retest history. Define protocol: if integration fails, update original story with failure notes, do rework, and retest until pass.

## Intended Files

- `docs/storys/lastchanges/integration-report-template.md`
- `docs/storys/lastchanges/mastercontrol.md`
- `docs/storys/lastchanges/README.md`
  _(Limit context to these files if possible)_

## Validation Checkpoint

- [x] Template file exists and is referenced from master control instructions.
- [x] Report loop explicitly requires failure annotation on original stories and retest steps.
- [x] At least one sample report is created for dry-run validation.

## Implementation Notes

- Completed and tightened `integration-report-template.md` with required sections for before/after behavior, expected behavior check, explicit pass/fail decision, evidence, and failure-loop retest history.
- Updated `mastercontrol.md` to enforce the integration reporting loop for every story and require original-story failure annotation (`## Integration Failure Annotation`) before rework/retest cycles.
- Updated `README.md` to document the same mandatory protocol and point to report output location.
- Added dry-run sample report at `docs/storys/lastchanges/reports/lc-18-dry-run-sample-report.md`.

## Validation Evidence

- Template referenced from:
  - `docs/storys/lastchanges/mastercontrol.md`
  - `docs/storys/lastchanges/README.md`
- Failure annotation + rework + retest-until-pass protocol is explicitly documented in both files above and in the template itself.
- Dry-run sample integration report created and linked from README.

