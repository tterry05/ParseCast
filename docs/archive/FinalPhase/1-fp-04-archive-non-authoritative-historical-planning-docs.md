# FP-04: Archive non-authoritative historical planning docs

## Metadata
- Stage: Final Phase
- Epic: Final Cleanup and Validation
- Priority: 1 (1 = highest, 10 = lowest)
- Story Type: Final Phase Execution
- Source Feature: FP-04
- Status: Ready
- Depends On: none

## User Story
As a maintainer, I want outdated planning artifacts archived and labeled as non-authoritative, so that implementation agents only follow current, approved guidance.

## Scope and Intent
This story is implementation-ready and should be executed before final validation runs. The goal is to reduce ambiguity in planning docs without changing shipped product behavior.

## Implementation Contract (next-agent execution plan)

### Product Behavior (must deliver)
- Move superseded or duplicate historical planning docs into an archive location under `docs\archive\historical-planning\`.
- Keep authoritative, actively used docs in place (for example, `docs\storys\**`, setup guides, and current runbooks).
- Add an explicit non-authoritative banner/header to each archived document.
- Preserve file history and traceability so future contributors can recover context if needed.

### Technical Implementation (must deliver)
- Build an archive candidate list using repository history and current doc references.
- Use `git mv` for relocations to preserve blame/history.
- Update in-repo references that still point to moved files (excluding `README.md` edits if constrained by active task scope).
- Validate there are no remaining references to archived docs in active implementation paths.
- Keep changes documentation-only; do not alter app/runtime code in this story.

### Data and Configuration
- No schema migrations or Supabase changes.
- No environment variable changes.
- No new npm dependencies or scripts.
- Archive path and naming must be deterministic and human-readable.

### UX Surfaces
- Developer/documentation surface only (`docs\**`).
- No changes to mobile app UI/routes/player flows.
- Ensure archived docs clearly communicate they are historical reference only.

### Analytics and Observability
- No product analytics events are required.
- Capture archival summary in PR notes: moved file count, preserved source paths, and updated references.
- Ensure CI/doc checks (if present) remain green after doc moves.

## Acceptance Criteria
1. All identified non-authoritative planning docs are moved to `docs\archive\historical-planning\` with history preserved.
2. Each archived doc is clearly marked as non-authoritative/historical context.
3. Active implementation docs remain unchanged in authority and discoverability.
4. No active references point to old pre-archive paths.
5. No runtime/app code changes are included in the FP-04 PR.
6. FP-04 can be completed independently because `Depends On: none`.

## QA Checklist
- [ ] Candidate file list reviewed and approved before moves.
- [ ] `git --no-pager diff --name-status` confirms doc-only file operations.
- [ ] Spot-check confirms archived files include non-authoritative banner text.
- [ ] Reference search confirms no broken links/path references in active docs.
- [ ] PR summary includes before/after archive map.

## Dependencies
- None. This is the entry story for Final Phase cleanup sequencing.

## Out of Scope
- Rewriting product specs or changing feature requirements.
- Any TypeScript/runtime refactors.
- Test/typecheck execution (handled by FP-05 and FP-06).

## Definition of Done
- Archival changes are merged with clear non-authoritative labeling.
- Active docs no longer reference superseded planning files.
- FP-04 outputs are documented so FP-05 can proceed safely.
