# Resend Domain + Supabase SMTP Production Guide

Use this guide to finish email delivery setup for auth verification flows.

## 1) Target Outcome

- Resend domain is verified.
- Supabase Auth uses custom SMTP via Resend.
- Signup confirmation emails reliably deliver in production.

## 2) Existing baseline

- Project already includes SMTP guidance in:
  - `docs/supabase/SMTP_AUTH_EMAIL_GUIDE.md`
- App auth flow expects:
  - user signs up
  - confirms email
  - returns to app and signs in

## 3) Resend domain setup

1. Add your sending domain in Resend.
2. Add DNS records requested by Resend (SPF/DKIM and related verification records).
3. Wait until domain status is verified.
4. Create SMTP credentials/API key for sending.

Recommended sender:

- Domain: `auth.<your-domain>`
- Sender: `no-reply@auth.<your-domain>`

## 4) Supabase SMTP configuration

In Supabase Dashboard:

1. Go to Authentication -> Email -> SMTP settings.
2. Enable custom SMTP.
3. Fill:
   - Host: `smtp.resend.com`
   - Port: provider-recommended secure SMTP port
   - Username: `resend` (provider convention)
   - Password: your Resend SMTP/API credential
   - Sender email/name as above
4. Save and keep "Confirm email" enabled.

## 5) Email template alignment

Update confirmation template to match app behavior:

- Confirm email.
- Return to ParseCast app and sign in.

Avoid copy that implies unsupported deep-link behavior if not implemented.

## 6) Copilot implementation checklist (optional code updates)

- Verify sign-up and sign-in copy in app screens matches template flow.
- Add diagnostics/logging points for auth email failure visibility.
- Ensure no client-exposed file contains SMTP secrets.

## 7) Validation steps

- Test sign-up from fresh email addresses.
- Validate deliverability across major inbox providers.
- Validate link behavior and post-confirm sign-in success.
- Verify rate-limit behavior does not lock legitimate users.

## 8) Troubleshooting

- No email arriving:
  - check domain verification
  - check DNS propagation and spam/quarantine
  - confirm Supabase SMTP save succeeded
- "email not authorized"/default sender behavior:
  - custom SMTP likely not active

## 9) Launch completion criteria (Resend/SMTP)

- Production auth emails are domain-verified, consistently delivered, and support full signup completion.
