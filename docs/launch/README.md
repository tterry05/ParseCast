# ParseCast Launch Readiness Hub

This folder is the execution hub for getting ParseCast fully functional and ready for first store deployment.

Marketing and growth are intentionally out of scope here. This is about product readiness, monetization readiness, compliance, and release operations.

## Start Here

1. [Human Click-by-Click Launch Guide](./guides/human-click-by-click-launch-guide.md)
2. [Launch Readiness Master Guide](./launch-readiness-master-guide.md)
3. Individual setup guides in [`./guides`](./guides)
4. Copilot-executable implementation stories in [`./agent-stories`](./agent-stories/README.md)

## Current Repository Snapshot (for planning)

- `react-native-purchases` (RevenueCat) and `react-native-google-mobile-ads` (AdMob) are installed.
- RevenueCat wiring exists for entitlement snapshot checks, but end-user purchase and restore flows are not fully implemented in UI.
- AdMob service exists and rewarded ad flow is used on Home, but full app-wide initialization and policy hardening still need launch completion.
- Play Store build scripts and EAS workflows already exist.
- SMTP + Resend guidance already exists in `docs/supabase/SMTP_AUTH_EMAIL_GUIDE.md`.

## Document Map

- `launch-readiness-master-guide.md`
  - Single, human-readable plan and release checklist.
- `guides/revenuecat-production-setup.md`
  - RevenueCat + store product setup and app integration checklist.
- `guides/admob-production-setup.md`
  - AdMob app/ad-unit setup, policy requirements, and production integration checklist.
- `guides/human-click-by-click-launch-guide.md`
  - Simple dashboard-by-dashboard instructions: click path, what to copy, where to paste.
- `guides/play-store-application-and-release-guide.md`
  - Google Play app creation, forms, release tracks, and submission flow.
- `guides/website-deployment-guide.md`
  - Deploy website/legal pages and connect domain.
- `guides/resend-domain-and-supabase-smtp-guide.md`
  - Connect Resend domain and finish Supabase auth email delivery.
- `agent-stories/README.md`
  - Ordered set of end-to-end Copilot implementation stories plus post-human handoff prompt.

## Recommended Execution Order

1. RevenueCat production setup and entitlement flow hardening.
2. AdMob production setup and ad policy/review hardening.
3. Play Store application, listing, policy forms, and release pipeline.
4. Website deployment for public legal/support URLs.
5. Resend domain verification and SMTP cutover in Supabase Auth.
6. Final launch rehearsal and go/no-go review.
