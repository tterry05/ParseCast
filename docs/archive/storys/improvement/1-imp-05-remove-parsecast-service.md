# IMP-05: Deprecate and Remove ParsecastService

## Metadata
- Stage: Improvement Phase
- Epic: Frontend Service Decomposition
- Priority: 2
- Story Type: Cleanup
- Status: Done
- Depends On: IMP-01, IMP-02, IMP-03, IMP-04

## User Story
As a developer, I want to completely remove the deprecated `ParsecastService` once all its functionality has been migrated to domain-specific services.

## Scope
- Verify that `parsecast.service.ts` is no longer imported anywhere in the codebase.
- Delete `src/services/parsecast.service.ts`.
- Update `src/services/index.ts` to export the new domain services.

## Acceptance Criteria
- [x] `ParsecastService` is deleted from the file system.
- [x] No broken references exist in the app.
- [x] All feature domains use their respective services.

## Implementation Summary

### What Was Done

1. **Created `library.service.ts`** - Extracted `LibraryService` and `ILibraryService` from the monolithic `parsecast.service.ts` into a dedicated library service file.

2. **Updated `src/services/index.ts`** - Replaced the export of `parsecast.service` with `library.service`:
   - Old: `export * from "@/src/services/parsecast.service";`
   - New: `export * from "@/src/services/library.service";`

3. **Deleted `parsecast.service.ts`** - Completely removed the deprecated monolithic service file after all domain-specific services were extracted in IMP-01 through IMP-04.

4. **Updated Tests** - Modified the extraction boundary test in `test/src/services/parsecast.service.test.ts`:
   - Removed the test that checked ProfileService extraction (already covered by IMP-04)
   - Added a test verifying `parsecast.service` is completely removed
   - Added import for `LibraryService` from the new location

### Verification Results

- ✅ **TypeCheck**: Passed with no compilation errors
- ✅ **Test Suite**: All 408 tests passed (62 test suites)
- ✅ **No Imports**: Verified no `parsecast.service` imports exist in source code
- ✅ **File Deletion**: Confirmed `parsecast.service.ts` is removed from filesystem
- ✅ **Export Coherence**: Library/Profile/Audio/Monetization/Admin imports are all coherent via index exports
