# ParseCast Google Play Launch Checklist

Use this runbook to prepare, submit, and release ParseCast on Google Play.

## 1) What still must be done before Play submission

### Product and policy

- Finalize and publish Privacy Policy URL (publicly accessible web page).
- Finalize and publish Terms & Conditions URL (publicly accessible web page).
- Confirm age rating, target audience, and sensitive-content disclosures.
- Confirm ad usage disclosures (AdMob) and subscription disclosures (if enabled).
- Confirm account creation/deletion behavior is documented and functional.

### App and release quality

- Ensure Android package ID is final (`com.parsecast.app`).
- Ensure release build is signed by Play App Signing and versionCode increments automatically.
- Validate production environment variables and keys.
- Validate crash-free startup and core flows on real Android devices.
- Pass all existing local gates:
  - `npm run typecheck`
  - `npm run test -- --runInBand`

### Store assets and metadata

- App name, short description, full description.
- High-res app icon (512x512).
- Feature graphic (1024x500).
- Phone screenshots (minimum required by Play Console; include real product UI).
- Optional tablet / large screen screenshots if targeting tablets.
- Support email and website URL.

### Legal and compliance forms

- Data Safety form completed using actual production data flows.
- App access declaration complete (if login required, provide reviewer access details).
- Ads declaration complete.
- Content rating questionnaire complete.
- Government/legal disclosures complete where applicable.

## 2) Accounts and access you need

- Google Play Console developer account.
- App created in Play Console with correct package name.
- Access to production signing credentials workflow (Play App Signing recommended).
- Access to Expo/EAS account tied to this project (`owner` + project ID in `app.json`).
- Access to Supabase production project and edge secrets.
- Access to RevenueCat/AdMob dashboards if monetization is enabled.

## 3) Technical prerequisites in this repo

- `app.json` Android package and `versionCode` configured.
- `eas.json` production profile present.
- EAS Android build script available:
  - `npm run eas:build:android`
  - `npm run eas:build:android:ci`
- Optional test AdMob IDs build script:
  - `npm run eas:build:android:with-test-ids`

## 4) How to start the Play Store process

### Step A: Prepare release metadata and policies

1. Host these docs on a public site:
   - Privacy Policy
   - Terms & Conditions
2. In Play Console, create app listing text and upload store graphics/screenshots.
3. Complete Data Safety, ads, content rating, and app access forms.

### Step B: Build Android App Bundle (AAB)

Run:

```bash
npm run eas:build:android
```

For CI/non-interactive:

```bash
npm run eas:build:android:ci
```

Download the generated AAB from EAS build output.

### Step C: Create release track and upload

1. In Play Console -> Testing, start with **Internal testing**.
2. Upload the generated AAB.
3. Add release notes.
4. Save and roll out to internal testers.

### Step D: Validate pre-launch and policy checks

- Review Android vitals and pre-launch report.
- Fix crashes, ANRs, policy warnings, or privacy form mismatches.
- Rebuild and re-upload if needed.

### Step E: Promote through tracks

1. Move from Internal -> Closed testing.
2. Validate retention, crashes, monetization behavior, and quota behavior.
3. Promote to Production after acceptance criteria are met.

## 5) Recommended release checklist for ParseCast

- [ ] Privacy Policy URL is public and matches in-app policy text.
- [ ] Terms URL is public and matches in-app terms text.
- [ ] Data Safety form is accurate for Supabase, Gemini, RevenueCat, and AdMob usage.
- [ ] Ads declaration is complete and accurate.
- [ ] Account creation and sign-out flows verified on Android.
- [ ] Core generation flow verified (URL input -> generation -> playback -> save).
- [ ] Cache-hit behavior verified for repeated canonical URL input.
- [ ] Typecheck and test suite pass in current branch.
- [ ] AAB built from production profile.
- [ ] Internal testing completed with no blocker crashes/ANRs.

## 6) What you need ready on launch day

- Final release notes.
- On-call owner for rollback decisions.
- Fast follow patch plan for hotfixes.
- Monitoring checks for:
  - Generation success/failure rates
  - Edge function errors
  - Crash-free users/session quality
  - Ad and entitlement runtime health

## 7) Optional automation for submission

After build stability is proven, you can automate submission with EAS Submit and Play service-account credentials.

Reference scripts in this repo:

- `npm run eas:build:android`
- `npm run eas:build:list`

If you want, add a dedicated `eas submit` script once Play credentials and release policy are finalized.
