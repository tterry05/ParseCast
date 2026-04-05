> ⚠️ **NON-AUTHORITATIVE HISTORICAL PLANNING DOCUMENT**
>
> This file is archived for historical context only and is not current implementation guidance.
> Original path: docs\storys\stage-1-founder-priorities\epic-1-hot-stories-automation\2-remove-misleading-hot-stories-refresh-button-and-auto-refetch-on-entry.md
> Authoritative references: docs\\CURRENT_STATE_SUMMARY.md and active stories in docs\\storys\\FinalPhase\\.

# GR-10: Remove misleading Hot Stories refresh button and auto-refetch on entry

## Metadata
- Stage: Stage 1 - Founder Priorities
- Epic: Hot Stories Automation
- Priority: 2 (1 = highest, 10 = lowest)
- Story Type: Founder Direct Ask
- Source Feature: GR-10
- Status: Done

## User Story
As a Hot Stories tab user, I want automatic refresh behavior when opening the page, so that I do not rely on a button that may not produce new content.

## Scope and Intent
This story is implementation-ready and should ship without unresolved product questions. If tradeoffs are required, follow the defaults in this document and escalate only if there is a blocking security, policy, or platform constraint.

## Implementation Contract

### Product Behavior (must deliver)
- Remove user-facing `Refresh Feed` button from default/empty states.
- Auto-refetch on screen focus and first mount.
- Show last successful fetch timestamp for clarity.
- Keep retry only in explicit failure state cards.

### Technical Implementation (must deliver)
- Deduplicate overlapping fetch calls during rapid navigation.
- Differentiate no-data state vs error state.
- Ensure stale-state updates are ignored after unmount.
- Update UI tests and copy snapshots.

### Data and Configuration
- Feature flag key: `feature.gr_10.enabled`.
- Rollout default: disabled in production until QA sign-off.
- Tier policy: Applies to all users.
- No required schema change.
- Optional cooldown config for auto-refetch.

### UX Surfaces
- Primary surface: Hot Stories tab
- Must include deterministic loading, empty, success, and error states.
- Empty-state copy must avoid misleading calls-to-action.

### Analytics and Observability
- Track auto-refetch attempt/success/failure.
- Track retry interactions only on error path.
- Track hot-stories engagement delta after button removal.

## Acceptance Criteria
1. Feature remains hidden in production when `feature.gr_10.enabled` is disabled.
2. When `feature.gr_10.enabled` is enabled, users can complete the core flow for `Remove misleading Hot Stories refresh button and auto-refetch on entry` from the defined surface.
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
- Hot Stories fetch logic
- Hot Stories UI states

## Out of Scope
- Manual admin curation controls

## Definition of Done
- Behavior matches this spec without unresolved TODOs.
- Required code, configs, and docs are updated in the implementation PR.
- QA checklist is complete with evidence in PR.
- Rollout and rollback strategy are documented if feature flag is being enabled.

