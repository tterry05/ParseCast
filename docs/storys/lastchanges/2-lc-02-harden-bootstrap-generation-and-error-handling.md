# LC-02: Refine app config schema to implemented controls only

## Metadata

- Stage: LastChanges Phase
- Epic: Admin Control Plane Cleanup
- Priority: 1
- Story Type: Refactoring
- Status: In Progress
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

- [ ] Supabase MCP readback confirms removed keys are no longer part of active config payloads.
- [ ] `npx jest --runInBand --runTestsByPath test\src\supabase\functions\admin-config-update.test.ts`
- [ ] `npx jest --runInBand --runTestsByPath test\src\supabase\functions\config-client.test.ts`

