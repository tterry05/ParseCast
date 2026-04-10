# LC-14: Simplify admin writes to SDK + RLS where feasible

## Metadata

- Stage: LastChanges Phase
- Epic: Admin Architecture Simplification
- Priority: 1
- Story Type: Refactoring
- Status: Pending
- Depends On: LC-13, LC-16

## User Story

As a maintainer, I want admin workflows to use normal Supabase SDK calls and strict RLS where possible so that we reduce edge-function sprawl and secret exposure risk.

## Scope

Audit admin-related edge functions and migrate eligible write paths to direct Supabase SDK usage protected by RLS/policies. Retain edge functions only where secrets or privileged server workflows are genuinely required. Document the final allowed exception list.

## Intended Files

- `projects/parsecastweb/src/lib/admin-dashboard.ts`
- `supabase/functions/admin-config-update/index.ts`
- `supabase/functions/admin-rate-policy-update/index.ts`
- `supabase/functions/admin-voice-policy-update/index.ts`
- `supabase/migrations/*.sql`
  _(Limit context to these files if possible)_

## Validation Checkpoint

- [x] Admin updates succeed through SDK+RLS for migrated paths.
- [x] Remaining admin edge functions are justified and documented as exceptions.
- [x] `npx jest --runInBand --runTestsByPath test\src\services\admin.service.test.ts`

