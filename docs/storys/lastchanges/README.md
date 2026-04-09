# LastChanges

This folder contains implementation-ready story scaffolds for the current last-changes work cycle.

- Stage: LastChanges
- Status: In Progress (semi in progress handoff)
- Total stories: 6
- Scope guardrails:
  - Web/admin work in `projects/parsecastweb`
  - DB/config work in `supabase`

## Story manifest

| Priority | ID | Story | Status | Depends On | File |
|---|---|---|---|---|---|
| 1 | LC-01 | Audit admin controls vs app config contract | In Progress | none | [Open](./1-lc-01-rebuild-admin-config-and-policy-controls.md) |
| 1 | LC-02 | Refine app config schema to implemented controls only | In Progress | LC-01 | [Open](./2-lc-02-harden-bootstrap-generation-and-error-handling.md) |
| 2 | LC-03 | Redesign ParseCastWeb admin screen UI for clarity | In Progress | LC-02 | [Open](./3-lc-03-align-profile-trust-and-account-state.md) |
| 2 | LC-04 | Ensure retained config keys are fully implemented | In Progress | LC-02 | [Open](./4-lc-04-polish-home-create-settings-and-shell-ux.md) |
| 3 | LC-05 | Implement same-voice cache-hit refund and library auto-add | In Progress | LC-04 | [Open](./5-lc-05-stabilize-player-downloads-paywall-and-library-flows.md) |
| 4 | LC-06 | Validate final control-plane and generation behavior | Pending | LC-03, LC-04, LC-05 | [Open](./6-lc-06-run-the-validation-sweep.md) |
