> ⚠️ **NON-AUTHORITATIVE HISTORICAL PLANNING DOCUMENT**
>
> This file is archived for historical context only and is not current implementation guidance.
> Original path: docs\storys\stage-1-founder-priorities\epic-1-hot-stories-automation\1-hot-stories-auto-refresh-without-admin-interaction.md
> Authoritative references: docs\\CURRENT_STATE_SUMMARY.md and active stories in docs\\storys\\FinalPhase\\.

# GR-01: Hot Stories auto-refresh without admin interaction

## Metadata
- Stage: Stage 1 - Founder Priorities
- Epic: Hot Stories Automation
- Priority: 1 (1 = highest, 10 = lowest)
- Story Type: Founder Direct Ask
- Source Feature: GR-01
- Status: Done

## User Story
As a listener opening the app for discovery, I want Hot Stories to refresh automatically every few days without admin intervention, so that the feed stays fresh without manual operations.

## Scope and Intent
This story is implementation-ready and should ship without unresolved product questions. If tradeoffs are required, follow the defaults in this document and escalate only if there is a blocking security, policy, or platform constraint.

## Implementation Contract

### Product Behavior (must deliver)
- Run curation and publish on an automatic schedule (default every 72 hours).
- Keep serving the latest successful pick set if a scheduled run fails.
- Record and show last successful refresh timestamp.
- Do not require admin interaction for normal weekly refreshes.

### Technical Implementation (must deliver)
- Implement scheduler-triggered execution with run locking and idempotent publish behavior.
- Use explicit run state machine (`queued`, `harvesting`, `ranking`, `publishing`, `complete`, `failed`).
- Bound retries with exponential backoff.
- Protect against duplicate overlapping runs.

### Data and Configuration
- Feature flag key: `feature.gr_01.enabled`.
- Rollout default: disabled in production until QA sign-off.
- Tier policy: Applies to all users.
- Persist run diagnostics including timestamps, counts, and failure category.
- Persist active collection pointer and publish metadata.
- Remote config key: `hot_stories_refresh_hours` with default `72`.

### UX Surfaces
- Primary surface: Hot Stories scheduler and feed consumers
- Must include deterministic loading, empty, success, and error states.
- Empty-state copy must avoid misleading calls-to-action.

### Analytics and Observability
- Emit `hot_stories_run_started`, `hot_stories_run_completed`, and `hot_stories_run_failed`.
- Track stale-feed duration and scheduled-run success rate.
- Alert when feed freshness exceeds SLA.

## Acceptance Criteria
1. Feature remains hidden in production when `feature.gr_01.enabled` is disabled.
2. When `feature.gr_01.enabled` is enabled, users can complete the core flow for `Hot Stories auto-refresh without admin interaction` from the defined surface.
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
- Curation edge functions
- Remote config loader
- Hot Stories read API

## Out of Scope
- Manual-only curation mode
- Changing the core pick-count policy in this story

## Definition of Done
- Behavior matches this spec without unresolved TODOs.
- Required code, configs, and docs are updated in the implementation PR.
- QA checklist is complete with evidence in PR.
- Rollout and rollback strategy are documented if feature flag is being enabled.

