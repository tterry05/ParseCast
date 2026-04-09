# LastChanges Master Control

Use this file as the orchestration contract for phased implementation of LastChanges stories.

## Agent Instructions: Orchestration & Delegation

**You are the primary execution agent for the entire LastChanges Phase.** You must work through the stories systematically in phases.

- Respect dependencies: Complete blocking stories before moving on.
- Parallel execution: Delegate non-dependent stories within the same phase to subagents concurrently.
- Global Context: Always adhere to the project's core architecture and rules.
- These stories are semi in progress: continue from the current state instead of restarting discovery.
- Scope rule: web/admin edits stay in `projects/parsecastweb`; database config edits stay in repository `supabase` paths.

**For every story you or a subagent picks up, you MUST:**

1.  **Review the Intended Files:** Focus your context window on the specific files listed in the story.
2.  **Develop a detailed Implementation Plan:** Document the code-level steps before writing code.
3.  **Pass the Validation Checkpoint:** Empirically verify the changes using the defined checkpoint steps before marking the story complete.

## Story manifest

| Phase | ID    | Story                                                          | Depends On           | Parallelizable | Story Spec                                                                        |
| ----- | ----- | -------------------------------------------------------------- | -------------------- | -------------- | --------------------------------------------------------------------------------- |
| 1     | LC-01 | Audit admin controls vs app config contract                    | none                 | Yes            | [LC-01](./1-lc-01-rebuild-admin-config-and-policy-controls.md)                   |
| 1     | LC-02 | Refine app config schema to implemented controls only          | LC-01                | No             | [LC-02](./2-lc-02-harden-bootstrap-generation-and-error-handling.md)             |
| 2     | LC-03 | Redesign ParseCastWeb admin screen UI for clarity             | LC-02                | Yes            | [LC-03](./3-lc-03-align-profile-trust-and-account-state.md)                      |
| 2     | LC-04 | Ensure retained config keys are fully implemented             | LC-02                | Yes            | [LC-04](./4-lc-04-polish-home-create-settings-and-shell-ux.md)                   |
| 3     | LC-05 | Implement same-voice cache-hit refund and library auto-add    | LC-04                | No             | [LC-05](./5-lc-05-stabilize-player-downloads-paywall-and-library-flows.md)       |
| 4     | LC-06 | Validate final control-plane and generation behavior          | LC-03, LC-04, LC-05 | No             | [LC-06](./6-lc-06-run-the-validation-sweep.md)                                   |

## Execution Plan

1. **Phase 1: Contract Alignment**
   - Address LC-01.
   - Address LC-02.
2. **Phase 2: Admin UX + Runtime Integrity**
   - Address LC-03 and LC-04 in parallel.
3. **Phase 3: Cache-hit Refund and Library Experience**
   - Address LC-05.
4. **Phase 4: Validation and Sign-off**
   - Address LC-06.

## Live Session Logs

[Leave this section empty for subagents to fill with execution summaries and validation results as they complete stories]

