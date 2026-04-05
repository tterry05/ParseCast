> ⚠️ **NON-AUTHORITATIVE HISTORICAL PLANNING DOCUMENT**
>
> This file is archived for historical context only and is not current implementation guidance.
> Original path: docs\storys\stage-1-founder-priorities\epic-5-auth-and-session\2-move-sign-in-and-sign-up-to-a-dedicated-account-page.md
> Authoritative references: docs\\CURRENT_STATE_SUMMARY.md and active stories in docs\\storys\\FinalPhase\\.

# GR-06: Move sign in and sign up to a dedicated account page

## Metadata
- Stage: Stage 1 - Founder Priorities
- Epic: Auth and Session Reliability
- Priority: 2 (1 = highest, 10 = lowest)
- Story Type: Founder Direct Ask
- Source Feature: GR-06
- Status: Done

## User Story
As a anonymous user evaluating account creation, I want a dedicated account page instead of inline settings auth, so that the flow is simpler and less confusing.

## Scope and Intent
This story is implementation-ready and should ship without unresolved product questions. If tradeoffs are required, follow the defaults in this document and escalate only if there is a blocking security, policy, or platform constraint.

## Implementation Contract

### Product Behavior (must deliver)
- Create dedicated account screen for sign in, sign up, sign out, and status.
- Add clear CTA from Home and Settings to open account screen.
- Keep easy return via bottom tabs/back navigation.
- Replace inline settings form with concise account summary and navigation button.

### Technical Implementation (must deliver)
- Add route with strict typed form state and validation.
- Reuse existing auth/profile services to avoid duplicate logic.
- Preserve keyboard-safe behavior on iOS and Android.
- Track auth funnel analytics on this route.

### Data and Configuration
- Feature flag key: `feature.gr_06.enabled`.
- Rollout default: disabled in production until QA sign-off.
- Tier policy: Applies to all users.
- No required schema changes.
- Optional remote config keys for account CTA copy.

### UX Surfaces
- Primary surface: New account route + navigation entry points
- Must include deterministic loading, empty, success, and error states.
- Empty-state copy must avoid misleading calls-to-action.

### Analytics and Observability
- Track `account_screen_opened` and auth success/failure events.
- Track anonymous-to-authenticated conversion rate.
- Track drop-off stage in auth funnel.

## Acceptance Criteria
1. Feature remains hidden in production when `feature.gr_06.enabled` is disabled.
2. When `feature.gr_06.enabled` is enabled, users can complete the core flow for `Move sign in and sign up to a dedicated account page` from the defined surface.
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
- Routing configuration
- Auth services
- Settings/Home UI

## Out of Scope
- New third-party SSO provider integrations

## Definition of Done
- Behavior matches this spec without unresolved TODOs.
- Required code, configs, and docs are updated in the implementation PR.
- QA checklist is complete with evidence in PR.
- Rollout and rollback strategy are documented if feature flag is being enabled.

