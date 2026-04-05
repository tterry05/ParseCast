> ⚠️ **NON-AUTHORITATIVE HISTORICAL PLANNING DOCUMENT**
>
> This file is archived for historical context only and is not current implementation guidance.
> Original path: docs\storys\stage-2-could-have\epic-b-discovery-and-curation\8-g05-story-intent-filter-funny-serious-advice-controversial.md
> Authoritative references: docs\\CURRENT_STATE_SUMMARY.md and active stories in docs\\storys\\FinalPhase\\.

# G05: Story intent filter (`funny`, `serious`, `advice`, `controversial`)

## Metadata
- Stage: Stage 2 - Could Have
- Epic: Discovery and Curation
- Priority: 8 (1 = highest, 10 = lowest)
- Story Type: Could Have
- Source Feature: G05
- Status: Ready

## User Story
As a discovery-focused listener, I want the app to support story intent filter (`funny`, `serious`, `advice`, `controversial`), so that my listening workflow becomes more valuable and personalized.

## Scope and Intent
This story is implementation-ready and should ship without unresolved product questions. If tradeoffs are required, follow the defaults in this document and escalate only if there is a blocking security, policy, or platform constraint.

## Implementation Contract

### Product Behavior (must deliver)
- Implement `G05` exactly as defined in `docs/grant-spec.md`: Story intent filter (`funny`, `serious`, `advice`, `controversial`).
- Add a clear entry point in the primary surface and deterministic state transitions.
- Provide explicit loading, empty, success, and error states with actionable copy.
- Ship with defaults that avoid unresolved product ambiguity.

### Technical Implementation (must deliver)
- Use strict TypeScript interfaces at component/service/API boundaries (no `any`).
- Keep business logic in feature modules (`src/features/*`) and routes orchestration-focused.
- Reuse existing services/hooks and avoid duplicate logic paths.
- Implement explicit error handling and preserve baseline behavior on failure.
- Add tests for success and failure paths.

### Data and Configuration
- Feature flag key: `feature.g05.enabled`.
- Rollout default: disabled in production until QA sign-off.
- Tier policy: Default to all users when enabled; allow entitlement overrides through remote config.
- Add only the minimum schema/config changes needed for this feature.
- Document new config keys and defaults.
- If persistence is required, enforce ownership and RLS boundaries.

### UX Surfaces
- Primary surface: Home, Hot Stories, and search workflows
- Must include deterministic loading, empty, success, and error states.
- Empty-state copy must avoid misleading calls-to-action.

### Analytics and Observability
- Emit `g05_viewed`, `g05_used`, and `g05_failed`.
- Include platform, user tier, and source surface in event context.
- Track adoption and completion rates for reprioritization.

## Acceptance Criteria
1. Feature remains hidden in production when `feature.g05.enabled` is disabled.
2. When `feature.g05.enabled` is enabled, users can complete the core flow for `Story intent filter (`funny`, `serious`, `advice`, `controversial`)` from the defined surface.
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
- Hot Stories and search edge APIs.
- Home and Hot Stories route data-fetch hooks.

## Out of Scope
- Unrelated redesigns outside primary feature surface.
- Adding new third-party providers without explicit approval.
- Weakening security/auth/RLS constraints to accelerate delivery.

## Definition of Done
- Behavior matches this spec without unresolved TODOs.
- Required code, configs, and docs are updated in the implementation PR.
- QA checklist is complete with evidence in PR.
- Rollout and rollback strategy are documented if feature flag is being enabled.

