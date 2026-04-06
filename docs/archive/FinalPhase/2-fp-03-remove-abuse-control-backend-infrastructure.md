# FP-03: Remove abuse-control backend infrastructure

## Metadata
- Stage: Final Phase
- Epic: Final Cleanup and Validation
- Priority: 2 (1 = highest, 10 = lowest)
- Story Type: Final Phase Execution
- Source Feature: FP-03
- Status: Ready
- Depends On: FP-01
- Recommended Sequence: Execute immediately after FP-01

## User Story
As a release owner, I want retired search-abuse backend infrastructure removed after quota teardown, so that backend operations only retain abuse controls tied to active product surfaces.

## Scope and Intent
This story removes abuse-control objects that were built specifically for the retired search flow.  
Assumption: active protections (captcha gate, admin lockdown, auth checks, generation safety rules) remain in scope and must not be removed.

## Implementation Contract (next-agent execution plan)

### Product Behavior (must deliver)
- No search-abuse cooldown behavior remains because in-app search intake is retired.
- Active generation/auth anti-abuse protections continue to operate unchanged.
- Backend surface area is reduced without changing user-visible MVP behavior.

### Technical Implementation (must deliver)
- Start only after FP-01 is complete to avoid migration coupling/conflicts.
- Remove retired search-abuse DB artifacts via forward migration(s):
  - `public.search_abuse_blocks`
  - `public.search_abuse_events`
  - `public.search_request_events` (search-abuse event window table)
  - `public.check_search_abuse(text, text, text)`
- Ensure split cleanup sequencing remains deterministic relative to:
  - `supabase\migrations\20260327001000_search_quota_and_abuse_controls.sql`
  - quota cleanup outcomes from FP-01
- Audit references in tests and shared helpers for search-abuse-only object names.
- Regenerate Supabase types if migration deltas require it.

### Data and Configuration
- Remove retired search-abuse config keys:
  - `search_abuse_window_seconds`
  - `search_abuse_threshold`
  - `search_abuse_block_seconds`
- Remove retired search-abuse flag: `feature.gr_12.enabled`.
- Preserve active moderation/safety settings and generation policy keys.
- Do not invent or embed secret values.

### UX Surfaces
- No direct UI changes required.
- Ensure client error messaging is not dependent on search-abuse-specific `limitKind` payloads from retired endpoints.
- Home/Create/Library routes must remain stable.

### Analytics and Observability
- Capture migration evidence and post-cleanup object inventory in PR notes.
- Verify logs/telemetry no longer reference `check_search_abuse` or `search_abuse_*` objects.
- Document that active abuse controls still exist in current backend pathways.

## Acceptance Criteria
1. FP-03 cannot begin until FP-01 is complete (`Depends On: FP-01` enforced).
2. Search-abuse tables/functions listed in this story are removed through forward migrations.
3. Search-abuse remote_config keys and `feature.gr_12.enabled` are retired from active config state.
4. No active edge functions depend on removed search-abuse objects.
5. Active non-search abuse/safety controls remain intact.
6. Cleanup output is documented with enough detail for final validation stories (FP-05/FP-06).

## QA Checklist
- [ ] Dependency gate verified (FP-01 marked complete before FP-03 start).
- [ ] Migration diff shows abuse-only teardown, separate from FP-01 quota teardown.
- [ ] `rg` verification run for `check_search_abuse|search_abuse_|search_request_events|feature.gr_12.enabled`.
- [ ] If schema changed, generated type artifacts were refreshed and reviewed.
- [ ] PR notes include explicit “preserved active abuse controls” confirmation.

## Dependencies
- FP-01

## Out of Scope
- Quota artifact cleanup performed in FP-01.
- Search plumbing/config cleanup performed in FP-02.
- Final typecheck and full test suite execution (FP-05 and FP-06).

## Definition of Done
- Retired search-abuse infrastructure is removed in a dependency-safe sequence after FP-01.
- Active abuse/safety controls for shipped flows remain unaffected.
- FP-03 completion evidence is recorded for final validation handoff.

