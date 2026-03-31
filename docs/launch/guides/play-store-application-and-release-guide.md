# Play Store Application and Release Guide (ParseCast)

This guide is the concrete Play Console path from current state to production release.

## 1) Target Outcome

- ParseCast is accepted in Google Play and ready for staged/public rollout.

## 2) Accounts and access required

- Google Play Console developer account.
- App created in console with package `com.parsecast.app`.
- Access to Expo/EAS project owner and build credentials.
- Access to production Supabase and monetization dashboards.

## 3) Store listing prerequisites

Prepare:

- App name
- Short description
- Full description
- App icon (512x512)
- Feature graphic (1024x500)
- Phone screenshots (real UI)
- Support email
- Website URL
- Privacy Policy URL
- Terms URL

## 4) Compliance forms to complete

- Data Safety
- Ads declaration
- Content rating
- App access
- Any regional/government disclosures required by your distribution set

Critical rule:

- Every declaration must match actual runtime behavior and SDK usage.

## 5) Build and upload flow

Use existing scripts:

- `npm run eas:build:android`
- `npm run eas:build:android:ci`

Recommended release path:

1. Internal testing track first.
2. Validate pre-launch report and Android vitals.
3. Promote to closed/open testing as needed.
4. Release to production when quality and policy checks are clean.

## 6) EAS/CD workflow status in this repo

- `.eas/workflows/ci.yml`: Typecheck workflow.
- `.eas/workflows/cd.yml`: build jobs for Android and iOS, optional submit step via manual dispatch.

Before first production submit:

- Verify submit credentials and track configuration.
- Keep submission manual until first successful review cycle is complete.

## 7) Required pre-submit verification (launch gate)

- `npm run typecheck` passes.
- `npm run test -- --runInBand` passes.
- Real Android device validation:
  - auth
  - generation
  - playback
  - save/library
  - monetization flows
- No startup crash.
- No blocker policy mismatches.

## 8) Reviewer readiness package

Have ready:

- Reviewer test account steps (if needed).
- Notes describing premium/ad behavior.
- Notes for any permissions requested.
- Quick path to legal URLs.

## 9) Rollback and hotfix readiness

- Named owner for release-day incident decisions.
- Hotfix branch process confirmed.
- Build-and-submit rehearsal completed before first public release.

## 10) Launch completion criteria (Play Store)

- Internal testing passes.
- Compliance forms complete and accurate.
- Production release approved or queued with no unresolved blocker warnings.
