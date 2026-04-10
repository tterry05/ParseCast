# LC-13: Rationalize orphan tables including device_trial and admin_*

## Metadata

- Stage: LastChanges Phase
- Epic: Database Rationalization
- Priority: 1
- Story Type: Refactoring
- Status: Pending
- Depends On: LC-12

## User Story

As a maintainer, I want unused database tables removed or merged so that schema complexity and risk are reduced.

## Scope

Based on LC-12 evidence, deprecate/drop/merge tables that are not required, with an explicit decision for each `admin_*` table and for `device_trail`/`device_trial`. Preserve required data via migrations when needed. Keep only essential admin persistence paths, with `app_control_config` as primary control table unless clear exceptions are justified.

## Intended Files

- `supabase/migrations/*.sql`
- `supabase/functions/_shared/config.ts`
- `src/types/supabase.generated.ts`
  _(Limit context to these files if possible)_

## Validation Checkpoint

- [x] Supabase MCP confirms removed/merged tables are no longer active schema surface.
- [x] `app_control_config` remains authoritative for admin config state.
- [x] Type generation/contracts compile without references to removed tables.

