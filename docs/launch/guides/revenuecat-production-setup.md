# RevenueCat Production Setup Guide (ParseCast)

Use this guide to finish RevenueCat end-to-end so subscriptions are production-ready for store review.

## 1) Target Outcome

- Users can view offers, subscribe, restore purchases, and receive `pro_access` entitlement in-app.
- Entitlement state is consistent after app relaunch and across devices.
- Pro gating behavior is reliable (premium features unlocked; ad-free behavior where expected).

## 2) Existing implementation baseline

- RevenueCat SDK dependency is installed (`react-native-purchases`).
- Service wrapper exists at `src/services/monetization/revenuecat.service.ts`.
- Entitlement ID used in app is `pro_access`.
- Settings screen currently supports admin entitlement refresh, but full user purchase/restore UX still needs completion.

## 3) Dashboard setup (RevenueCat)

1. Create or open your RevenueCat project.
2. Add both app platforms:
   - iOS app bundle ID: `com.parsecast.app`
   - Android package: `com.parsecast.app`
3. Create entitlement:
   - `pro_access`
4. Create products (recommended):
   - `pro_monthly`
   - `pro_annual`
5. Create an offering (for example `default`) and attach package mappings for monthly and annual products.
6. Capture public SDK keys per platform.

## 4) Store product alignment

### Google Play

- Create subscription products in Play Console with matching product IDs.
- Ensure base plans and regional pricing are active.
- Use internal testing accounts to validate purchase flow.

### Apple App Store Connect

- Create matching subscription products.
- Complete required subscription metadata.
- Ensure products are in a state compatible with TestFlight/store testing.

## 5) Environment configuration

Set these for builds (EAS env/profile-specific):

- `EXPO_PUBLIC_REVENUECAT_APPLE_KEY`
- `EXPO_PUBLIC_REVENUECAT_GOOGLE_KEY`

Verification:

- Ensure keys are present in production profile environments, not just local shell.
- Ensure iOS key is used on iOS builds and Android key on Android builds.

## 6) Required app behavior to implement/verify

### Must-have user flows

- Upgrade/paywall entry point from Settings/Account.
- Product list display from current offering.
- Purchase action for selected package.
- Restore purchases action.
- Post-purchase and post-restore entitlement refresh.
- User-facing feedback for success, cancellation, and errors.

### Entitlement sync policy

Run entitlement refresh:

- on app bootstrap after session restoration
- after purchase completes
- after restore completes
- when user manually requests sync (debug/support path)

## 7) Copilot implementation checklist (code-level)

- Add `purchasePackage` and `restorePurchases` methods to RevenueCat service wrapper (strict typed).
- Add UI state model for purchase lifecycle (idle/loading/success/error/cancelled).
- Add store actions or service orchestration to persist entitlement state in user slice.
- Integrate flow into user-visible screens (not admin-only controls).
- Add explicit error copy for:
  - store unavailable
  - purchase cancelled
  - entitlement not returned after successful purchase

## 8) QA matrix (required before launch)

- Free user sees paywall and can start purchase.
- Successful monthly purchase unlocks Pro immediately.
- Successful annual purchase unlocks Pro immediately.
- Purchase cancellation does not break app state.
- Restore purchases on clean install reactivates Pro.
- Offline or store API failure returns actionable message.
- Pro state survives app restart and session refresh.

## 9) Store-review and policy notes

- In-app subscription messaging must match store listing pricing language.
- Explain auto-renewal and cancellation ownership by platform storefront.
- Do not claim feature access that is not actually entitlement-gated.

## 10) Launch completion criteria (RevenueCat)

- Purchase + restore both work on Android production-like build.
- Entitlement mismatch edge cases are handled.
- No blocker crashes in purchase flows.
- Reviewer can access/understand subscription behavior without ambiguity.
