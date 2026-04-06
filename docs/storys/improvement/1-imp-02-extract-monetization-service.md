# IMP-02: Extract MonetizationService from ParsecastService

## Metadata
- Stage: Improvement Phase
- Epic: Frontend Service Decomposition
- Priority: 1
- Story Type: Refactoring
- Status: Completed
- Depends On: none

## User Story
As a developer, I want to move monetization-related logic from `ParsecastService` into a dedicated `MonetizationService`.

## Scope
- Create `src/services/monetization/monetization.service.ts`.
- Move the following methods from `parsecast.service.ts`:
  - `checkEntitlement`
  - `grantRewardedGeneration`
  - `getPlaybackAdDecision`
  - `recordPlaybackAdEvent`
  - All related entitlement and ad-reward types.
- Update all callers in `src/features/monetization` to use the new service.

## Acceptance Criteria
- [x] `MonetizationService` is created and integrated.
- [x] All monetization-related code is removed from `ParsecastService`.
- [x] Entitlement checks and ad-rewarded generation flows work correctly.
- [x] Paywall functionality remains intact.

## Implementation Plan (2026-04-05)
1. **Create dedicated service module**
   - Add `src/services/monetization/monetization.service.ts`.
   - Move entitlement/ad edge-function methods from `AudioService` into `MonetizationService`:
     - `checkEntitlement`
     - `grantRewardedGeneration`
     - `requestPlaybackAdDecision` (story alias: `getPlaybackAdDecision`)
     - `trackPlaybackAdEvent` (story alias: `recordPlaybackAdEvent`)
     - `claimGenerationReward`
   - Move entitlement/ad payload parsers and request-id normalization logic required by these methods.
   - Export `MonetizationService` and singleton `monetizationService` via `src/services/monetization/index.ts`.

2. **Remove monetization responsibilities from Parsecast service**
   - Update `src/services/parsecast.service.ts`:
     - Remove monetization method signatures from `IAudioService`.
     - Remove monetization method implementations from `AudioService`.
     - Remove monetization-only parser helpers/imports that become unused.
   - Preserve non-monetization audio/profile behavior unchanged.

3. **Repoint monetization callers only**
   - Update monetization-related call sites to use the new service while keeping unrelated audio calls on `audioService`:
     - `app/(tabs)/create.tsx` (rewarded-ad analytics + reward claim)
     - `src/features/player/hooks/usePlayer.ts` (preroll decision + playback ad events)
   - Keep changes scoped to imports and method calls needed for this story.

4. **Update tests for parity**
   - Add `test/src/services/monetization.service.test.ts` covering moved behavior and normalization parity.
   - Remove/relocate monetization-specific assertions from `test/src/services/parsecast.service.test.ts`.
   - Update affected UI/hook tests that mock `audioService` monetization methods to mock `monetizationService` instead.

5. **Verify**
   - Run focused monetization and player/create test files.
   - Run repository validation commands:
     - `npm run --silent typecheck`
     - `npm test -- --runInBand --watch=false`
