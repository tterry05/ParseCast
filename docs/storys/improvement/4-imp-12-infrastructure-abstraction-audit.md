# IMP-12: Audit Features for Infrastructure Abstraction

## Metadata
- Stage: Improvement Phase
- Epic: UI/UX & Infrastructure Audit
- Priority: 1
- Story Type: Audit
- Status: Pending
- Depends On: IMP-05

## User Story
As an architect, I want to ensure the UI layer is completely decoupled from the Supabase implementation by auditing all components and hooks for direct data-fetching logic.

## Scope
- Search for direct `supabase.from()` calls in:
  - `src/features/**/components/*.tsx`
  - `src/features/**/hooks/*.ts`
- Wrap any direct database/storage access in the appropriate domain service (e.g., `AudioService`, `ProfileService`).
- Enforce the rule: "UI layer talks to Services, Services talk to Supabase".

## Acceptance Criteria
- [ ] Zero direct Supabase client calls remain in the UI/feature layer.
- [ ] All data flow is mediated by a domain service.
- [ ] Documentation updated for future developers to follow this pattern.
