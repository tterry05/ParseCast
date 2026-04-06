# FP-02: Remove retired search config and plumbing

## Metadata
- Stage: Final Phase
- Epic: Final Cleanup and Validation
- Priority: 1 (1 = highest, 10 = lowest)
- Story Type: Final Phase Execution
- Source Feature: FP-02
- Status: Ready
- Depends On: none
- Can Run In Parallel With: FP-01

## User Story
As a maintainer, I want retired search config/plumbing removed from code and tests, so that the repo reflects the current shipped surface without dead search/submit scaffolding.

## Scope and Intent
This story removes non-operational search plumbing and config references while preserving the current MVP generation flow.  
Assumption: search/submit story intake remains retired for MVP and should not be reintroduced as hidden plumbing.

## Implementation Contract (next-agent execution plan)

### Product Behavior (must deliver)
- Current Home/Create generation behavior remains unchanged.
- No user-facing search intake controls are exposed or implied.
- Documentation and tests align with the real deployed edge-function surface.

### Technical Implementation (must deliver)
- Remove retired edge scaffolding directories/files that no longer contain active handlers:
  - `supabase\functions\search-story\`
  - `supabase\functions\submit-story\`
- Remove stale search plumbing references in tests/mocks:
  - `test\src\app\auth-cta-navigation.test.tsx` (`searchStory` mock branch)
  - `test\src\supabase\functions\_shared\sentry.test.ts` (replace `search-story` path example with an active endpoint)
- Audit docs and implementation paths for stale search-plumbing references:
  - `docs\CURRENT_STATE_SUMMARY.md`
  - `docs\MVP_GAPS.md`
  - `supabase\EDGE_FUNCTION_TESTING.md`
- Handle retired config key cleanup with migration-safe behavior for `story_intake_search_enabled` (forward migration preferred over mutating already-applied migration history).

### Data and Configuration
- Retire `story_intake_search_enabled` from active config usage.
- Do not change active config keys for hot stories, quota, monetization, or auth.
- Do not add or assume secret env values.
- Keep migration history deterministic and reproducible for fresh environments.

### UX Surfaces
- No intended UI changes.
- Ensure no residual copy/state references suggest search intake still exists.
- Preserve existing auth CTA and create flow behavior.

### Analytics and Observability
- No new analytics events required.
- PR notes must include exact stale references removed and file paths touched.
- Add search-proof (`rg`) output showing no runtime/test references to retired `search-story`/`submit-story` plumbing outside historical docs/migrations.

## Acceptance Criteria
1. FP-02 is executable independently (`Depends On: none`).
2. Retired `search-story` and `submit-story` scaffolding is removed from active function tree.
3. Test/mocking surfaces no longer include stale `searchStory` plumbing where no API exists.
4. `story_intake_search_enabled` is removed from active config workflow via migration-safe approach.
5. Active generation/account/library flows remain behaviorally unchanged.
6. Cleanup proof shows no remaining runtime references to retired search plumbing.

## QA Checklist
- [ ] Verified dependency gate: FP-02 starts with no prerequisite stories.
- [ ] Confirmed retired function scaffolding paths are deleted and not referenced.
- [ ] Targeted tests updated for modified mocks/wrappers.
- [ ] `rg "search-story|submit-story|searchStory"` run across `src\`, `supabase\functions\`, and `test\src\`.
- [ ] Notes capture why any historical migration/doc references were intentionally retained.

## Dependencies
- None. This story can run in parallel with FP-01.

## Out of Scope
- Search-quota table/function teardown (FP-01).
- Search abuse-control infrastructure teardown (FP-03).
- Typecheck/full-suite validation gates (FP-05 and FP-06).

## Definition of Done
- Retired search config/plumbing is removed from active code/test paths.
- Repo references accurately reflect the shipped non-search MVP surface.
- FP-02 outputs are documented and do not block FP-01 or FP-03.

