# LP-14: Fix Signup Email and Captcha Resend Errors

## Metadata
- Stage: Launch Phase
- Epic: Bug Fix
- Priority: 2
- Story Type: Launch Execution
- Status: Ready
- Depends On: none

## User Story
As a new user, I want to receive my signup confirmation email and be able to resend it without errors, so I can successfully create my account.

## Scope
- Investigate and fix the error `resendSignupCode.captcha.verify.request.failure` during account creation.
- Resolve the issue where signup fails and the resend button triggers an error instead of sending a new email.

## Acceptance Criteria
- [ ] Signup email is delivered reliably.
- [ ] Resend email code functionality works correctly without captcha errors.

## Live Session Logs
- (Pending)