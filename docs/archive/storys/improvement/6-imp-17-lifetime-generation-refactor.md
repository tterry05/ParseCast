# IMP-17: Character Quota to Lifetime Generation Refactor

## Metadata
- Stage: Improvement Phase
- Epic: Business Logic Alignment
- Priority: 1
- Story Type: Refactoring
- Status: Completed ✅
- Depends On: none

## User Story
As a user, I don't want to see messages about "0 characters left" or ad-unlocks for podcast mode; I want a clear "Lifetime Generations" model that is easy to understand.

## Scope
- **Remove Character Logic**: Delete all UI elements and backend checks referring to "character counts" or "character limits".
- **Lifetime Generations**: Implement a model where users get a set number of lifetime generations upon app start/sign-up.
- **Remove Ad-Unlocks**: Remove the "Watch a video to add +5000 characters" and "Unlock podcast mode by watching an ad" logic.
- **Podcast Mode**: Mark Podcast mode as an "experimental" feature with a clear label.

## Implementation Steps
1. [x] Removed Create-screen character/rewarded-ad/podcast-ad-unlock UX so generation entry no longer depends on ad unlock paths.
2. [x] Replaced quota copy with generation-count messaging for all key states: Pro monthly (`x/100`), anonymous lifetime, and signed-in free trial.
3. [x] Updated `generate-audio` and `generation-jobs` entitlement credit cost logic to be mode-agnostic (1 generation for narration and podcast).
4. [x] Kept Podcast mode explicitly labeled as `Podcast Mode (Experimental)` and available without ad unlock.
5. [x] Updated RevenueCat monthly subscription mapping so monthly products resolve to 100 subscription credits.

## Acceptance Criteria
- [x] No mention of "characters" remains in app UI generation messaging.
- [x] Podcast mode is accessible without ad unlock and no longer triggers Create paywall navigation on mode selection.
- [x] Backend entitlement cost is mode-agnostic at 1 generation.
- [x] Pro monthly subscription products resolve to 100 monthly generation credits.
- [x] Focused regression coverage for Create/paywall flow, generation functions, and RevenueCat mapping is passing.

## Evidence Notes
- `app/(tabs)/create.tsx` now renders generation-based summary copy (`Pro .../100`, `3 lifetime generations`, trial remaining) and podcast helper text states no ad unlock is required.
- `test/src/app/paywall-route-triggers.test.tsx` asserts Create podcast selection does **not** open paywall and validates generation-count copy for anonymous/pro users.
- `supabase/functions/generate-audio/handler.ts` and `supabase/functions/generation-jobs/index.ts` both implement `resolveRequiredCredits(...): 1 | 2` with `return 1;`; mirrored in corresponding security tests.
- `supabase/functions/revenuecat-webhook/index.ts` maps monthly identifiers (including legacy/fallback monthly forms) to `100` subscription credits; covered in `test/src/supabase/functions/revenuecat-webhook.test.ts`.

## Validation
- `npx jest --runInBand --runTestsByPath test\src\app\paywall-route-triggers.test.tsx test\src\supabase\functions\generate-audio.security.test.ts test\src\supabase\functions\generation-jobs.security.test.ts test\src\supabase\functions\revenuecat-webhook.test.ts` ✅
- `npm run --silent typecheck && npm test -- --runInBand --watchAll=false && npm run --silent test:smoke` ✅ (64 suites / 441 tests + smoke)
