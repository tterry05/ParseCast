# ThreadCast Key & Secret Setup Guide

This guide covers the minimum setup for running ThreadCast locally, plus optional production keys.

## 1) Required for local app testing

Set these in `.env.local`:

```env
EXPO_PUBLIC_SUPABASE_URL=
EXPO_PUBLIC_SUPABASE_ANON_KEY=
EXPO_PUBLIC_HCAPTCHA_SITE_KEY=
# Optional, defaults to https://hcaptcha.com
EXPO_PUBLIC_HCAPTCHA_BASE_URL=
```

These are required for captcha-gated anonymous auth bootstrap, profile sync, and edge-function calls.

## 2) Required for Supabase Edge Functions

Set these in Supabase Edge Function secrets:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `GEMINI_API_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` **or** `SERVICE_ROLE_KEY`

If your Supabase project blocks secret names containing `supabase`, use `SERVICE_ROLE_KEY`.

CLI example:

```bash
supabase secrets set SUPABASE_URL=... SUPABASE_ANON_KEY=... GEMINI_API_KEY=... SERVICE_ROLE_KEY=...
```

## 3) Optional for monetization (safe to leave blank in dev)

RevenueCat:

- `EXPO_PUBLIC_REVENUECAT_APPLE_KEY`
- `EXPO_PUBLIC_REVENUECAT_GOOGLE_KEY`

AdMob:

- `EXPO_PUBLIC_ADMOB_IOS_APP_ID`
- `EXPO_PUBLIC_ADMOB_ANDROID_APP_ID`
- `EXPO_PUBLIC_ADMOB_IOS_BANNER_ID`
- `EXPO_PUBLIC_ADMOB_ANDROID_BANNER_ID`
- `EXPO_PUBLIC_ADMOB_IOS_INTERSTITIAL_ID`
- `EXPO_PUBLIC_ADMOB_ANDROID_INTERSTITIAL_ID`

The app now degrades gracefully if these are empty during early testing.

## 4) Owner/admin bootstrap script

For `scripts/grant-admin.ts`, set:

- `EXPO_PUBLIC_SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY` **or** `SERVICE_ROLE_KEY`
- `ALLOW_OWNER_BOOTSTRAP=true`

Example:

```powershell
$env:EXPO_PUBLIC_SUPABASE_URL="https://<project-ref>.supabase.co"
$env:SERVICE_ROLE_KEY="<service-role-key>"
$env:ALLOW_OWNER_BOOTSTRAP="true"

# Preferred (flags)
npm run grant-admin -- --user-id <uuid> --role owner

# Legacy/alternative (positional arguments)
npm run grant-admin -- <uuid> owner
```

Unset the bootstrap guard after use.

## 5) Security reminders

- Never commit `.env.local` or real keys.
- Keep service role and Gemini keys server-side only.
- Rotate any leaked key immediately.
