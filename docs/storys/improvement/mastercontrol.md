# Improvement Master Control

Use this file as the orchestration contract for sequential/phased implementation of architectural and functional improvement stories.

## Agent Instructions: Single-Agent Phased Execution

**You are the primary execution agent for the entire Improvement Phase.** You must work through the stories systematically in phases, respecting the dependencies. Complete one phase entirely before moving on to the next.

**For every story you pick up, you MUST:**
1.  **Develop a detailed Implementation Plan** with specific code-level steps (files to change, logic to apply).
2.  **Document this plan** either in the story file itself or as a new section in this `mastercontrol.md` before starting the execution.
3.  **Empirically verify** all fixes, especially backend Edge Functions (using `supabase functions serve` or direct invocation).

## Story manifest

| Phase | ID     | Story                                             | Depends On | Story Spec                                                     |
| ----- | ------ | ------------------------------------------------- | ---------- | -------------------------------------------------------------- |
| 1     | IMP-14 | Fix Internal Server Error in generate-audio       | none       | [IMP-14](./2-imp-14-fix-generation-500-error.md)               |
| 1     | IMP-06 | Create GeminiService in Supabase _shared          | none       | [IMP-06](./2-imp-06-create-gemini-shared-service.md)           |
| 1     | IMP-07 | Extract GenerationOrchestrator to Supabase _shared | IMP-06     | [IMP-07](./2-imp-07-extract-generation-orchestrator.md)        |
| 1     | IMP-08 | Refactor GenerateAudio to use GenerationEngine    | IMP-14, 07 | [IMP-08](./2-imp-08-refactor-generate-audio-function.md)       |
| 1     | IMP-09 | Refactor GenerationJobs to use GenerationEngine   | IMP-07     | [IMP-09](./2-imp-09-refactor-generation-jobs-function.md)      |
| 2     | IMP-01 | Extract AudioService from ParsecastService        | none       | [IMP-01](./1-imp-01-extract-audio-service.md)                  |
| 2     | IMP-02 | Extract MonetizationService from ParsecastService | none       | [IMP-02](./1-imp-02-extract-monetization-service.md)           |
| 2     | IMP-03 | Extract AdminService from ParsecastService        | none       | [IMP-03](./1-imp-03-extract-admin-service.md)                  |
| 2     | IMP-04 | Extract ProfileService from ParsecastService      | none       | [IMP-04](./1-imp-04-extract-profile-service.md)                |
| 2     | IMP-05 | Deprecate and Remove ParsecastService             | IMP-01-04  | [IMP-05](./1-imp-05-remove-parsecast-service.md)               |
| 3     | IMP-15 | Auth & Profile Reliability (Sign-out, Deletion)   | none       | [IMP-15](./3-imp-15-auth-profile-reliability.md)               |
| 4     | IMP-16 | Player Engine Fixes & Now Playing Transition      | none       | [IMP-16](./4-imp-16-player-engine-navigation-fixes.md)         |
| 5     | IMP-18 | UI Enhancements for Hot Stories & Filters         | none       | [IMP-18](./5-imp-18-hot-stories-ui-enhancements.md)            |
| 5     | IMP-19 | UI Cleanup (Create screen, Voice badges)          | none       | [IMP-19](./5-imp-19-ui-cleanup-and-polish.md)                  |
| 6     | IMP-17 | Character Quota to Lifetime Generation Refactor   | Phase 2    | [IMP-17](./6-imp-17-lifetime-generation-refactor.md)           |
| 7     | IMP-10 | Split Profiles into Identity vs transient state   | none       | [IMP-10](./3-imp-10-split-profiles-table.md)                   |
| 7     | IMP-11 | Audit and optimize RLS for new tables             | IMP-10     | [IMP-11](./3-imp-11-audit-optimize-rls.md)                     |
| 7     | IMP-12 | Audit Features for Infrastructure Abstraction     | Phase 2    | [IMP-12](./4-imp-12-infrastructure-abstraction-audit.md)        |
| 7     | IMP-13 | Standardize Error Handling across all services    | Phase 1, 2 | [IMP-13](./4-imp-13-standardize-error-handling.md)             |

## Sequential Execution Plan

1. **Phase 1: Backend Reliability & Engine Refactor**
   - Address the critical 500 error in `generate-audio` first (IMP-14).
   - Concurrently extract shared AI logic and the Generation Engine into `_shared`.
   - Refactor generation endpoints to use the new Engine.
2. **Phase 2: Frontend Service Decomposition**
   - Systematically move logic out of `ParsecastService` into domain-specific services.
   - Decouple the UI from the monolithic service.
3. **Phase 3: Auth & Profile Reliability**
   - Solve the sign-out captcha bug and the account deletion "limbo" state.
   - Improve the verification guidance for new users.
4. **Phase 4: Player Engine & Navigation Fixes**
   - Resolve the multi-audio playback bug.
   - Polish the modal transition and navbar overlap issues.
   - Add new player actions.
5. **Phase 5: UI/UX Polish & Feature Updates**
   - Enhance Hot Stories with more meta-info (subreddit, voice, mode).
   - Clean up create screen and fix badge layout issues.
6. **Phase 6: Business Logic Alignment**
   - Move from the complex character count model to a simple lifetime generation model.
   - Remove ad-unlock barriers for podcast mode.
7. **Phase 7: Database & Infrastructure Audit**
   - Split the profiles table and optimize RLS.
   - Final audit for infrastructure leakage and standardized error handling.

## Live Session Logs

### [IMP-14] Fix Internal Server Error in generate-audio

- (Pending)
