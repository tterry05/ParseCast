# ParseCast Supabase Auth SMTP Guide

Use this guide to configure production email verification for ParseCast auth.

## Scope

This applies to the current email/password flow used in:

- `src/services/parsecast.service.ts` (`signUpWithEmail`)
- `app/(tabs)/settings.tsx` (signup message shown in UI)

Current behavior is: user signs up, verifies by email, then signs in again from the app.

## Why this is required

Supabase default email delivery is only for testing. For real users, set **custom SMTP** in Supabase Auth.

## Recommended baseline

Use a transactional SMTP provider and a dedicated sender:

- sender domain: `auth.<your-domain>`
- sender address: `no-reply@auth.<your-domain>`
- sender name: `ParseCast`

Resend works well with Supabase (`smtp.resend.com`), but any provider with stable SMTP credentials is valid.

## Configure SMTP in Supabase

1. In Supabase Dashboard, open **Authentication -> Email**.
2. Open **SMTP Settings** and enable custom SMTP.
3. Fill provider values:
   - Sender email: `no-reply@auth.<your-domain>`
   - Sender name: `ParseCast`
   - Host: provider SMTP host (Resend: `smtp.resend.com`)
   - Port: provider SMTP port (Resend commonly uses `465`)
   - Username: provider SMTP username (Resend: `resend`)
   - Password: provider SMTP/API key
4. Save settings.
5. Ensure **Confirm email** remains enabled.

## Update auth email template copy

In **Authentication -> Email Templates** (signup confirmation), keep copy short and explicit:

- “Confirm your email.”
- “After confirming, return to ParseCast and sign in.”

This matches the app flow and avoids deep-link assumptions.

## Verify end to end

1. Open ParseCast -> **Settings** tab.
2. Sign up with email and password.
3. Confirm the email arrives and link works.
4. Return to the app and sign in with the same credentials.

Expected result: account sign-in succeeds and user session is authenticated (not anonymous).

## Troubleshooting

- **Email address not authorized**  
  Custom SMTP is not active; re-check SMTP settings were saved.

- **No email delivered**  
  Verify sender domain DNS (SPF/DKIM) and check spam/quarantine.

- **429 on auth/email actions**  
  Adjust Supabase auth rate limits and reduce repeated resend attempts.

## Security notes

- Never put SMTP secrets, `SUPABASE_SERVICE_ROLE_KEY`, or `GEMINI_API_KEY` in client-exposed files.
- Keep service credentials in Supabase-managed secrets/admin systems only.

## Related docs

- [Supabase Update Quickstart](./QUICKSTART.md)
- [Supabase Workflow](./WORKFLOW.md)
- [Project Quick Start](../QUICKSTART.md)
- [Key & Secret Setup](../keys-setup-guide.md)

