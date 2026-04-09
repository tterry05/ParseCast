# LC-01: Audit admin controls vs app config contract

## Metadata

- Stage: LastChanges Phase
- Epic: Admin Control Plane Cleanup
- Priority: 1
- Story Type: Refactoring
- Status: In Progress
- Depends On: none

## User Story

As a product operator, I want a clear mapping between admin screen controls and `app_control_config` so that the dashboard only exposes controls that are understood and supported.

## Scope

Use Supabase MCP to read `public.app_control_config` and inventory every key currently stored. Audit the ParseCastWeb admin surfaces and create a keep/remove matrix that identifies exactly which controls are on the current admin screen. Flag confusing or unclear controls called out by product (`storage_tier_bucket`, `storage_generation_tier`, `cache_presidence`, `storage_probe_enabled`, `session_dianostics`, `ad_reward_char_increment`, and `preroll_*`) and classify each as either remove or explicitly implement.

The audit must respect scope boundaries: web/admin edits in `projects/parsecastweb`, DB/config edits in repository `supabase` directories.

## Intended Files

- `projects/parsecastweb/src/lib/admin-dashboard.ts`
- `projects/parsecastweb/src/lib/report-issues.ts`
- `supabase/functions/_shared/config.ts`
- `supabase/migrations/20260409000000_rebuild_admin_config_backend.sql`
  _(Limit context to these files if possible)_

## Validation Checkpoint

- [ ] Supabase MCP query output shows the full current `app_control_config` keyset.
- [ ] A keep/remove contract is captured and references only current admin-screen controls.
- [ ] `npx jest --runInBand --runTestsByPath test\src\projects\parsecastweb\report-issues-lib.test.ts`

