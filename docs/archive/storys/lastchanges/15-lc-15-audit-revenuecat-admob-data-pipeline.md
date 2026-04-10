# LC-15: Verify and correct RevenueCat + AdMob Supabase integration

## Metadata

- Stage: LastChanges Phase
- Epic: Monetization Data Integrity
- Priority: 1
- Story Type: Bug
- Status: Pending
- Depends On: LC-12

## User Story

As a maintainer, I want monetization tables and integration flows to be trustworthy so that premium access and ad rewards behave correctly in production.

## Scope

Inspect Supabase monetization tables/data and edge workflows related to RevenueCat and AdMob. Resolve inconsistent or questionable schema/data assumptions, align webhook/event handling, and ensure account-facing subscription state matches backend truth.

## Intended Files

- `supabase/functions/revenuecat-webhook/index.ts`
- `supabase/migrations/20260403110000_entitlement_monetization_foundation.sql`
- `supabase/migrations/20260404103000_followup_subscription_credits_and_device_trials.sql`
- `src/services/monetization/monetization.service.ts`
- `app/(tabs)/account.tsx`
  _(Limit context to these files if possible)_

## Validation Checkpoint

- [x] Supabase MCP checks confirm monetization data model is coherent and non-duplicative.
- [x] RevenueCat-driven entitlements map correctly to user state in app/account UI.
- [x] `npx jest --runInBand --runTestsByPath test\src\supabase\functions\revenuecat-webhook.test.ts`
- [x] `npx jest --runInBand --runTestsByPath test\src\features\monetization\paywall-package-filter.test.ts`

