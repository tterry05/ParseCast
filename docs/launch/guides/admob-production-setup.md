# AdMob Production Setup Guide (ParseCast)

Use this guide to complete AdMob setup and policy readiness for Play Store review.

## 1) Target Outcome

- Free-tier users receive intended ad experiences without breaking playback/generation UX.
- Pro users are ad-suppressed where product policy expects it.
- Ad declarations in Play Console are accurate and consistent with runtime behavior.

## 2) Existing implementation baseline

- `react-native-google-mobile-ads` is installed.
- App plugin wiring is present in `app.json` and normalized through `app.config.ts`.
- Runtime ad config keys are wired in `src/config/runtime.ts`.
- Ad service exists at `src/services/monetization/ads.service.ts`.
- Rewarded ad path is used from Home; pre-roll decision pipeline is integrated with playback logic.

## 3) AdMob dashboard setup

1. Create app entries in AdMob for Android and iOS.
2. Create ad units needed by current product:
   - Banner
   - Interstitial
   - Rewarded
3. Keep test IDs for local/QA only; never ship test-only assumptions in production behavior checks.
4. Configure app-ads.txt if required for your monetization strategy.

## 4) Environment variables

Set these for production builds:

- `EXPO_PUBLIC_ADMOB_ANDROID_APP_ID`
- `EXPO_PUBLIC_ADMOB_IOS_APP_ID`
- `EXPO_PUBLIC_ADMOB_ANDROID_BANNER_ID`
- `EXPO_PUBLIC_ADMOB_IOS_BANNER_ID`
- `EXPO_PUBLIC_ADMOB_ANDROID_INTERSTITIAL_ID`
- `EXPO_PUBLIC_ADMOB_IOS_INTERSTITIAL_ID`
- `EXPO_PUBLIC_ADMOB_ANDROID_REWARDED_ID`
- `EXPO_PUBLIC_ADMOB_IOS_REWARDED_ID`

Validation:

- Confirm keys exist in the EAS profile used for store build.
- Confirm build output is using production app IDs and not fallback test IDs.

## 5) Required app behavior to implement/verify

### Initialization and fallback

- Initialize ads once per app runtime with clear failure fallback.
- If ad SDK unavailable or no fill, app must continue baseline behavior.

### Free vs Pro behavior

- Free tier:
  - pre-roll decision flow on playback
  - rewarded flow for quota recovery (if enabled)
- Pro tier:
  - no pre-roll experience where entitlement says ad-free
  - no misleading ad UI prompts

### Stability

- Ad failures/timeouts never deadlock playback.
- Playback always resumes/starts content after fallback.

## 6) Copilot implementation checklist (code-level)

- Verify startup location for `initializeAds()` and ensure predictable lifecycle.
- Add instrumentation around ad init, request, show, fail, close.
- Ensure ad policy counters are consistent and reset logic is correct.
- Ensure policy/timeouts are configurable and bounded.
- Confirm rewarded completion event reliably grants intended benefit.

## 7) QA matrix (required before launch)

- Free user playback start with ad available.
- Free user playback start when ad fails/times out.
- Pro user playback start never blocked by ad.
- Rewarded ad success path updates user benefit.
- Rewarded ad close/fail path does not grant reward.
- App startup with missing ad IDs remains functional.

## 8) Play Store policy and disclosure alignment

- Mark app as showing ads in Play Console.
- Data Safety form reflects ad SDK data processing.
- Privacy policy references ad technologies and purpose in accurate terms.
- Avoid deceptive placement or accidental-click patterns.

## 9) Launch completion criteria (AdMob)

- No crash/ANR regressions from ad integration.
- Ad behavior matches free/pro product contract.
- Play disclosure forms and in-app behavior are consistent.
