# UAT-05: Rebuild the Admin Config Backend

## Metadata

- Stage: Phase 4
- Epic: UATTesting
- Priority: 5
- Story Type: Refactoring
- Status: Pending
- Depends On: none

## User Story

As an admin, I want a smaller, reliable config backend so app-control settings are stored in a clean schema and do not depend on the current overloaded remote-config table.

## Scope

- Replace the current remote-config shape with a fresh backend schema that only keeps the app-control settings the product still needs.
- Keep AI model settings, voice cache safety, default voice, admin bypass rate limit, and the current app-control toggles.
- Remove obsolete config keys and seed production-safe defaults for a working app.
- Update the config-client and admin update functions to read and write the new schema.
- Preserve cache invalidation and logging behavior so config changes propagate cleanly.

## Intended Files

- `supabase/migrations/*`
- `supabase/functions/config-client/index.ts`
- `supabase/functions/admin-voice-policy-update/index.ts`
- `supabase/functions/admin-rate-policy-update/index.ts`
- `supabase/functions/_shared/config.ts`
- `supabase/functions/generate-audio/handler.ts`
- `supabase/functions/generation-jobs/index.ts`
- `supabase/functions/check-entitlement/index.ts`
- `supabase/functions/revenuecat-webhook/index.ts`
- `test/src/supabase/functions/**`
  _(Limit context to these files if possible)_

## Validation Checkpoint

- [ ] Run the targeted Supabase/function tests for config readers and writers.
- [ ] Run the repo typecheck after the schema and API updates.

