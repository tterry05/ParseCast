# IMP-11: Audit and Optimize RLS for New Tables

## Metadata
- Stage: Improvement Phase
- Epic: Database & Schema Optimization
- Priority: 2
- Story Type: Refactoring
- Status: Pending
- Depends On: IMP-10

## User Story
As a security-conscious developer, I want to audit and optimize Row-Level Security (RLS) for all tables, particularly after the profiles/quota split.

## Scope
- Apply optimized RLS policy patterns:
  - Wrap `auth.uid()` in `SELECT` to prevent per-row evaluation.
  - Audit all `SELECT`, `INSERT`, `UPDATE`, `DELETE` policies.
  - Implement strict policies for the new `user_quotas` table.

## Acceptance Criteria
- [ ] No performance regressions in RLS-heavy queries.
- [ ] `user_quotas` table is strictly protected (own rows only).
- [ ] Supabase CLI `lint` for RLS passes.
