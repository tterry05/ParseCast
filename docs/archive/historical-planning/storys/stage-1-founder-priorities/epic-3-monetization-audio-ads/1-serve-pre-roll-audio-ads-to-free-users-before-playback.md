> ⚠️ **NON-AUTHORITATIVE HISTORICAL PLANNING DOCUMENT**
>
> This file is archived for historical context only and is not current implementation guidance.
> Original path: docs\storys\stage-1-founder-priorities\epic-3-monetization-audio-ads\1-serve-pre-roll-audio-ads-to-free-users-before-playback.md
> Authoritative references: docs\\CURRENT_STATE_SUMMARY.md and active stories in docs\\storys\\FinalPhase\\.

# GR-03: Serve pre-roll audio ads to free users before playback

## Metadata
- Stage: Stage 1 - Founder Priorities
- Epic: Free-Tier Audio Ad Monetization
- Priority: 1 (1 = highest, 10 = lowest)
- Story Type: Founder Direct Ask
- Source Feature: GR-03
- Status: Done

## User Story
As a free-tier listener, I want a short audio ad before story playback starts, so that free listening remains viable while monetizing responsibly.

## Scope and Intent
This story is implementation-ready and should ship without unresolved product questions. If tradeoffs are required, follow the defaults in this document and escalate only if there is a blocking security, policy, or platform constraint.

## Implementation Contract

### Product Behavior (must deliver)
- Request an ad decision at playback start for free users.
- Play pre-roll ad before episode playback when ad fill succeeds.
- Skip ads entirely for active Pro entitlement users.
- If ad fails or times out, continue to content with minimal delay.

### Technical Implementation (must deliver)
- Integrate ad decision service into playback startup state machine.
- Add timeout and fallback path so ad systems cannot deadlock playback.
- Enforce frequency caps via remote config and local counters.
- Maintain audio focus transitions between ad and episode playback.

### Data and Configuration
- Feature flag key: `feature.gr_03.enabled`.
- Rollout default: disabled in production until QA sign-off.
- Tier policy: Free tier only; Pro remains ad-free.
- Persist ad request/fill/start/complete/fail events.
- Persist frequency-cap counters by session/day.
- Remote config keys for cooldown and cap thresholds.

### UX Surfaces
- Primary surface: Playback start flow
- Must include deterministic loading, empty, success, and error states.
- Empty-state copy must avoid misleading calls-to-action.

### Analytics and Observability
- Emit `preroll_requested`, `preroll_played`, `preroll_failed`, `content_playback_started`.
- Track playback-start success before/after ad insertion.
- Track free-tier revenue proxy per active listener.

## Acceptance Criteria
1. Feature remains hidden in production when `feature.gr_03.enabled` is disabled.
2. When `feature.gr_03.enabled` is enabled, users can complete the core flow for `Serve pre-roll audio ads to free users before playback` from the defined surface.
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
- Monetization service
- Entitlement state
- Player runtime

## Out of Scope
- Mid-roll ads
- Video ad inventory

## Definition of Done
- Behavior matches this spec without unresolved TODOs.
- Required code, configs, and docs are updated in the implementation PR.
- QA checklist is complete with evidence in PR.
- Rollout and rollback strategy are documented if feature flag is being enabled.

