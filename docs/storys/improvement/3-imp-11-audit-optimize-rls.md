# IMP-11: Audit and Optimize RLS for New Tables

## Metadata
- Stage: Improvement Phase
- Epic: Database & Schema Optimization
- Priority: 2
- Story Type: Refactoring
- Status: Completed
- Depends On: IMP-10

## User Story
As a security-conscious developer, I want to audit and optimize Row-Level Security (RLS) for all tables, particularly after the profiles/quota split.

## Scope
- Apply optimized RLS policy patterns:
  - Wrap `auth.uid()` in `SELECT` to prevent per-row evaluation.
  - Audit all `SELECT`, `INSERT`, `UPDATE`, `DELETE` policies.
  - Implement strict policies for the new `user_quotas` table.

## Acceptance Criteria
- [x] `user_quotas` table is protected with authenticated own-row select policy and anonymous-user guard.
- [x] Table/function grants follow least-privilege defaults (authenticated select only; service role writes/executes).
- [x] RLS-sensitive quota flows continue to pass application validation after migration rollout.

## Implementation Summary
- Implemented RLS and privilege hardening in `supabase/migrations/20260407133000_imp10_user_quotas_split_and_rls.sql`:
  - `alter table public.user_quotas enable row level security`
  - Policy `user_quotas_select_own` uses `(select auth.uid()) = user_id` plus non-anonymous JWT guard.
  - Revokes broad access from `anon`/`authenticated`; grants `select` only to `authenticated`; grants full access to `service_role`.
  - Restricts `ensure_user_quota_row`, `get_generation_char_quota`, and `reward_generation_char_quota` execution to `service_role`.
- Updated quota writes in edge functions to use service-role paths against `user_quotas` to align with policy boundaries.

## Verification
- `npm run --silent typecheck`
- `npm test -- --runInBand --watchAll=false`
- `npm run --silent test:smoke`
