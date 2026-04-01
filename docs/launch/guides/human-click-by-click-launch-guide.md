# ParseCast Human Click-by-Click Launch Guide

This guide is for non-technical execution.  
Goal: you click through dashboards, collect keys/IDs, and place them in the right spots.

Use this exact order.

---

## Before You Start (5-minute prep)

1. Open and sign in to these tabs:
   - RevenueCat dashboard: `https://app.revenuecat.com`
   - Google Play Console: `https://play.google.com/console`
   - AdMob: `https://apps.admob.com`
   - Expo dashboard (EAS env): `https://expo.dev`
   - Supabase dashboard: `https://supabase.com/dashboard`
   - Resend dashboard: `https://resend.com`
2. Keep one scratch doc open and label sections:
   - RevenueCat keys
   - AdMob IDs
   - Legal URLs
   - SMTP values
3. Confirm app identifiers you will reuse:
   - Android package: `com.parsecast.app`
   - iOS bundle ID: `com.parsecast.app`

---

## Step 1: RevenueCat (subscriptions)

### A) Set up products and entitlement

1. In RevenueCat, open your project.
2. Left menu -> `Apps` -> `+ New`.
3. Add both apps:
   - iOS app with bundle ID `com.parsecast.app`
   - Android app with package `com.parsecast.app`
4. Left menu -> `Entitlements` -> `+ New`:
   - Entitlement ID: `pro_access`
5. Left menu -> `Products` -> `+ New`:
   - Create `pro_monthly`
   - Create `pro_annual`
6. Left menu -> `Offerings` -> open/create `default`:
   - Attach monthly + annual packages.

### B) Copy SDK keys

1. RevenueCat -> `Project Settings` -> `API Keys`.
2. Copy:
   - Apple public SDK key
   - Google public SDK key
3. Paste into your scratch doc under `RevenueCat keys`.

Checkpoint: you now have entitlement + products + offering + both public SDK keys.

---

## Step 2: Google Play subscriptions (must match RevenueCat IDs)

1. Play Console -> select ParseCast app.
2. Left menu -> `Monetize` -> `Products` -> `Subscriptions`.
3. Create subscriptions with exact IDs:
   - `pro_monthly`
   - `pro_annual`
4. For each subscription:
   - Add at least one base plan
   - Set pricing
   - Activate

Checkpoint: subscription IDs exactly match RevenueCat product IDs.

---

## Step 3: AdMob (ad IDs)

### A) App setup

1. AdMob -> `Apps` -> `Add App`.
2. Add Android app.
3. Add iOS app.

### B) Ad units

1. Inside each platform app, create ad units:
   - Banner
   - Interstitial
   - Rewarded
2. Copy and save:
   - Android app ID
   - iOS app ID
   - Android banner/interstitial/rewarded IDs
   - iOS banner/interstitial/rewarded IDs

Checkpoint: you have all 8 unit IDs + 2 app IDs.

---

## Step 4: Put keys/IDs into Expo EAS environment variables

1. Open Expo dashboard -> your ParseCast project.
2. Go to `Environment Variables`.
3. Add/update these values for your release profile(s):

- `EXPO_PUBLIC_REVENUECAT_APPLE_KEY` = Apple RevenueCat public key
- `EXPO_PUBLIC_REVENUECAT_GOOGLE_KEY` = Google RevenueCat public key
- `EXPO_PUBLIC_ADMOB_ANDROID_APP_ID` = Android AdMob app ID
- `EXPO_PUBLIC_ADMOB_IOS_APP_ID` = iOS AdMob app ID
- `EXPO_PUBLIC_ADMOB_ANDROID_BANNER_ID` = Android banner unit ID
- `EXPO_PUBLIC_ADMOB_IOS_BANNER_ID` = iOS banner unit ID
- `EXPO_PUBLIC_ADMOB_ANDROID_INTERSTITIAL_ID` = Android interstitial unit ID
- `EXPO_PUBLIC_ADMOB_IOS_INTERSTITIAL_ID` = iOS interstitial unit ID
- `EXPO_PUBLIC_ADMOB_ANDROID_REWARDED_ID` = Android rewarded unit ID
- `EXPO_PUBLIC_ADMOB_IOS_REWARDED_ID` = iOS rewarded unit ID

4. Save.
5. Re-open each variable quickly to confirm there are no copy/paste mistakes.

Checkpoint: all monetization keys live in EAS env, not just local machine.

---

## Step 5: Publish website legal/support URLs

You must have public HTTPS pages for:
- Privacy Policy
- Terms and Conditions
- Support

1. Deploy website (EAS Hosting or your host).
2. Confirm pages open in incognito with no login required.
3. Copy final URLs into scratch doc.
4. In Play Console -> `Store presence`, paste:
   - Website URL
   - Privacy Policy URL
   - Terms URL (where applicable in listing/assets/description links)

Checkpoint: reviewer can access legal and support pages publicly.

---

## Step 6: Resend domain + Supabase SMTP

### A) Resend

1. Resend -> `Domains` -> `Add domain`.
2. Add DNS records shown by Resend in your DNS host.
3. Wait for status `Verified`.
4. Create SMTP credential/key.
5. Save:
   - Host: `smtp.resend.com`
   - Username: `resend`
   - Password: generated credential
   - Sender: `no-reply@auth.<your-domain>`

### B) Supabase

1. Supabase -> your project -> `Authentication` -> `Email` -> `SMTP Settings`.
2. Enable `Custom SMTP`.
3. Enter:
   - Host: `smtp.resend.com`
   - Port: secure SMTP port shown in Resend docs
   - Username: `resend`
   - Password: your Resend SMTP credential
   - Sender email/name
4. Save.
5. Test sign-up with a fresh email inbox.

Checkpoint: auth emails are delivered from your verified domain.

---

## Step 7: Final human checklist before handing to agent

Do not hand off until all are true:

- RevenueCat configured with `pro_access`, products, offering, keys copied
- Play subscriptions exist and are active (`pro_monthly`, `pro_annual`)
- AdMob app IDs + ad unit IDs created and saved
- EAS env vars all populated for release profile
- Public legal/support URLs live and in Play Console
- Resend domain verified + Supabase SMTP saved + real email test passed

When all checked, proceed to:
- `docs/launch/agent-stories/master-post-human-handoff-prompt.md`

