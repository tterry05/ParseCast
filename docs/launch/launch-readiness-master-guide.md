# ParseCast Launch Readiness Master Guide

This guide defines everything needed to reach the release acceptance criteria:

**End AC:** app is fully functional and ready to deploy to app stores.  
User acquisition and marketing happen after initial deployment.

---

## 1) Release Goal and Scope

### In scope

- RevenueCat production subscription stack and entitlement correctness.
- AdMob production ad stack and policy-safe behavior.
- Google Play Console app setup, compliance forms, and release flow.
- Website deployment for public legal/support URLs used by store review.
- Resend domain setup and Supabase SMTP production email delivery.
- Final readiness verification and launch decision checklist.

### Out of scope

- Growth campaigns, paid acquisition, ASO experimentation, and launch marketing execution.

---

## 2) Current Status Snapshot (repo-based)

### Already in place

- Dependencies installed:
  - `react-native-purchases`
  - `react-native-google-mobile-ads`
- Runtime env keys are defined in config (`src/config/runtime.ts`).
- RevenueCat service exists (`src/services/monetization/revenuecat.service.ts`) for configure/snapshot/package loading.
- AdMob service exists (`src/services/monetization/ads.service.ts`) including rewarded/interstitial builders.
- Rewarded ad flow is invoked from Home (`app/(tabs)/index.tsx`).
- Pre-roll ad decision/event edge pipeline exists and is wired into player flow.
- Play Store runbook exists in `docs/legal/google-play-launch-checklist.md`.
- EAS build scripts and `.eas/workflows` are present.
- Supabase SMTP guidance exists (`docs/supabase/SMTP_AUTH_EMAIL_GUIDE.md`).

### Gaps to close before launch

- RevenueCat purchase/restore UX and post-purchase entitlement refresh are not complete in production user flows.
- AdMob launch hardening still needs explicit init policy, ad-surface QA matrix, and policy declarations finalized.
- Store listing and compliance forms still require completion in Play Console.
- Public website/legal URLs must be deployed and verified.
- Resend domain appears not fully connected to Supabase SMTP production path.

---

## 3) Milestone Plan (execution order)

## Milestone A: RevenueCat Production Readiness

Owner outcome: users can subscribe, restore, and receive correct `pro_access` entitlement behavior in-app.

Checklist:

- [ ] RevenueCat project configured for iOS + Android app IDs.
- [ ] Entitlement `pro_access` confirmed.
- [ ] Products/offering mapped (monthly + annual).
- [ ] Store products mirrored correctly in Play Console and App Store Connect.
- [ ] App has user-facing purchase entry point (paywall/upgrade CTA).
- [ ] Restore purchases action added to account/settings path.
- [ ] Entitlement refresh runs:
  - on app start/session restore
  - after successful purchase
  - after restore action
- [ ] Pro features gating validated (ads suppression, premium voices, other Pro toggles).
- [ ] Failure states are explicit and user-actionable.

Definition of done:

- Successful purchase upgrades user to Pro in current session.
- Restore works on a second install/device.
- Entitlement mismatch recovery path exists and works.

---

## Milestone B: AdMob Production Readiness

Owner outcome: free-tier ad behavior works as designed without policy violations or playback regressions.

Checklist:

- [ ] Real AdMob app IDs and ad unit IDs configured per platform.
- [ ] Development and production ID separation verified.
- [ ] App startup ad initialization strategy finalized and tested.
- [ ] Rewarded flow verified for quota recovery path.
- [ ] Pre-roll flow verified for free-tier playback (serve/skip/fail/timeout fallbacks).
- [ ] Pro users consistently ad-suppressed.
- [ ] Ads declaration in Play Console completed accurately.
- [ ] Privacy disclosures align with ad behavior and SDK data usage.

Definition of done:

- No blocking crashes or deadlocks in ad-involved playback.
- Clear fallback to content on ad failure.
- Policy and privacy declarations match runtime behavior.

---

## Milestone C: Google Play Console + Release Pipeline

Owner outcome: Android app can move from internal testing to production without review blockers.

Checklist:

- [ ] Play Console app created with final package `com.parsecast.app`.
- [ ] Store listing complete (title, short/full description, graphics/screenshots).
- [ ] Data Safety form complete and accurate for Supabase, Gemini, RevenueCat, AdMob.
- [ ] Ads declaration complete.
- [ ] Content rating complete.
- [ ] App access declaration complete (if reviewer login required).
- [ ] Privacy Policy and Terms URLs are public and final.
- [ ] Production AAB generated from EAS.
- [ ] Internal test track validation complete.
- [ ] Closed/open/production promotion decision completed.

Definition of done:

- Approved production-ready release in Play Console with no unresolved policy blockers.

---

## Milestone D: Website Deployment (Legal + Support URLs)

Owner outcome: publicly accessible URLs exist for store review and user trust.

Checklist:

- [ ] Website deployment target selected (EAS Hosting or external).
- [ ] Domain connected and HTTPS verified.
- [ ] Pages published:
  - Privacy Policy
  - Terms & Conditions
  - Support/contact page
- [ ] URLs inserted into Play Console store listing.
- [ ] In-app legal screens aligned with hosted legal text.

Definition of done:

- All required URLs are public, stable, and match in-app/legal claims.

---

## Milestone E: Resend Domain + Supabase SMTP Finalization

Owner outcome: auth emails are reliably delivered from verified domain infrastructure.

Checklist:

- [ ] Domain added in Resend and DNS records completed (SPF/DKIM as required).
- [ ] Domain status is verified in Resend dashboard.
- [ ] SMTP credentials created in Resend.
- [ ] Supabase Auth custom SMTP configured with Resend credentials.
- [ ] Sender identity finalized (`no-reply@auth.<domain>` recommended).
- [ ] Signup confirmation email tested end-to-end on real inbox providers.
- [ ] Email template copy matches app sign-up instructions.

Definition of done:

- New user sign-up confirmation emails deliver reliably and allow complete sign-up flow.

---

## Milestone F: Final Launch Rehearsal

Owner outcome: one confidence pass across product, monetization, and release operations.

Checklist:

- [ ] `npm run typecheck` passes.
- [ ] `npm run test -- --runInBand` passes.
- [ ] Core flow pass:
  - auth
  - generation
  - playback
  - save/library
- [ ] Monetization pass:
  - purchase
  - restore
  - entitlement sync
  - free vs pro ad behavior
- [ ] Play Console form and listing verification pass.
- [ ] Rollback/hotfix owner identified.

Go/No-Go rule:

- Launch only if all milestone definitions of done are satisfied.

---

## 4) Deliverables in this launch docs set

- `docs/launch/guides/revenuecat-production-setup.md`
- `docs/launch/guides/admob-production-setup.md`
- `docs/launch/guides/play-store-application-and-release-guide.md`
- `docs/launch/guides/website-deployment-guide.md`
- `docs/launch/guides/resend-domain-and-supabase-smtp-guide.md`
- `docs/launch/agent-stories/README.md`

---

## 5) Quick next action

Start with **RevenueCat guide first**, then move to **AdMob**, then **Play Store**.  
Website and Resend should be completed before final store submission so policy URLs and auth delivery are reviewer-safe.
