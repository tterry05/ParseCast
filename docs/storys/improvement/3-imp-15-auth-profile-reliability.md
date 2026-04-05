# IMP-15: Auth & Profile Reliability (Sign-out, Deletion, Emails)

## Metadata
- Stage: Improvement Phase
- Epic: Auth & Profile Reliability
- Priority: 0 (Critical)
- Story Type: Bug Fix
- Status: Pending
- Depends On: none

## User Story
As a user, I want reliable authentication, account deletion, and email verification so I can manage my account without getting "stuck" in a limbo state.

## Scope
- **Sign-out Bug**: Fix the captcha verification failure during anonymous session bootstrap that happens on sign-out.
- **Account Deletion**: Solve the "limbo" state where an account is deleted but the app still shows the user as signed in.
- **Verification Guidance**: Improve the sign-in flow for unverified accounts. If they haven't verified, show guidance or resend the OTP email.
- **Email Reliability**: Fix the "Resend Code" email function (verified creating account works, but resend is broken).

## Implementation Steps
1. [ ] Debug `ProfileService#bootstrapAnonymousSession` in `parsecast.service.ts` to solve captcha verification failure on sign-out.
2. [ ] Audit the account deletion flow: ensure `supabase.auth.signOut()` is called immediately after a successful deletion.
3. [ ] Update the sign-in handler to check for `email_not_confirmed` errors and provide a "Resend Code" or "Verify Now" CTA.
4. [ ] Investigate the "Resend Code" email trigger in Supabase/App: verify SMTP settings and function invocation.

## Acceptance Criteria
- [ ] Users can sign out without captcha errors.
- [ ] Account deletion successfully signs the user out and clears all local state.
- [ ] Unverified users receive clear guidance during sign-in.
- [ ] Resend email function is verified and working.
