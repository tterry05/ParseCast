# LC-16: Harden RLS policies across all production tables

## Metadata

- Stage: LastChanges Phase
- Epic: Security Hardening
- Priority: 1
- Story Type: Bug
- Status: Pending
- Depends On: LC-12

## User Story

As a platform owner, I want strong RLS policies on every relevant table so that improper reads/writes and attack paths are blocked.

## Scope

Review and harden table policies across Supabase for least-privilege access. Remove permissive or legacy policy gaps, align policy behavior with real app flows, and explicitly validate auth boundaries for user-owned and public surfaces.

## Intended Files

- `supabase/migrations/*.sql`
- `supabase/migrations/20260325171500_security_lint_fixes.sql`
- `supabase/migrations/20260331194500_rls_performance_and_fk_indexes.sql`
- `test/src/supabase/functions/*.security.test.ts`
  _(Limit context to these files if possible)_

## Validation Checkpoint

- [x] Supabase advisor/security checks are clean or have documented accepted exceptions.
- [x] Unauthorized read/write attempts fail as expected for sensitive tables.
- [x] `npx jest --runInBand --runTestsByPath test\src\supabase\functions\generate-audio.security.test.ts`
- [x] `npx jest --runInBand --runTestsByPath test\src\supabase\functions\generation-jobs.security.test.ts`

