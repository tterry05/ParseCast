# UATTesting Master Control

Use this file as the orchestration contract for phased implementation of UATTesting stories.

## Agent Instructions: Orchestration & Delegation

**You are the primary execution agent for the entire UATTesting Phase.** You must work through the stories systematically in phases.

- Respect dependencies: Complete blocking stories before moving on.
- Parallel execution: Delegate non-dependent stories within the same phase to subagents concurrently.
- Global Context: Always adhere to the project's core architecture and rules.

**For every story you or a subagent picks up, you MUST:**

1.  **Review the Intended Files:** Focus your context window on the specific files listed in the story.
2.  **Develop a detailed Implementation Plan:** Document the code-level steps before writing code.
3.  **Pass the Validation Checkpoint:** Empirically verify the changes using the defined checkpoint steps before marking the story complete.

## Story manifest

| Phase | ID | Story | Depends On | Parallelizable | Story Spec |
| ----- | -- | ----- | ---------- | -------------- | ---------- |
| 1 | UAT-01 | Fix Sign-In and Verification Bugs | none | Yes | [UAT-01](./1-uat-01-auth-signin-verification-fixes.md) |
| 1 | UAT-02 | Add Password Reset OTP Flow | UAT-01 | No | [UAT-02](./1-uat-02-password-reset-otp-flow.md) |
| 2 | UAT-03 | Restore Home Filters and Anonymous Like Gating | none | Yes | [UAT-03](./2-uat-03-home-filters-anonymous-likes.md) |
| 3 | UAT-04 | Restore Create Mode Switching | none | Yes | [UAT-04](./3-uat-04-create-mode-switching.md) |
| 4 | UAT-05 | Rebuild the Admin Config Backend | none | Yes | [UAT-05](./4-uat-05-admin-config-backend-rebuild.md) |
| 4 | UAT-06 | Align Admin UI and Default Voice Behavior | UAT-05 | No | [UAT-06](./4-uat-06-admin-ui-default-voice-sync.md) |

## Execution Plan

1. **Phase 1: Auth and recovery**
   - Address UAT-01
   - Address UAT-02
   - **Phase 1 Validation:** Run the repo typecheck and targeted auth/account tests.

2. **Phase 2: Home feed interactions**
   - Address UAT-03
   - **Phase 2 Validation:** Run the repo typecheck and targeted home-feed tests.

3. **Phase 3: Create screen behavior**
   - Address UAT-04
   - **Phase 3 Validation:** Run the repo typecheck and targeted create-screen tests.

4. **Phase 4: Admin config rebuild**
   - Address UAT-05
   - Address UAT-06
   - **Phase 4 Validation:** Run the repo typecheck plus targeted config/admin/bootstrap tests.

## Live Session Logs

