# NN-01: Fix Authentication and Account Creation Bugs

## Metadata
- Stage: Phase 1
- Epic: NoMoreScope
- Priority: 1
- Story Type: Bug
- Status: Pending
- Depends On: none

## User Story
As a user, I want reliable authentication so that I can sign in securely and cannot create duplicate accounts.

## Scope
- Fix the issue where signing in with an existing account fails with `permission denied for table user_quotas`. Check the Row Level Security (RLS) policies for `user_quotas` in Supabase.
- Fix the issue where a user can create an account even if the email is already used. Ensure that duplicate email signups are correctly handled and prevented with an appropriate error message to the user.

## Intended Files
- `src/features/auth/...`
- `src/services/profile.service.ts`
- `supabase/migrations/...`

## Validation Checkpoint
- [ ] Attempt to create an account with an already existing email and verify it fails with a user-friendly message.
- [ ] Attempt to sign in with a valid account and verify no `user_quotas` permission error occurs.