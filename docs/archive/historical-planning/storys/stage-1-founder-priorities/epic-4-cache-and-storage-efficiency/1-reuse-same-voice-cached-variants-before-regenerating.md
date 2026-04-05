> ⚠️ **NON-AUTHORITATIVE HISTORICAL PLANNING DOCUMENT**
>
> This file is archived for historical context only and is not current implementation guidance.
> Original path: docs\storys\stage-1-founder-priorities\epic-4-cache-and-storage-efficiency\1-reuse-same-voice-cached-variants-before-regenerating.md
> Authoritative references: docs\\CURRENT_STATE_SUMMARY.md and active stories in docs\\storys\\FinalPhase\\.

# GR-05: Reuse same-voice cached variants before regenerating

## Metadata
- Stage: Stage 1 - Founder Priorities
- Epic: Cache and Storage Efficiency
- Priority: 1 (1 = highest, 10 = lowest)
- Story Type: Founder Direct Ask
- Source Feature: GR-05
- Status: Done

## User Story
As a listener with a preferred narration voice, I want existing audio in my selected voice to be served immediately, so that latency and generation cost both drop.

## Scope and Intent
This story is implementation-ready and should ship without unresolved product questions. If tradeoffs are required, follow the defaults in this document and escalate only if there is a blocking security, policy, or platform constraint.

## Implementation Contract

### Product Behavior (must deliver)
- Lookup order must prioritize canonical story hash + requested voice.
- Return exact voice variant immediately if found.
- Generate only missing voice variant when story exists in other voices.
- Persist new variant for future cache hits.

### Technical Implementation (must deliver)
- Implement variant-aware cache precedence logic in edge function.
- Keep request handling idempotent under retries.
- Add max-variant guardrails via remote config.
- Return explicit provenance in API payload (`exact_voice_hit`, `variant_generated`).

### Data and Configuration
- Feature flag key: `feature.gr_05.enabled`.
- Rollout default: disabled in production until QA sign-off.
- Tier policy: Applies to all users selecting voices.
- Unique key across story + voice (+ model/prompt if applicable).
- Variant metadata includes duration and storage path.
- Track variant creation reason for observability.

### UX Surfaces
- Primary surface: Generate-audio request flow
- Must include deterministic loading, empty, success, and error states.
- Empty-state copy must avoid misleading calls-to-action.

### Analytics and Observability
- Track exact-voice cache hit rate.
- Track latency by cache hit vs generation path.
- Track generation-cost savings from variant reuse.

## Acceptance Criteria
1. Feature remains hidden in production when `feature.gr_05.enabled` is disabled.
2. When `feature.gr_05.enabled` is enabled, users can complete the core flow for `Reuse same-voice cached variants before regenerating` from the defined surface.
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
- Voice preference state
- Edge generation function
- Variant table/indexes

## Out of Scope
- Cross-story voice inference
- Manual variant dedupe tooling

## Definition of Done
- Behavior matches this spec without unresolved TODOs.
- Required code, configs, and docs are updated in the implementation PR.
- QA checklist is complete with evidence in PR.
- Rollout and rollback strategy are documented if feature flag is being enabled.

