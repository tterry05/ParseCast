# FP-01: Remove stale search quota backend artifacts

## Metadata
- Stage: Final Phase
- Epic: Final Cleanup and Validation
- Priority: 1 (1 = highest, 10 = lowest)
- Story Type: Final Phase Execution
- Source Feature: FP-01
- Status: Ready
- Depends On: none
- Can Run In Parallel With: FP-02
- Unblocks: FP-03

## User Story
As a release maintainer, I want stale search-quota backend artifacts removed from the retired search flow, so that the shipped MVP backend only contains active quota systems.

## Scope and Intent
This story removes search-quota-only backend leftovers from Supabase schema/config surfaces. It must not change active generation quota behavior (`usage-quota`, generation character budgets, rewarded grants).  
Assumption: deployed environments may have already applied earlier migrations, so cleanup must be forward-only and migration-safe.

## Implementation Contract (next-agent execution plan)

### Product Behavior (must deliver)
- No user-facing flow is reintroduced for in-app search.
- No regressions to active generation quota behavior in Create/generation flows.
- Search-quota-specific quota errors are no longer possible because the retired subsystem is fully removed.

### Technical Implementation (must deliver)
- Audit and remove quota artifacts originally introduced for retired search flow in:
  - `supabase\migrations\20260327001000_search_quota_and_abuse_controls.sql`
  - `supabase\migrations\20260404184500_drop_search_quota_and_abuse_infra.sql`
- Implement a forward migration under `supabase\migrations\` that removes quota-only objects (without removing abuse-control objects in this story):
  - `public.search_usage_counters`
  - `public.search_usage_ledger`
  - `public.resolve_search_daily_limit(text)`
  - `public.get_search_quota(text, text, text)`
  - `public.reserve_search_quota(text, text, text, text, text, text, text)`
- Keep abuse-control objects (`check_search_abuse`, `search_abuse_*`, `search_request_events`) for FP-03.
- Reconcile split-ordering so FP-03 can execute independently after FP-01 (do not require coupled teardown in one migration file).
- If schema contracts change, regenerate and commit updated DB types (`src\types\supabase.generated.ts`).

### Data and Configuration
- Remove only retired search-quota config keys:
  - `search_daily_limit_free`
  - `search_daily_limit_pro`
  - `search_results_limit`
  - `search_query_retry_max`
  - `search_query_retry_delay_ms`
- Remove retired quota-facing feature flag: `feature.gr_09.enabled`.
- Explicitly preserve active generation quota keys (`hard_daily_limit`, `count_cache_hit_as_usage`, `admin_rate_limit_exempt`).
- Do not invent or hardcode secret env values.

### UX Surfaces
- No direct UI changes are expected.
- Indirectly improves reliability by removing dead backend pathways that could confuse diagnostics.
- Create/Home/Library behavior must remain unchanged from current shipped baseline.

### Analytics and Observability
- Capture migration evidence in PR notes (objects dropped, keys removed, timestamps).
- Run repository search proof that runtime code no longer references removed search-quota DB objects.
- Confirm no edge function logs reference removed RPCs post-migration rollout.

## Acceptance Criteria
1. FP-01 is executable independently (`Depends On: none`).
2. Search-quota tables/functions listed in this story are removed through forward migrations.
3. Retired quota keys (`search_daily_limit_*`, `search_results_limit`, retry keys) are absent from active config state.
4. `feature.gr_09.enabled` is retired from active feature-flag/config usage.
5. Active generation quota paths (`usage-quota`, character quota flows) still function unchanged.
6. Any schema-type fallout is resolved in generated types and typecheck remains compatible.
7. FP-03 can begin without reworking FP-01 migration decisions.

## QA Checklist
- [ ] Verified dependency gate: FP-01 starts with no prerequisite stories.
- [ ] Migration diff clearly isolates quota-only removals from abuse-control removals.
- [ ] `rg` proof collected for removed quota RPC/table names across `src\`, `supabase\functions\`, and tests.
- [ ] Generated DB types refreshed if migration changes required it.
- [ ] Validation notes include before/after object inventory.

## Dependencies
- None. This is an entry story for backend cleanup sequencing.

## Out of Scope
- Removing retired search plumbing files/directories (`search-story`, `submit-story`) handled by FP-02.
- Removing abuse-control infrastructure handled by FP-03.
- Full suite validation gates (FP-05 and FP-06).

## Definition of Done
- Search-quota backend artifacts are removed with migration-safe, forward-only changes.
- Active generation quota behavior remains intact.
- Cleanup evidence is documented clearly enough to unblock FP-03.
