# Postcast — Implementation Spec Update (Post-Launch Patches)

**Context:** We have successfully implemented the V1 Monetization & Pricing Spec. However, we need to immediately pivot away from the "Unlimited Generation" model to protect our unit economics, secure our free-trial system against Sybil attacks, and optimize our app for App Store approval and server costs.

Please implement the following 5 updates to the codebase.

---

## 1. Pivot from "Unlimited" to "Credit-Allotted" Subscriptions

Offering "unlimited" AI generation will bankrupt us. We are switching to a monthly recurring credit allotment for premium users. Premium users still get all premium features (no ads, podcast mode, etc.), but their generations are capped.

**New Pricing Tiers:**

- **$7/month:** Premium features + 25 generations/month
- **$20/month:** Premium features + 100 generations/month

**Action Items:**

1.  **Database Migration:** Add a `subscription_credits` column to the `profiles` table (`INTEGER NOT NULL DEFAULT 0`).
2.  **RevenueCat Webhook (`revenuecat-webhook` Edge Function):**
    - On `INITIAL_PURCHASE` and `RENEWAL`: Look at the product ID. If it's the $7 tier, set `subscription_credits = 25`. If it's the $20 tier, set `subscription_credits = 100`.
3.  **Entitlement Check (`check-entitlement` Edge Function):**
    - Update the generation logic hierarchy:
      1. Check `subscription_credits` (>0). If yes, decrement and allow.
      2. Else, check `trial_generations_remaining` (>0). If yes, decrement and allow.
      3. Else, check `credit_balance` (a-la-carte credits). If yes, decrement and allow.
    - _Note:_ `is_premium` remains `true` for these users (for ad-free and feature gating), but generations are strictly bound by the `subscription_credits` integer.
4.  **Paywall UI (`app/(modals)/paywall.tsx`):**
    - Remove "Unlimited episode generation".
    - Update the offerings display to show the two tiers: "$7/mo for 25 episodes" and "$20/mo for 100 episodes". Pull exact pricing from `Purchases.getOfferings()`.

## 2. Patch the Infinite Trial Exploit (Device Fingerprinting)

Currently, users can just make fake email accounts (test1@..., test2@...) to get infinite 3-generation trials. We need to tie the trial to the physical device.

**Action Items:**

1.  **Database:** Create a new table:
    ```sql
    CREATE TABLE device_trials (
      device_id TEXT PRIMARY KEY,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ```
2.  **Client-Side:** Install `expo-application` if not already installed. Fetch the device ID using `Application.getIosIdForVendorAsync()` (iOS) or `Application.getAndroidId()` (Android).
3.  **Generation Flow:** Pass `deviceId` in the payload to the `check-entitlement` Edge Function.
4.  **Edge Function Logic (`check-entitlement`):**
    - If relying on the trial (`source: 'trial'`), first check the `device_trials` table.
    - If `device_id` exists in the table AND belongs to a different `user_id` (or if we just want strict 1-trial-per-device, if it exists at all), reject the trial with `reason: 'device_trial_exhausted'`.
    - If it's a valid new device trial, `INSERT INTO device_trials (device_id)` when the first trial generation happens.

## 3. Protect Egress Costs (Audio Compression)

Streaming high-quality MP3s for free "Hot Stories" will incur massive Supabase/AWS egress costs that will eat our AdMob revenue. We must compress the audio output at the source.

**Action Items:**

1.  **Edge Function (`generate-episode`):**
    - Update the API payload being sent to our TTS provider (Gemini/OpenAI/GCP).
    - Force the audio output parameters to lower quality: request `64kbps` bitrate, a `24000Hz` sample rate, and `mono` audio if available.
    - Ensure the generated audio file size is strictly optimized before saving to Supabase Storage.

## 4. App Store Review Friction (Ad Placement UX)

Apple and Google will reject apps that show Interstitial ads _immediately_ when a user clicks "Play" for the first time, as it blocks core functionality abruptly.

**Action Items:**

1.  **Client-Side Ad Logic:** Remove the pre-roll interstitial ad block.
2.  **New Ad Trigger:** Move the Interstitial Ad trigger to fire **AFTER** a free user finishes listening to an episode, OR when they exit the player after listening for at least 60 seconds.
3.  Update the Zustand store's `lastAdShownAt` logic to respect this new post-roll/delayed frequency cap.

## 5. UI Polish: Fix RevenueCat Sync Latency

Webhooks can take a few seconds to update the Supabase database. If a user buys Premium and is immediately kicked back to the app, the UI might still think they are free, causing them to hit the paywall again and complain.

**Action Items:**

1.  **Zustand Store (`store/entitlementStore.ts`):**
    - When `purchasePremium` or `restorePurchases` succeeds, immediately read the returned `customerInfo.entitlements.active` object.
    - Optimistically set `isPremium: true` in the local Zustand state based _only_ on the local RevenueCat SDK response.
    - Do not wait for the `check-entitlement` Supabase database fetch to confirm their UI state. The local client state must update instantly. (Server-side validation will still protect actual API generation).

---

Please start by generating the SQL migrations for `subscription_credits` and `device_trials`, then update the Edge Functions, and finally update the React Native/Zustand client code.
