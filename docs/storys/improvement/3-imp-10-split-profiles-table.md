# IMP-10: Split Profiles into Identity vs Transient State

## Metadata
- Stage: Improvement Phase
- Epic: Database & Schema Optimization
- Priority: 1
- Story Type: Refactoring
- Status: Pending
- Depends On: none

## User Story
As a backend developer, I want to separate user identity and role-based metadata from transient, high-churn quota state to reduce table bloat and lock contention.

## Scope
- Design the `user_quotas` table to house:
  - `daily_chars_used`
  - `daily_char_limit`
  - `ad_reward_chars`
  - `last_reset_at`
- Migrate the columns from `public.profiles`.
- Update Supabase triggers and functions (e.g., `reserve_generation_quota`) to use the new table.

## Acceptance Criteria
- [ ] `profiles` table is simplified (id, role, plan_tier, created_at).
- [ ] `user_quotas` table handles all character tracking.
- [ ] Performance benchmarks show reduced lock contention on the profiles table.
