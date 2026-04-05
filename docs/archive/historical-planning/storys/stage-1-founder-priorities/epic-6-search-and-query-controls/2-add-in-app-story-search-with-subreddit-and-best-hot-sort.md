> ⚠️ **NON-AUTHORITATIVE HISTORICAL PLANNING DOCUMENT**
>
> This file is archived for historical context only and is not current implementation guidance.
> Original path: docs\storys\stage-1-founder-priorities\epic-6-search-and-query-controls\2-add-in-app-story-search-with-subreddit-and-best-hot-sort.md
> Authoritative references: docs\\CURRENT_STATE_SUMMARY.md and active stories in docs\\storys\\FinalPhase\\.

# GR-09: Add in-app story search with subreddit and best/hot sort

## Metadata
- Stage: Stage 1 - Founder Priorities
- Epic: Search and Query Controls
- Priority: 2 (1 = highest, 10 = lowest)
- Story Type: Founder Direct Ask
- Source Feature: GR-09
- Status: Done

## User Story
As a user without a direct Reddit URL, I want to search by title, choose subreddit, and use best/hot sorting, so that I can find stories to listen to directly in-app.

## Scope and Intent
This story is implementation-ready and should ship without unresolved product questions. If tradeoffs are required, follow the defaults in this document and escalate only if there is a blocking security, policy, or platform constraint.

## Implementation Contract

### Product Behavior (must deliver)
- Search UI must include query input, optional subreddit filter, and `best`/`hot` sort selector.
- Show result list with one-tap generate/listen action.
- Free users get default 3 searches/day; Pro gets higher or unlimited via config.
- Show explicit remaining-search quota and reset time in UI.

### Technical Implementation (must deliver)
- Add typed search endpoint integration and client service.
- Debounce input and cache short-lived responses.
- Normalize search params and enforce type-safe request schema.
- Gracefully handle provider/API errors with actionable messages.

### Data and Configuration
- Feature flag key: `feature.gr_09.enabled`.
- Rollout default: disabled in production until QA sign-off.
- Tier policy: Free and Pro with tiered quotas.
- Search usage ledger table with immutable events.
- Remote config: free/pro daily search limits.
- Persist recent search history for quick rerun.

### UX Surfaces
- Primary surface: Search flow from home/discovery
- Must include deterministic loading, empty, success, and error states.
- Empty-state copy must avoid misleading calls-to-action.

### Analytics and Observability
- Track `search_submitted`, `search_results_loaded`, `search_result_selected`.
- Track search-to-generation conversion.
- Track quota-hit events and reset-window behavior.

## Acceptance Criteria
1. Feature remains hidden in production when `feature.gr_09.enabled` is disabled.
2. When `feature.gr_09.enabled` is enabled, users can complete the core flow for `Add in-app story search with subreddit and best/hot sort` from the defined surface.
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
- Search edge API
- Quota service
- Home/discovery UI

## Out of Scope
- Semantic/vector search engine
- Cross-app web search

## Definition of Done
- Behavior matches this spec without unresolved TODOs.
- Required code, configs, and docs are updated in the implementation PR.
- QA checklist is complete with evidence in PR.
- Rollout and rollback strategy are documented if feature flag is being enabled.

