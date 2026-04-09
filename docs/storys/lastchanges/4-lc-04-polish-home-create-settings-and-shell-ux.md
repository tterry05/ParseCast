# LC-04: Ensure retained config keys are fully implemented

## Metadata

- Stage: LastChanges Phase
- Epic: Admin Config Runtime Integrity
- Priority: 2
- Story Type: Bug
- Status: In Progress
- Depends On: LC-02

## User Story

As a maintainer, I want every remaining admin config key to map to real runtime behavior so that configuration is predictable and trustworthy.

## Scope

For each key retained in LC-02, verify end-to-end usage in edge functions and client logic. Any key without real runtime behavior must be removed from the schema and admin UI. Explicitly confirm behavior for preroll-related settings and ad reward settings, and eliminate stale knobs that are not fully implemented.

## Intended Files

- `supabase/functions/generate-audio/handler.ts`
- `supabase/functions/_shared/generation-engine.ts`
- `supabase/functions/record-play/index.ts`
- `supabase/functions/revenuecat-webhook/index.ts`
- `src/config/client-toggles.ts`
  _(Limit context to these files if possible)_

## Validation Checkpoint

- [ ] Every retained key is referenced by active runtime paths and has a deterministic effect.
- [ ] Removed keys are absent from config helpers and admin payload parsing.
- [ ] `npx jest --runInBand --runTestsByPath test\src\supabase\functions\revenuecat-webhook.test.ts`

