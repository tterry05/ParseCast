# LC-02: Refine app config schema to implemented controls only

## Metadata

- Stage: LastChanges Phase
- Epic: Admin Control Plane Cleanup
- Priority: 1
- Story Type: Refactoring
- Status: Done
- Depends On: LC-01

## User Story

As an admin, I want config storage and admin APIs to contain only implemented controls so that each toggle in the dashboard has a real effect and no ambiguous keys remain.

## Scope

Apply a Supabase migration and code updates so `app_control_config` and related config readers/writers represent only the approved controls from LC-01. Remove or deprecate unclear keys, including the explicitly flagged values, unless an implementation path is verified in active runtime code. Align admin update/read endpoints and generated types to the refined contract.

## Intended Files

- `supabase/migrations/*.sql`
- `supabase/functions/_shared/config.ts`
- `supabase/functions/admin-config-update/index.ts`
- `supabase/functions/config-client/index.ts`
- `src/types/supabase.generated.ts`
  _(Limit context to these files if possible)_

## Validation Checkpoint

- [x] Supabase MCP readback confirms removed keys are no longer part of active config payloads.
- [x] `npx jest --runInBand --runTestsByPath test\src\supabase\functions\admin-config-update.test.ts`
- [x] `npx jest --runInBand --runTestsByPath test\src\supabase\functions\config-client.test.ts`

## Implementation Plan (LC-02)

1. Audit current `app_control_config` schema contract in migration + shared function types and confirm the canonical keep/remove list from LC-01.
2. Add a new forward-safe migration that removes deprecated columns from `public.app_control_config`:
   - `story_intake_search_enabled`
   - `free_voice_allowlist`
   - `pro_voice_allowlist`
   - `emergency_stop_enabled`
   - `emergency_stop_message`
   - `banner_enabled`
   - `banner_starts_at`
   - `banner_expires_at`
   - `banner_duration_seconds`
   - `free_library_max_items`
   - `pro_library_max_items`
3. Harden config readers in `supabase/functions/_shared/config.ts` so payload generation is key-whitelisted to the canonical contract and cannot leak drift/deprecated columns from `select("*")`.
4. Narrow admin config writer support in `supabase/functions/admin-config-update/index.ts` to the approved controls from LC-01 and remove legacy compatibility branches for deprecated keys.
5. Validate alignment:
   - run required Jest suites for `admin-config-update` and `config-client`
   - use Supabase MCP SQL readback to confirm removed keys are absent from active `app_control_config` payloads
6. Update this story and `docs/storys/lastchanges/mastercontrol.md` with implementation and validation evidence.

## Implementation Notes

- Added `supabase/migrations/20260410130000_lc02_refine_app_control_config_contract.sql` to drop deprecated `public.app_control_config` columns identified in LC-01:
  - `story_intake_search_enabled`
  - `free_voice_allowlist`
  - `pro_voice_allowlist`
  - `emergency_stop_enabled`
  - `emergency_stop_message`
  - `banner_enabled`
  - `banner_starts_at`
  - `banner_expires_at`
  - `banner_duration_seconds`
  - `free_library_max_items`
  - `pro_library_max_items`
- Hardened `supabase/functions/_shared/config.ts` by changing `buildConfigEntries` to use a canonical whitelist (`APP_CONTROL_CONFIG_KEYS`) so deprecated/drift columns can no longer leak through `config-client` payloads.
- Narrowed `supabase/functions/admin-config-update/index.ts` writer support to the approved LC-01 keys and removed legacy compatibility branches for retired keys.
- `src/types/supabase.generated.ts` already matched the canonical contract; no additional type changes were required.

## Validation Evidence

- Supabase MCP migration applied: `lc02_refine_app_control_config_contract` on project `rlusbqxbsmueiwlfancr` ✅
- Supabase MCP readback query for removed key set returned `[]` (no deprecated keys remain in active payload) ✅
- `npx jest --runInBand --runTestsByPath test\src\supabase\functions\admin-config-update.test.ts` ✅ (9/9 passing)
- `npx jest --runInBand --runTestsByPath test\src\supabase\functions\config-client.test.ts` ✅ (6/6 passing)
- `npm run --silent typecheck` ✅

