# IMP-12: Audit Features for Infrastructure Abstraction

## Metadata
- Stage: Improvement Phase
- Epic: UI/UX & Infrastructure Audit
- Priority: 1
- Story Type: Audit
- Status: Completed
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
- [x] Zero direct Supabase client calls remain in `src/features/**`.
- [x] Session/auth checks used by feature hooks are mediated through services.
- [x] Story/mastercontrol documentation reflects the abstraction boundary and completion evidence.

## Implementation Summary
- Replaced direct feature-layer Supabase session polling in `src/features/hot-stories/hooks/useHotStoriesFeed.ts`:
  - Previous direct call: `supabase.auth.getSession()`
  - New service abstraction: `hasActiveSupabaseSession()` from `src/services/supabase/index.ts`
- Added reusable service helper in `src/services/supabase/index.ts`:
  - `hasActiveSupabaseSession()` centralizes session token checks.
- Updated feature tests to mock the service abstraction (`hasActiveSupabaseSession`) rather than direct Supabase client internals.

## Verification
- Feature-layer audit command over `src/features/**` for direct Supabase usage returned no matches.
- `npm run --silent typecheck`
- `npm test -- --runInBand --watchAll=false`
- `npm run --silent test:smoke`
