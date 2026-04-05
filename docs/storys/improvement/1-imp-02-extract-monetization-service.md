# IMP-02: Extract MonetizationService from ParsecastService

## Metadata
- Stage: Improvement Phase
- Epic: Frontend Service Decomposition
- Priority: 1
- Story Type: Refactoring
- Status: Pending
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
- [ ] `MonetizationService` is created and integrated.
- [ ] All monetization-related code is removed from `ParsecastService`.
- [ ] Entitlement checks and ad-rewarded generation flows work correctly.
- [ ] Paywall functionality remains intact.
