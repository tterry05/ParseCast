# UAT-01: Fix Sign-In and Verification Bugs

## Metadata

- Stage: Phase 1
- Epic: UATTesting
- Priority: 1
- Story Type: Bug
- Status: Pending
- Depends On: none

## User Story

As a user, I want sign-in, verification, and resend-code actions to work without crashes so I can access my account reliably.

## Scope

- Fix the account screen so it calls the real resend method exposed by `ProfileService` instead of the missing `resendOtp` function.
- Fix the sign-in success path so it uses the `UserProfile` returned by `signInWithEmail` instead of reading `res.profile`.
- Keep the existing sign-up verification flow intact and preserve the current friendly auth error copy.
- Preserve the current bootstrap/session refresh behavior after auth actions so the app returns to a stable signed-in state.
- Keep the refactor-friendly service boundary intact; do not reintroduce monolithic auth logic.

## Intended Files

- `app/(tabs)/account.tsx`
- `src/services/profile.service.ts`
- `test/src/app/account.pending-verification.test.tsx`
- `test/src/app/account.delete-account.test.tsx`
- `test/src/services/parsecast.service.test.ts`
  _(Limit context to these files if possible)_

## Validation Checkpoint

- [ ] Run the account/auth Jest coverage that exercises sign-in, verification, and resend-code behavior.
- [ ] Run the repo typecheck and confirm the account screen no longer dereferences an undefined profile on successful sign-in.

