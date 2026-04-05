# IMP-13: Standardize Error Handling Across All Services

## Metadata
- Stage: Improvement Phase
- Epic: UI/UX & Infrastructure Audit
- Priority: 2
- Story Type: Refactoring
- Status: Pending
- Depends On: IMP-05, IMP-08

## User Story
As a developer, I want to standardize how errors are handled and reported across the entire frontend and backend to ensure a consistent user experience.

## Scope
- Implement a global `ApiResult<T>` or similar pattern in services.
- Ensure all Edge Functions return standardized Problem Details (RFC 7807).
- Update the UI to handle these standardized errors (e.g., show human-readable details, error codes).

## Acceptance Criteria
- [ ] All services return consistent success/failure types.
- [ ] Frontend can reliably parse backend problem details.
- [ ] Error messages in the app are helpful and consistent.
