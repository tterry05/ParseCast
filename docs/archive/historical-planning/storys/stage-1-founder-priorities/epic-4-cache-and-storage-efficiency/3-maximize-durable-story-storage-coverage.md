> ⚠️ **NON-AUTHORITATIVE HISTORICAL PLANNING DOCUMENT**
>
> This file is archived for historical context only and is not current implementation guidance.
> Original path: docs\storys\stage-1-founder-priorities\epic-4-cache-and-storage-efficiency\3-maximize-durable-story-storage-coverage.md
> Authoritative references: docs\\CURRENT_STATE_SUMMARY.md and active stories in docs\\storys\\FinalPhase\\.

# GR-04: Maximize durable story storage coverage

## Metadata
- Stage: Stage 1 - Founder Priorities
- Epic: Cache and Storage Efficiency
- Priority: 3 (1 = highest, 10 = lowest)
- Story Type: Founder Direct Ask
- Source Feature: GR-04
- Status: Done

## User Story
As a listener revisiting older stories, I want as many prior stories as possible to remain available, so that I can replay stories without frequent regeneration.

## Scope and Intent
This story is implementation-ready and should ship without unresolved product questions. If tradeoffs are required, follow the defaults in this document and escalate only if there is a blocking security, policy, or platform constraint.

## Implementation Contract

### Product Behavior (must deliver)
- Persist canonical story metadata for every successfully resolved story.
- Adopt tiered storage strategy (hot, warm, archive).
- Prefer retrieval over regeneration whenever safe and available.
- Define fallback behavior when archived audio is unavailable.

### Technical Implementation (must deliver)
- Implement lifecycle jobs for tier transitions based on demand.
- Use content-addressable dedupe to avoid redundant audio blobs.
- Enable controlled on-demand regeneration for archive misses.
- Document storage retention policy and rollback behavior.

### Data and Configuration
- Feature flag key: `feature.gr_04.enabled`.
- Rollout default: disabled in production until QA sign-off.
- Tier policy: Applies platform-wide.
- Track storage tier for each variant.
- Track last-access metadata used by lifecycle jobs.
- Track dedupe reference counters.

### UX Surfaces
- Primary surface: Generation pipeline and storage lifecycle
- Must include deterministic loading, empty, success, and error states.
- Empty-state copy must avoid misleading calls-to-action.

### Analytics and Observability
- Track hit/miss by storage tier.
- Track regeneration events caused by archive misses.
- Track cost per retained playable minute.

## Acceptance Criteria
1. Feature remains hidden in production when `feature.gr_04.enabled` is disabled.
2. When `feature.gr_04.enabled` is enabled, users can complete the core flow for `Maximize durable story storage coverage` from the defined surface.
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
- Storage service
- Variant metadata schema
- Lifecycle worker

## Out of Scope
- Infinite retention without lifecycle controls

## Definition of Done
- Behavior matches this spec without unresolved TODOs.
- Required code, configs, and docs are updated in the implementation PR.
- QA checklist is complete with evidence in PR.
- Rollout and rollback strategy are documented if feature flag is being enabled.

