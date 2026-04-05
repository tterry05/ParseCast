# IMP-03: Extract AdminService from ParsecastService

## Metadata
- Stage: Improvement Phase
- Epic: Frontend Service Decomposition
- Priority: 1
- Story Type: Refactoring
- Status: Pending
- Depends On: none

## User Story
As a developer, I want to move admin-related logic from `ParsecastService` into a dedicated `AdminService`.

## Scope
- Create `src/services/admin.service.ts`.
- Move the following methods from `parsecast.service.ts`:
  - `updateAdminConfig`
  - `getAdminConfig`
  - `toggleLockdown`
  - `getLockdownStatus`
  - `getAdminAuditLogs`
  - `getAdminDashboardSnapshot`
- Update admin-facing components and hooks.

## Acceptance Criteria
- [ ] `AdminService` is created.
- [ ] Admin methods are removed from `ParsecastService`.
- [ ] Admin dashboard and configuration toggles work as expected.
