> ⚠️ **NON-AUTHORITATIVE HISTORICAL PLANNING DOCUMENT**
>
> This file is archived for historical context only and is not current implementation guidance.
> Original path: docs\storys\stage-1-founder-priorities\epic-2-home-navigation-and-ux\3-remove-the-top-right-pc-circle-icon-from-home.md
> Authoritative references: docs\\CURRENT_STATE_SUMMARY.md and active stories in docs\\storys\\FinalPhase\\.

# GR-08: Remove the top-right PC circle icon from home

## Metadata
- Stage: Stage 1 - Founder Priorities
- Epic: Home UX and Navigation
- Priority: 3 (1 = highest, 10 = lowest)
- Story Type: Founder Direct Ask
- Source Feature: GR-08
- Status: Done

## User Story
As a home-screen user, I want a cleaner header without unexplained PC badge, so that the UI feels less cluttered and less confusing.

## Scope and Intent
This story is implementation-ready and should ship without unresolved product questions. If tradeoffs are required, follow the defaults in this document and escalate only if there is a blocking security, policy, or platform constraint.

## Implementation Contract

### Product Behavior (must deliver)
- Remove current header circle icon showing PC/role initials.
- Preserve visual balance and spacing of header area.
- Keep any role-specific controls in admin/settings only.
- Ensure no regression in top safe-area handling.

### Technical Implementation (must deliver)
- Delete badge UI and related styles from home route.
- Run quick visual verification for dark/light themes.
- Update snapshots if present.
- Remove dead styles/imports after cleanup.

### Data and Configuration
- Feature flag key: `feature.gr_08.enabled`.
- Rollout default: disabled in production until QA sign-off.
- Tier policy: Applies to all users.
- No schema or API change required.

### UX Surfaces
- Primary surface: Home header
- Must include deterministic loading, empty, success, and error states.
- Empty-state copy must avoid misleading calls-to-action.

### Analytics and Observability
- No net-new analytics required.
- Preserve existing home-screen analytics events.

## Acceptance Criteria
1. Feature remains hidden in production when `feature.gr_08.enabled` is disabled.
2. When `feature.gr_08.enabled` is enabled, users can complete the core flow for `Remove the top-right PC circle icon from home` from the defined surface.
3. App restart does not corrupt feature state or break the flow.
4. Network/provider failures show explicit actionable errors and preserve baseline app usability.
5. New and updated payloads remain strictly typed (no `any` at boundaries).
6. Instrumentation includes success and failure paths.
7. Feature is represented in stage/epic indexes with correct priority and path.

## QA Checklist
- [ ] Unit tests updated for core logic and edge cases.
- [ ] Integration tests updated for service/API boundaries.
- [ ] Manual iOS and Android happy-path test completed.
- [ ] Manual failure-path test completed (offline or API error).
- [ ] Accessibility pass completed (labels, readability, focus behavior).
- [ ] Analytics events verified in development telemetry logs.

## Dependencies
- Home route layout

## Out of Scope
- Implementing a new profile avatar system

## Definition of Done
- Behavior matches this spec without unresolved TODOs.
- Required code, configs, and docs are updated in the implementation PR.
- QA checklist is complete with evidence in PR.
- Rollout and rollback strategy are documented if feature flag is being enabled.

