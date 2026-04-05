# IMP-04: Extract ProfileService from ParsecastService

## Metadata
- Stage: Improvement Phase
- Epic: Frontend Service Decomposition
- Priority: 1
- Story Type: Refactoring
- Status: Pending
- Depends On: none

## User Story
As a developer, I want to move profile and quota management logic from `ParsecastService` into a dedicated `ProfileService`.

## Scope
- Create `src/services/profile.service.ts`.
- Move the following methods from `parsecast.service.ts`:
  - `getUserProfile`
  - `getUsageQuota`
  - `updateUserProfile`
  - `deleteAccount`
- Update the `userSlice` and profile-related hooks.

## Acceptance Criteria
- [ ] `ProfileService` is created.
- [ ] Profile/quota methods are removed from `ParsecastService`.
- [ ] User profile updates and quota displays work correctly.
