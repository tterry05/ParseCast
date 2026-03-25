# ThreadCast Key & Secret Setup Guide (Detailed)

This document explains **exactly** how to obtain, validate, and securely store every key required by this repository.

It is tailored to this project’s current configuration in `app.json` and project instructions.

---

## 0) Quick inventory of required values

### Client-visible values (`EXPO_PUBLIC_*`)

These are bundled into the mobile app at build time and are not secret in the cryptographic sense:

- `EXPO_PUBLIC_SUPABASE_URL`
- `EXPO_PUBLIC_SUPABASE_ANON_KEY`
- `EXPO_PUBLIC_REVENUECAT_APPLE_KEY`
- `EXPO_PUBLIC_REVENUECAT_GOOGLE_KEY`
- `EXPO_PUBLIC_ADMOB_IOS_APP_ID`
- `EXPO_PUBLIC_ADMOB_ANDROID_APP_ID`
- `EXPO_PUBLIC_ADMOB_IOS_BANNER_ID`
- `EXPO_PUBLIC_ADMOB_ANDROID_BANNER_ID`
- `EXPO_PUBLIC_ADMOB_IOS_INTERSTITIAL_ID`
- `EXPO_PUBLIC_ADMOB_ANDROID_INTERSTITIAL_ID`

### Server-only secrets (must NEVER be client-exposed)

- `GEMINI_API_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (or `SERVICE_ROLE_KEY` if your Supabase dashboard blocks `supabase` in secret name)

### Operational flag (not a third-party key)

- `ALLOW_OWNER_BOOTSTRAP=true` (only for owner/admin bootstrap script execution)

---

## 1) Supabase: get URL + anon key + service role key

### 1.1 Open your Supabase project

1. Go to: https://supabase.com/dashboard
2. Select your ThreadCast project.
3. In the left sidebar, open: **Settings → API**.

### 1.2 Copy the project URL

- Label in dashboard: **Project URL**
- Put into:
  - `EXPO_PUBLIC_SUPABASE_URL`

Format example:

```text
https://<project-ref>.supabase.co
```

### 1.3 Copy the anon key

- Label in dashboard: **anon / public key**
- Put into:
  - `EXPO_PUBLIC_SUPABASE_ANON_KEY`

### 1.4 Copy the service role key (server only)

- Label in dashboard: **service_role key**
- Put into Supabase Edge Function secrets as:
  - `SUPABASE_SERVICE_ROLE_KEY`

> Important: Do **not** put service role key in `.env.local` used by app runtime unless it is strictly local server tooling and never exposed to client bundles.

### 1.5 Validate Supabase values

- URL starts with `https://` and ends with `.supabase.co`
- anon key starts with `ey...` (JWT-style string) in most projects
- service role key is present only in server secret manager

---

## 2) Gemini API key

### 2.1 Create key

1. Go to: https://aistudio.google.com/apikey
2. Select or create the correct Google project.
3. Click **Create API key**.
4. Copy key.

### 2.2 Store key

- Supabase Edge Function secret:
  - `GEMINI_API_KEY`

### 2.3 Verify key

Recommended quick verification flow:

1. Set key in Supabase secrets.
2. Run your edge function in a non-production environment.
3. Confirm generation call returns success from Gemini.
4. If it fails, inspect function logs for auth/quota errors.

---

## 3) RevenueCat keys (iOS + Android)

### 3.1 Prepare apps in RevenueCat

1. Go to: https://app.revenuecat.com/
2. Open your project (or create one).
3. Add both platform apps:
   - iOS app
   - Android app

### 3.2 Find public SDK keys

In RevenueCat project settings / app settings:

- iOS public SDK key → `EXPO_PUBLIC_REVENUECAT_APPLE_KEY`
- Android public SDK key → `EXPO_PUBLIC_REVENUECAT_GOOGLE_KEY`

### 3.3 Verify keys

- Ensure keys are from the same RevenueCat project as your products/entitlements.
- Confirm entitlement ID in your app/spec (e.g., `pro_access`) exists in RevenueCat dashboard.

---

## 4) AdMob app IDs and ad unit IDs

Your `app.json` currently references these app IDs via the `react-native-google-mobile-ads` plugin:

- `EXPO_PUBLIC_ADMOB_ANDROID_APP_ID`
- `EXPO_PUBLIC_ADMOB_IOS_APP_ID`

### 4.1 Register apps in AdMob

1. Go to: https://admob.google.com/
2. Add/register:
   - iOS app
   - Android app

### 4.2 Copy app IDs

- iOS App ID (`ca-app-pub-...~...`) → `EXPO_PUBLIC_ADMOB_IOS_APP_ID`
- Android App ID (`ca-app-pub-...~...`) → `EXPO_PUBLIC_ADMOB_ANDROID_APP_ID`

### 4.3 Create ad units

Create at minimum:

- Banner ad unit for iOS → `EXPO_PUBLIC_ADMOB_IOS_BANNER_ID`
- Banner ad unit for Android → `EXPO_PUBLIC_ADMOB_ANDROID_BANNER_ID`
- Interstitial ad unit for iOS → `EXPO_PUBLIC_ADMOB_IOS_INTERSTITIAL_ID`
- Interstitial ad unit for Android → `EXPO_PUBLIC_ADMOB_ANDROID_INTERSTITIAL_ID`

