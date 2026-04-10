# IMP-13: Standardize Error Handling Across All Services

## Metadata
- Stage: Improvement Phase
- Epic: UI/UX & Infrastructure Audit
- Priority: 2
- Story Type: Refactoring
- Status: Completed
- Depends On: IMP-05, IMP-08

## User Story
As a developer, I want to standardize how errors are handled and reported across the entire frontend and backend to ensure a consistent user experience.

## Scope
- Implement a global `ApiResult<T>` or similar pattern in services.
- Ensure all Edge Functions return standardized Problem Details (RFC 7807).
- Update the UI to handle these standardized errors (e.g., show human-readable details, error codes).

## Acceptance Criteria
- [x] Edge-invoking services share a common invocation/error mapping utility.
- [x] Frontend services consistently map function failures into RFC 7807-style problem details.
- [x] Service-level payload validation returns stable, user-meaningful problem responses.

## Implementation Summary
- Added shared service utility `src/services/edge-function.service.ts`:
  - `invokeEdgeFunction(...)` for standardized function invocation (with device header propagation).
  - `mapFunctionError(...)` for common response/error parsing.
  - `mapProblem(...)` for consistent Problem Details construction.
- Migrated core service surfaces to the shared contract:
  - `src/services/audio.service.ts`
  - `src/services/admin.service.ts`
  - `src/services/monetization/monetization.service.ts`
  - `src/services/profile.service.ts` (delete-account invocation path)
- Preserved domain-specific metadata extraction (e.g., entitlement details) through wrapper metadata extractors on top of shared mapping.

## Verification
- `npm run --silent typecheck`
- `npm test -- --runInBand --watchAll=false`
- `npm run --silent test:smoke`
