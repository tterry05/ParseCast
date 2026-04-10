# IMP-04: Extract ProfileService from ParsecastService

## Metadata
- Stage: Improvement Phase
- Epic: Frontend Service Decomposition
- Priority: 1
- Story Type: Refactoring
- Status: Done
- Depends On: none

## User Story
As a developer, I want to move profile and quota management logic from `ParsecastService` into a dedicated `ProfileService`.

## Scope
- Create `src/services/profile.service.ts`.
- Move profile/auth/session logic from `parsecast.service.ts` into `profile.service.ts` (bootstrap/session repair, profile refresh/mapping, auth flows, account deletion).
- Keep quota endpoint calls in `audio.service.ts` (as established in IMP-01), while preserving profile quota mapping in `mapProfileRow`.
- Update profile-related callers and store integration to consume `ProfileService`.

## Implementation Plan
1. **Create dedicated profile module**
   - Add `src/services/profile.service.ts`.
   - Move `ProfileService`, `IProfileService`, `SessionRepairResult`, `BootstrapSessionResult`, `SignUpWithEmailResult`, and profile-specific helpers/constants from `src/services/parsecast.service.ts` into this new file.
   - Move profile mapping utilities (`mapProfileRow`, role normalization) into the new module so profile domain logic is co-located.
2. **Keep ParsecastService focused on non-profile domains**
   - Remove profile-specific exports and implementation from `src/services/parsecast.service.ts`.
   - Clean up now-unused imports/types from `parsecast.service.ts` after extraction.
   - Preserve existing non-profile exports (`AudioService`, `LibraryService`, helpers used by other modules) to avoid scope creep before IMP-05.
3. **Update service barrel and profile callers**
   - Export the new module from `src/services/index.ts`.
   - Update imports that currently source profile logic via `parsecast.service.ts` (including tests) to use `src/services/profile.service.ts` or the barrel export, limited to profile-related paths.
4. **Update tests for parity**
   - Update existing service tests to import profile symbols from the new module.
   - Add a focused extraction test ensuring `parsecast.service.ts` no longer exports `ProfileService` while `profile.service.ts` does.
   - Keep behavior assertions for bootstrap/auth/delete-account/profile mapping unchanged to validate parity after relocation.
5. **Verification**
   - Run strict typecheck and targeted service tests covering profile behavior.
   - Run full test suite command required by repo workflow to ensure no regressions from import or export changes.

## Acceptance Criteria
- [x] `ProfileService` is created.
- [x] Profile/quota responsibilities are no longer in `ParsecastService` (service removed in follow-up decomposition).
- [x] User profile updates and quota displays work correctly.

## Evidence Notes (Reconciled)
- `src/services/profile.service.ts` exists and exports `ProfileService`, `IProfileService`, and `mapProfileRow` for profile/session/auth concerns.
- `src/services/index.ts` exports `profile.service`, and profile callers use it (`src/features/bootstrap/hooks/useBootstrap.ts`, `app/(tabs)/account.tsx`, `app/(modals)/paywall.tsx`).
- `src/services/parsecast.service.ts` no longer exists; no `parsecast.service` imports remain under `src/**` or `test/**`.
- Quota behavior remains covered through:
  - profile quota normalization in `mapProfileRow` (`src/services/profile.service.ts`), and
  - quota endpoint access via `AudioService#getUsageQuota` (`src/services/audio.service.ts`).
- Regression coverage remains in `test/src/services/parsecast.service.test.ts` (profile mapping + extraction boundary asserting parsecast service removal).
