> ⚠️ **NON-AUTHORITATIVE HISTORICAL PLANNING DOCUMENT**
>
> This file is archived for historical context only and is not current implementation guidance.
> Original path: docs\storys\stage-1-founder-priorities\epic-2-home-navigation-and-ux\1-place-hot-stories-directly-under-home-input-cta.md
> Authoritative references: docs\\CURRENT_STATE_SUMMARY.md and active stories in docs\\storys\\FinalPhase\\.

# GR-02: Place Hot Stories directly under home input CTA

## Metadata
- Stage: Stage 1 - Founder Priorities
- Epic: Home UX and Navigation
- Priority: 1 (1 = highest, 10 = lowest)
- Story Type: Founder Direct Ask
- Source Feature: GR-02
- Status: Done

## User Story
As a home-screen user, I want Hot Stories to appear right under the Reddit URL input, so that discovery is immediate without extra navigation.

## Scope and Intent
This story is implementation-ready and should ship without unresolved product questions. If tradeoffs are required, follow the defaults in this document and escalate only if there is a blocking security, policy, or platform constraint.

## Implementation Contract

### Product Behavior (must deliver)
- Home order must be: header, input CTA, Hot Stories row, then remaining sections.
- Hot Stories row must have deterministic loading and empty states.
- Each card must navigate to Hot Stories detail context or generation action.
- Layout must remain stable with safe-area and keyboard interactions.

### Technical Implementation (must deliver)
- Reorder sections in home route while preserving existing data hooks.
- Avoid duplicate fetch calls on rapid tab changes.
- Keep card rendering performant with horizontal list constraints.
- Update visual test baselines for section order.

### Data and Configuration
- Feature flag key: `feature.gr_02.enabled`.
- Rollout default: disabled in production until QA sign-off.
- Tier policy: Applies to all users.
- No schema change required.
- Optional config key for number of cards shown on home row.

### UX Surfaces
- Primary surface: Home tab layout
- Must include deterministic loading, empty, success, and error states.
- Empty-state copy must avoid misleading calls-to-action.

### Analytics and Observability
- Track `home_hot_stories_impression` and `home_hot_story_click`.
- Track change in home-to-hot-stories navigation rate.
- Track generation starts from Home Hot Stories cards.

## Acceptance Criteria
1. Feature remains hidden in production when `feature.gr_02.enabled` is disabled.
2. When `feature.gr_02.enabled` is enabled, users can complete the core flow for `Place Hot Stories directly under home input CTA` from the defined surface.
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
- Home route
- Hot Stories fetch hook

## Out of Scope
- Full home redesign
- Recommendation model changes

## Definition of Done
- Behavior matches this spec without unresolved TODOs.
- Required code, configs, and docs are updated in the implementation PR.
- QA checklist is complete with evidence in PR.
- Rollout and rollback strategy are documented if feature flag is being enabled.

