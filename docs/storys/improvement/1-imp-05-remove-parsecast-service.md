# IMP-05: Deprecate and Remove ParsecastService

## Metadata
- Stage: Improvement Phase
- Epic: Frontend Service Decomposition
- Priority: 2
- Story Type: Cleanup
- Status: Pending
- Depends On: IMP-01, IMP-02, IMP-03, IMP-04

## User Story
As a developer, I want to completely remove the deprecated `ParsecastService` once all its functionality has been migrated to domain-specific services.

## Scope
- Verify that `parsecast.service.ts` is no longer imported anywhere in the codebase.
- Delete `src/services/parsecast.service.ts`.
- Update `src/services/index.ts` to export the new domain services.

## Acceptance Criteria
- [ ] `ParsecastService` is deleted from the file system.
- [ ] No broken references exist in the app.
- [ ] All feature domains use their respective services.
