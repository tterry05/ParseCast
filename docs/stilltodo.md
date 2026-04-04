# STILL TODO — Live Status

This document is now the **current-state record** of the original implementation plan.

## Overall status

All tracked streams are complete.

| Stream | Status | Completion notes |
| --- | --- | --- |
| 1) Monetization & entitlement migration | ✅ Done | Entitlement-first generate flow is active (`generate-audio` calls `check-entitlement` and maps denial to 402 problem shape). Profile/service fixtures and mappings align with entitlement fields. |
| 2) Supabase audit & cleanup | ✅ Done | Fallback client creds removed; runtime env guard enforced; `.env.example` added; orphaned legacy quota objects dropped via migration. |
| 3) Hot stories deployment & seeder | ✅ Done | `hot-stories-current` deployed and seeder smoke executed with generated episode artifacts confirmed in logs. |
| 4) Podcast mode | ✅ Done | Create flow includes podcast mode, premium/ad unlock gating, host/guest voice selection, and generation payload wiring. |
| 5) Admin migration to ParseCastWeb | ✅ Done | Mobile admin surfaces removed; web admin route and role-gated flow in ParseCastWeb implemented. |
| 6) UI fixes & cleanup | ✅ Done | Hot-stories feed now includes explicit search CTA + filters, client caching path, like UX and backend wiring, anon/account CTA parity, and player seek reset guard behavior. |
| 7) Tests & CI overhaul | ✅ Done | Fixtures/regressions updated for entitlement + hot stories + likes; added cache-behavior tests and edge security tests; added `validate:ci` script. |
| 8) Finalize stilltodo tracking | ✅ Done | This file now reflects actual completion state and no longer lists stale in-progress items. |

## Key completion artifacts

- New edge function: `supabase/functions/toggle-episode-like/index.ts`
- New migration: `supabase/migrations/20260404173000_add_episode_likes_and_hot_story_filters.sql`
- New migration: `supabase/migrations/20260404143000_drop_orphaned_legacy_quota_objects.sql`
- Updated hot stories hook: `src/features/hot-stories/hooks/useHotStoriesFeed.ts`
- Updated service contract/parsing: `src/services/parsecast.service.ts`
- Added edge security test: `test/src/supabase/functions/toggle-episode-like.security.test.ts`
- Added/updated regression coverage:
  - `test/src/services/parsecast.service.test.ts`
  - `test/src/supabase/functions/hot-stories-current.test.ts`
  - `test/src/features/hot-stories/useHotStoriesFeed.test.ts`
  - `test/src/app/auth-cta-navigation.test.tsx`
  - `test/src/app/tabs-layout.account-visibility.test.tsx`
- CI helper script: `package.json` -> `validate:ci`

## Validation snapshot

- `npm run --silent typecheck` ✅
- `npm test -- --runInBand --watchAll=false` ✅ (36 suites, 287 tests)
- `npm run --silent test:smoke` ✅ (1 suite, 3 tests)

## Remaining work

None from the original stilltodo scope.
