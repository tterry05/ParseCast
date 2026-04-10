# LastChanges

This folder contains implementation-ready story scaffolds for the current last-changes work cycle.

- Stage: LastChanges
- Status: In Progress (semi in progress handoff)
- Total stories: 19
- Scope guardrails:
  - Web/admin work in `projects/parsecastweb`
  - DB/config work in `supabase`
- Integration reporting template: [integration-report-template.md](./integration-report-template.md)
- Integration report outputs: [`reports/`](./reports/)

## Story manifest

| Priority | ID    | Story                                                         | Status      | Depends On                                      | File                                                                      |
| -------- | ----- | ------------------------------------------------------------- | ----------- | ----------------------------------------------- | ------------------------------------------------------------------------- |
| 1        | LC-01 | Audit admin controls vs app config contract                   | In Progress | none                                            | [Open](./1-lc-01-rebuild-admin-config-and-policy-controls.md)             |
| 1        | LC-02 | Refine app config schema to implemented controls only         | In Progress | LC-01                                           | [Open](./2-lc-02-harden-bootstrap-generation-and-error-handling.md)       |
| 2        | LC-03 | Redesign ParseCastWeb admin screen UI for clarity             | In Progress | LC-02                                           | [Open](./3-lc-03-align-profile-trust-and-account-state.md)                |
| 2        | LC-04 | Ensure retained config keys are fully implemented             | In Progress | LC-02                                           | [Open](./4-lc-04-polish-home-create-settings-and-shell-ux.md)             |
| 3        | LC-05 | Implement same-voice cache-hit refund and library auto-add    | In Progress | LC-04                                           | [Open](./5-lc-05-stabilize-player-downloads-paywall-and-library-flows.md) |
| 4        | LC-06 | Validate final control-plane and generation behavior          | Pending     | LC-03, LC-04, LC-05                             | [Open](./6-lc-06-run-the-validation-sweep.md)                             |
| 2        | LC-07 | Make admin banner a top overlay popup in app                  | Pending     | LC-04                                           | [Open](./7-lc-07-fix-admin-banner-overlay-behavior.md)                    |
| 2        | LC-08 | Fix now playing icon rendering on screen and mini navbar      | Pending     | none                                            | [Open](./8-lc-08-fix-now-playing-icon-rendering.md)                       |
| 2        | LC-09 | Fix sticky mini-player position above bottom tab bar          | Pending     | LC-08                                           | [Open](./9-lc-09-fix-mini-player-sticky-tab-offset.md)                    |
| 2        | LC-10 | Add episode download action on now playing screen             | Pending     | LC-08                                           | [Open](./10-lc-10-add-download-action-to-now-playing.md)                  |
| 2        | LC-11 | Redesign signed-in account page and premium purchase UX       | Pending     | LC-15                                           | [Open](./11-lc-11-redesign-signed-in-account-and-premium.md)              |
| 1        | LC-12 | Inventory database tables, columns, and live data relevance   | Pending     | none                                            | [Open](./12-lc-12-inventory-database-and-find-orphans.md)                 |
| 1        | LC-13 | Rationalize orphan tables including `device_trial` and `admin_*` | Pending     | LC-12                                           | [Open](./13-lc-13-rationalize-admin-and-device-trial-tables.md)           |
| 1        | LC-14 | Simplify admin writes to SDK + RLS where feasible             | Pending     | LC-13, LC-16                                    | [Open](./14-lc-14-simplify-admin-writes-to-sdk-and-rls.md)                |
| 1        | LC-15 | Verify and correct RevenueCat + AdMob Supabase integration    | Pending     | LC-12                                           | [Open](./15-lc-15-audit-revenuecat-admob-data-pipeline.md)                |
| 1        | LC-16 | Harden RLS policies across all production tables              | Pending     | LC-12                                           | [Open](./16-lc-16-harden-rls-policies-across-tables.md)                   |
| 3        | LC-17 | Final master proactive cleanup sweep with 20 subagents        | Done        | LC-06, LC-13, LC-14, LC-15, LC-16               | [Open](./17-lc-17-run-master-proactive-cleanup-with-20-subagents.md)      |
| 3        | LC-18 | Create per-story integration report loop and failure protocol | Done        | LC-06                                           | [Open](./18-lc-18-create-integration-reporting-loop.md)                   |
| 4        | LC-19 | Run Android Mobile MCP integration sweep across all stories   | Pending     | LC-07, LC-08, LC-09, LC-10, LC-11, LC-17, LC-18 | [Open](./19-lc-19-run-android-mobile-mcp-integration-sweep.md)            |

## Mandatory integration reporting loop

Use [integration-report-template.md](./integration-report-template.md) for every story integration run.

1. Record **Behavior Before**.
2. Record **What Was Implemented** and **Behavior After**.
3. Run and document **Expected Behavior Check**.
4. Record explicit **Pass/Fail** and attach evidence (logs, screenshots/video, test/query output).
5. If result is **Fail**:
   - Update the original story with a `## Integration Failure Annotation` section.
   - Include failure summary, evidence link, and rework owner.
   - Implement rework and retest.
   - Continue retest loop until final status is **Pass**.

Stories are not complete while their latest integration report status is Fail.

Dry-run sample report: [LC-18 sample integration report](./reports/lc-18-dry-run-sample-report.md)
