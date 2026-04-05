# LaunchPhase Master Control

Use this file as the orchestration contract for sequential/phased implementation of LaunchPhase stories.

## Agent Instructions: Single-Agent Phased Execution

**You are the primary execution agent for the entire Launch Phase.** You must work through the stories systematically in phases, respecting the dependencies. Complete one phase entirely before moving on to the next.

## Story manifest

| Phase | ID    | Story                                                | Depends On | Story Spec                                                     |
| ----- | ----- | ---------------------------------------------------- | ---------- | -------------------------------------------------------------- |
| 1     | LP-01 | Remove Deprecated Hot Story Refresh Infrastructure   | none       | [LP-01](./1-lp-01-remove-deprecated-hot-story-refresh.md)      |
| 1     | LP-02 | Remove Deprecated Curation Infrastructure            | none       | [LP-02](./1-lp-02-remove-deprecated-curation-infra.md)         |
| 1     | LP-03 | Remove Deprecated Weekly Collection Infrastructure   | none       | [LP-03](./1-lp-03-remove-deprecated-weekly-collections.md)     |
| 1     | LP-04 | Retire PostgreSQL Cron Schema and Jobs               | none       | [LP-04](./1-lp-04-retire-postgres-cron-schema.md)              |
| 2     | LP-05 | UI Polish for Hot This Week Cards                    | none       | [LP-05](./2-lp-05-ui-polish-hot-this-week-cards.md)            |
| 2     | LP-06 | Fix Premium Like Popup Fullscreen Bleed              | none       | [LP-06](./2-lp-06-fix-premium-popup-fullscreen.md)             |
| 2     | LP-07 | Fix Hot Stories JWT Validation Failure               | none       | [LP-07](./2-lp-07-fix-hot-stories-jwt-validation.md)           |
| 2     | LP-08 | Enhance Anonymous Like Button Feedback               | none       | [LP-08](./2-lp-08-enhance-anon-like-button-feedback.md)        |
| 2     | LP-09 | Fix Now Playing Back Navigation Navbar Bug           | none       | [LP-09](./2-lp-09-fix-player-back-nav-navbar.md)               |
| 2     | LP-10 | Fix Player Bottom Overlay Play Icon Behavior         | none       | [LP-10](./2-lp-10-fix-bottom-overlay-play-icon.md)             |
| 2     | LP-15 | Remove Stale "Credit Pack" References                | none       | [LP-15](./2-lp-15-remove-stale-credit-pack-references.md)      |
| 3     | LP-16 | Fix High Priority Security Vulnerabilities           | none       | [LP-16](./3-lp-16-fix-high-priority-security-vulns.md)         |
| 3     | LP-17 | Refactor Edge Function Validation to Zod             | none       | [LP-17](./3-lp-17-refactor-edge-validation-to-zod.md)          |
| 4     | LP-18 | Redesign Generation Schema and Queue                 | Phase 1    | [LP-18](./4-lp-18-redesign-generation-schema-and-queue.md)     |
| 4     | LP-19 | Consolidate Generation into Single Edge Function     | LP-18      | [LP-19](./4-lp-19-consolidate-generation-edge-function.md)     |
| 4     | LP-20 | Enhance Generation Notifications and Library Sync    | LP-19      | [LP-20](./4-lp-20-enhance-generation-notifications-library.md) |
| 4     | LP-21 | Investigate Reddit Generation Failure for Shorteners | LP-19      | [LP-21](./4-lp-21-investigate-reddit-generation-failure.md)    |
| 5     | LP-22 | Web Project Foundation                               | all mobile | [LP-22](./5-lp-22-web-project-foundation.md)                   |

## Sequential Execution Plan

1. **Phase 1: Backend Cleanup**
   - Execute LP-01 through LP-04.
2. **Phase 2: UI/UX & Bug Fixes**
   - Execute LP-05 through LP-15.
3. **Phase 3: Security & Maintenance**
   - Execute LP-16 and LP-17.
4. **Phase 4: Generation Redesign**
   - Execute LP-18 through LP-21.
5. **Phase 5: Post-Mobile**
   - Execute LP-22.

## Live Session Logs

### [LP-01] Remove Deprecated Hot Story Refresh Infrastructure

- (Pending)

### [LP-02] Remove Deprecated Curation Infrastructure

- (Pending)

### [LP-03] Remove Deprecated Weekly Collection Infrastructure

- (Pending)

### [LP-04] Retire PostgreSQL Cron Schema and Jobs

- (Pending)

### [LP-05] UI Polish for Hot This Week Cards

- (Pending)

### [LP-06] Fix Premium Like Popup Fullscreen Bleed

- (Pending)

### [LP-08] Enhance Anonymous Like Button Feedback

- (Pending)

### [LP-09] Fix Now Playing Back Navigation Navbar Bug

- (Pending)

### [LP-10] Fix Player Bottom Overlay Play Icon Behavior

- (Pending)

### [LP-14] Fix Signup Email and Captcha Resend Errors

- (Pending)

### [LP-16] Fix High Priority Security Vulnerabilities

- (Pending)

### [LP-17] Refactor Edge Function Validation to Zod

- (Pending)

### [LP-18] Redesign Generation Schema and Queue

- (Pending)

### [LP-19] Consolidate Generation into Single Edge Function

- (Pending)

### [LP-20] Enhance Generation Notifications and Library Sync

- (Pending)

### [LP-21] Investigate Reddit Generation Failure for Shorteners

- (Pending)