### 4.4 Verify AdMob setup

- App IDs are in `app.json` env interpolation (already configured in this repo).
- Ad unit IDs are consumed where banners/interstitials are called in app logic.
- For development/testing, use test ad units until production readiness.

---

## 5) Where to store each value

## 5.1 Local app env file

Create/update:

```text
C:\Users\tommy\OneDrive\Desktop\Projects\PostCast\.env.local
```

Recommended template:

```env
# Supabase (client-safe)
EXPO_PUBLIC_SUPABASE_URL=
EXPO_PUBLIC_SUPABASE_ANON_KEY=

# RevenueCat (public SDK keys)
EXPO_PUBLIC_REVENUECAT_APPLE_KEY=
EXPO_PUBLIC_REVENUECAT_GOOGLE_KEY=

# AdMob app IDs
EXPO_PUBLIC_ADMOB_IOS_APP_ID=
EXPO_PUBLIC_ADMOB_ANDROID_APP_ID=

# AdMob ad unit IDs
EXPO_PUBLIC_ADMOB_IOS_BANNER_ID=
EXPO_PUBLIC_ADMOB_ANDROID_BANNER_ID=
EXPO_PUBLIC_ADMOB_IOS_INTERSTITIAL_ID=
EXPO_PUBLIC_ADMOB_ANDROID_INTERSTITIAL_ID=
```

### 5.2 Supabase Edge Function secrets

Set in Supabase Dashboard or CLI:

- `GEMINI_API_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (or `SERVICE_ROLE_KEY`)

CLI example:

```bash
supabase secrets set GEMINI_API_KEY=... SERVICE_ROLE_KEY=...
```

---

## 6) Owner/admin bootstrap flag usage

Part Two spec defines a controlled bootstrap safety flag:

- `ALLOW_OWNER_BOOTSTRAP=true`

Use only when intentionally running owner/admin grant scripts.

Example PowerShell:

```powershell
$env:ALLOW_OWNER_BOOTSTRAP="true"
# run owner bootstrap script here
```

After use, unset it.

```powershell
Remove-Item Env:ALLOW_OWNER_BOOTSTRAP
```

---

## 7) Security policy you should follow

1. Never commit `.env.local` or any real key file to git.
2. Keep server secrets only in secret managers (Supabase secrets, CI secrets).
3. Rotate keys immediately if accidentally exposed.
4. Never paste keys into issue trackers, chat screenshots, or logs.
5. Restrict dashboard access (Supabase, RevenueCat, AdMob, Google AI Studio) to least privilege.
6. Use separate projects/keys for dev vs production where possible.

---

## 8) Verification checklist (copy/paste)

- [ ] `EXPO_PUBLIC_SUPABASE_URL` set
- [ ] `EXPO_PUBLIC_SUPABASE_ANON_KEY` set
- [ ] `EXPO_PUBLIC_REVENUECAT_APPLE_KEY` set
- [ ] `EXPO_PUBLIC_REVENUECAT_GOOGLE_KEY` set
- [ ] `EXPO_PUBLIC_ADMOB_IOS_APP_ID` set
- [ ] `EXPO_PUBLIC_ADMOB_ANDROID_APP_ID` set
- [ ] `EXPO_PUBLIC_ADMOB_IOS_BANNER_ID` set
- [ ] `EXPO_PUBLIC_ADMOB_ANDROID_BANNER_ID` set
- [ ] `EXPO_PUBLIC_ADMOB_IOS_INTERSTITIAL_ID` set
- [ ] `EXPO_PUBLIC_ADMOB_ANDROID_INTERSTITIAL_ID` set
- [ ] `GEMINI_API_KEY` set in Supabase secrets
- [ ] `SUPABASE_SERVICE_ROLE_KEY` set in Supabase secrets
- [ ] `ALLOW_OWNER_BOOTSTRAP` only used temporarily when needed
- [ ] `.env.local` is gitignored

---

## 9) Common mistakes to avoid

- Using `SUPABASE_SERVICE_ROLE_KEY` in client code.
- Confusing AdMob **App ID** with AdMob **Ad Unit ID**.
- Using RevenueCat key from wrong project/app.
- Forgetting to configure both iOS and Android keys.
- Testing production AdMob units during dev without proper setup.
- Leaving bootstrap flags enabled permanently.

---

## 10) Repo-specific references

- `app.json` currently expects:
  - `EXPO_PUBLIC_ADMOB_ANDROID_APP_ID`
  - `EXPO_PUBLIC_ADMOB_IOS_APP_ID`
- ThreadCast implementation instructions reference:
  - `GEMINI_API_KEY`
  - `SUPABASE_SERVICE_ROLE_KEY`
  - `SUPABASE_URL` + `SUPABASE_ANON_KEY` at phase gate

If you’d like, next I can generate an `.env.template` file in the repo that exactly matches this guide.
