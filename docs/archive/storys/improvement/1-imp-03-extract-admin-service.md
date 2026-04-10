# IMP-03: Extract AdminService from ParsecastService

## Metadata
- Stage: Improvement Phase
- Epic: Frontend Service Decomposition
- Priority: 1
- Story Type: Refactoring
- Status: Completed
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
- [x] `AdminService` is created.
- [x] Admin methods are removed from `ParsecastService`.
- [x] Admin dashboard and configuration toggles work as expected.

## Implementation Plan (2026-04-05)
1. **Create dedicated admin service module**
   - Add `src/services/admin.service.ts`.
   - Define `IAdminService` and `AdminService`.
   - Implement admin operations in this module:
     - `updateAdminConfig` (plus compatibility alias `invokeAdminConfigUpdate`)
     - `getAdminConfig`
     - `toggleLockdown`
     - `getLockdownStatus`
     - `getAdminAuditLogs`
     - `getAdminDashboardSnapshot`
   - Keep edge invocation/error mapping behavior aligned with existing service conventions.

2. **Add/extend API contracts for admin responses**
   - Update `src/types/api.ts` with typed response/request models for:
     - dashboard snapshot payload
     - remote config entries
     - admin audit log entries
     - lockdown toggle request
     - convenience response shapes for config and audit log retrieval

3. **Remove admin responsibilities from Parsecast service surface**
   - Update `src/services/parsecast.service.ts`:
     - remove admin method declarations from `IAudioService`
     - remove admin method implementations from `AudioService`
     - remove now-unused admin-specific type imports

4. **Update admin caller wiring for this story**
   - Export `adminService` through `src/services/index.ts`.
   - Update `app/(tabs)/create.tsx` lockdown check path to call `adminService.getLockdownStatus()` instead of `audioService.getLockdownStatus()`.

5. **Add focused tests for extraction + parity**
   - Add `test/src/services/admin.service.test.ts`.
   - Cover:
     - edge invoke failure mapping
     - admin config update invocation contract
     - lockdown status success/empty response handling
     - lockdown toggle invocation
     - dashboard snapshot normalization
     - derived config/audit accessors parity from dashboard response

6. **Verification**
   - Run targeted service tests:
     - `npx jest --runInBand --runTestsByPath test\src\services\admin.service.test.ts`
   - Run strict typecheck:
     - `npm run --silent typecheck`
   - Run full regression test suite:
     - `npm test -- --runInBand --watchAll=false`
