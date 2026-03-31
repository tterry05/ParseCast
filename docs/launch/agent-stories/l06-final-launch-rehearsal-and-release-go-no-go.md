# L06 - Final Launch Rehearsal and Release Go/No-Go

## Objective

Run final integrated verification for product readiness and produce a go/no-go launch decision packet.

## Scope

In scope:

- quality gates
- core feature smoke tests
- monetization flow checks
- release checklist completion report

Out of scope:

- post-launch marketing execution

## Required Inputs (human-provided)

- access to release candidate build
- tester accounts (free and pro scenarios)
- authority for go/no-go decision

## Implementation Steps (agent)

1. Run typecheck and tests.
2. Execute manual smoke checklist for core app functionality.
3. Execute monetization smoke checklist (purchase, restore, ads behavior).
4. Verify legal/support URLs and policy declarations match runtime.
5. Compile final readiness report with blockers/risk notes.

## Validation Steps

- Automated:
  - `npm run typecheck`
  - `npm run test -- --runInBand`
- Manual:
  - auth, generation, playback, save/library
  - free vs pro behavior
  - store metadata consistency checks

## Completion Criteria

- No P0/P1 blockers remain.
- Launch checklist fully complete.
- Clear go/no-go recommendation delivered.
