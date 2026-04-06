# IMP-10: Split Profiles into Identity vs Transient State

## Metadata
- Stage: Improvement Phase
- Epic: Database & Schema Optimization
- Priority: 1
- Story Type: Refactoring
- Status: Completed
- Depends On: none

## User Story
As a backend developer, I want to separate user identity and role-based metadata from transient, high-churn quota state to reduce table bloat and lock contention.

## Scope
- Add a dedicated `public.user_quotas` table for high-churn usage/credit state.
- Backfill existing user quota/credit counters from `public.profiles`.
- Ensure authenticated quota/credit reads and writes flow through `user_quotas`.
- Keep profile identity/plan/premium metadata in `profiles` while preserving compatibility.

## Acceptance Criteria
- [x] `user_quotas` exists with quota/credit counters and is backfilled from existing users.
- [x] Authenticated quota and entitlement counters are sourced from `user_quotas` instead of direct `profiles` writes.
- [x] Profile hydration merges identity metadata (`profiles`) with runtime quota state (`user_quotas`).

## Implementation Summary
- Added migration `supabase/migrations/20260407133000_imp10_user_quotas_split_and_rls.sql`:
  - Creates `public.user_quotas` with constraints/indexes.
  - Backfills rows from `public.profiles`.
  - Adds `ensure_user_quota_row(...)` and profile insert sync trigger.
  - Rewrites `get_generation_char_quota(...)` and `reward_generation_char_quota(...)` user paths to use `user_quotas`.
- Updated authenticated quota consumers to read `user_quotas`:
  - `supabase/functions/generate-audio/handler.ts`
  - `supabase/functions/generation-jobs/index.ts`
  - `supabase/functions/check-entitlement/index.ts`
  - `supabase/functions/revenuecat-webhook/index.ts`
- Updated `src/services/profile.service.ts` to upsert/query `user_quotas` and merge quota state into the app-facing profile model.

## Verification
- `npm run --silent typecheck`
- `npm test -- --runInBand --watchAll=false`
- `npm run --silent test:smoke`
