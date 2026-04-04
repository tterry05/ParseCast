# FP-14: Fix signup email and captcha resend failure

## Metadata
- Stage: Final Phase
- Epic: Auth & Onboarding
- Priority: 1
- Story Type: Final Phase Execution
- Status: Ready
- Depends On: none

## User Story
As a new user, I want to reliably receive a signup confirmation email and be able to resend the code if needed, so that I can complete my registration.

## Scope and Intent
Fix the onboarding failure where signup emails are not arriving and the "Resend Code" button fails with a captcha verification error.

## Implementation Contract

### Product Behavior
- Users receive the Supabase OTP email upon signup.
- Resend Code button works and successfully sends a new email.
- Captcha challenges are handled correctly during the resend flow.

### Technical Implementation
- Investigate `ProfileService.resendSignUpCode` in `src/services/parsecast.service.ts`.
- Check why `captcha verification process failed` is occurring (likely missing or stale token during resend).
- Verify Supabase SMTP settings in the dashboard (requires human check or log deep-dive).

## Acceptance Criteria
1. Signup flow completes successfully.
2. Resend Code flow is robust and captcha-compliant.
