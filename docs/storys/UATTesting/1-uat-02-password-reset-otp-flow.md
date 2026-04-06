# UAT-02: Add Password Reset OTP Flow

## Metadata

- Stage: Phase 1
- Epic: UATTesting
- Priority: 2
- Story Type: Feature
- Status: Pending
- Depends On: UAT-01

## User Story

As a user who forgot my password, I want to request a recovery code and set a new password inside the app so I can regain access without leaving the app.

## Scope

- Add an in-app password reset path on the account screen.
- Send a recovery OTP to the email the user enters.
- Add a verification step that accepts the OTP and a new password.
- Keep sign-in and sign-up behavior unchanged.
- Surface clear loading and error states and preserve the current auth/session bootstrap flow.
- Use explicit service methods and typed results; do not add silent fallbacks.

## Intended Files

- `app/(tabs)/account.tsx`
- `src/services/profile.service.ts`
- `src/services/index.ts`
- `test/src/app/account.pending-verification.test.tsx`
- `test/src/services/parsecast.service.test.ts`
  _(Limit context to these files if possible)_

## Validation Checkpoint

- [ ] Run targeted Jest coverage for the account screen and profile service reset flow.
- [ ] Run the repo typecheck and confirm the recovery-code path and new-password step compile cleanly.

