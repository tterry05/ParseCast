# NoMoreScope Master Control

Use this file as the orchestration contract for phased implementation of NoMoreScope stories.

## Agent Instructions: Orchestration & Delegation

**You are the primary execution agent for the entire NoMoreScope Phase.** You must work through the stories systematically in phases.
- Respect dependencies: Complete blocking stories before moving on.
- Parallel execution: Delegate non-dependent stories within the same phase to subagents concurrently.
- Global Context: Always adhere to the project's core architecture and rules.
- **Tooling & Debugging:** Incorporate `supabase mcp` and `mobile mcp` as needed. When debugging the bug stories, using `supabase mcp` to pull logs is highly recommended (specifically, check logs between 11:00 PM - 11:30 PM CST today for context on the generation/auth errors).
- **QA & Testing:** Use `mobile mcp` for on-device testing and visual validation when required.
- **Unit Testing:** You MUST write or update unit tests for every story to verify your logic changes. A story is not complete until its corresponding tests are updated and passing.
- **Context Compaction & Fleet Mode:** When compacting your context or summarizing progress, ALWAYS remember to stay in "fleet mode." Maximize your use of subagents for tasks, file modifications, and investigations to keep your own context clean and maintain parallel execution efficiency.
- **Session Logs:** Make sure subagents are leaving their session logs here in this file under the "Live Session Logs" section.
- **Verbose Logging in Code:** In the implementation, ensure you and your subagents are adding lots of logging (e.g., console logs, Supabase function logs, etc.) so we can debug things easily. Note: Do not worry about adding logging to the web project, focus on the main mobile app and Supabase backend.

**For every story you or a subagent picks up, you MUST:**
1.  **Review the Intended Files:** Focus your context window on the specific files listed in the story.
2.  **Develop a detailed Implementation Plan:** Document the code-level steps before writing code.
3.  **Pass the Validation Checkpoint:** Empirically verify the changes using the defined checkpoint steps before marking the story complete.

## Story manifest

| Phase | ID | Story | Depends On | Parallelizable | Story Spec |
| ----- | -- | ----- | ---------- | -------------- | ---------- |
| 1 | NN-01 | Fix Authentication and Account Creation Bugs | none | Yes | [NN-01](./1-nn-01-auth-bugs.md) |
| 1 | NN-02 | Fix Generation Job Foreign Key Constraint Error | none | Yes | [NN-02](./1-nn-02-generation-fkey.md) |
| 1 | NN-03 | Fix Audio Playback Overlap | none | Yes | [NN-03](./1-nn-03-audio-overlap.md) |
| 1 | NN-04 | Fix Voice Selection Default Bug | none | Yes | [NN-04](./1-nn-04-voice-default.md) |
| 2 | NN-05 | Fix Now Playing UI Rendering, Animation, and Scroll | none | Yes | [NN-05](./2-nn-05-now-playing-ui.md) |
| 2 | NN-06 | Improve Search Page Loading State | none | Yes | [NN-06](./2-nn-06-search-loading.md) |
| 2 | NN-07 | Improve Client-Side Error Handling | none | Yes | [NN-07](./2-nn-07-error-handling.md) |
| 2 | NN-08 | Optimize App and Hot This Week Loading Performance | none | Yes | [NN-08](./2-nn-08-performance.md) |
| 3 | NN-09 | Implement Account and Data Deletion | none | Yes | [NN-09](./3-nn-09-account-deletion.md) |
| 3 | NN-10 | Implement Report Issue Feature | none | Yes | [NN-10](./3-nn-10-report-issue.md) |
| 3 | NN-11 | Implement NSFW/Swearing Content Filter and Policy | none | Yes | [NN-11](./3-nn-11-nsfw-filter.md) |

## Execution Plan

1. **Phase 1: Critical Bugs**
   - Address NN-01
   - Address NN-02
   - Address NN-03
   - Address NN-04
   - **Phase 1 Validation:** Run the full unit test suite (`npm run test` or equivalent) and type checks (`npx tsc --noEmit` or equivalent) to ensure no regressions.

2. **Phase 2: UI/UX & Performance Improvements**
   - Address NN-05
   - Address NN-06
   - Address NN-07
   - Address NN-08
   - **Phase 2 Validation:** Run the full unit test suite and type checks to ensure no regressions.

3. **Phase 3: New Features**
   - Address NN-09
   - Address NN-10
   - Address NN-11
   - **Phase 3 Validation:** Run the full unit test suite and type checks to ensure no regressions.

4. **Phase 4: Deployment and UAT**
   - **Step 1:** Push everything to Supabase. Run `supabase db push` and `npm run supabase:deploy:functions`.
   - **Step 2:** Create an EAS APK build for standalone testing. Keep attempting and fixing errors until the build successfully completes.
   - **Step 3:** Use `mobile mcp` for comprehensive UAT testing. Act as a QA engineer: navigate the app, test the full system, take screenshots on each page, and compile a final QA report outlining functionality and UI state. Output this report into the `docs/` folder for review.

## Live Session Logs

- [2026-04-06] NN-01 (`nn-01-auth-bugs`) completed. Fixed duplicate-signup handling in `ProfileService`, hardened sign-in when `user_quotas` permissions fail, added auth debug logs, added migration `20260407150000_nn01_fix_user_quotas_auth_rls.sql`, and updated auth-related tests.
- [2026-04-06] NN-02 (`nn-02-generation-fkey`) completed. Added anonymous device pre-registration path before `generation_jobs` inserts in `supabase/functions/generation-jobs/index.ts`, expanded device lifecycle logs in `src/services/anonymous-device.service.ts`, and added test coverage in generation-jobs security tests.
- [2026-04-06] NN-03 (`nn-03-audio-overlap`) completed. Hardened player teardown and stale-player guards in `usePlayer`, added overlap diagnostics in `audioSlice`, and added test coverage ensuring previous episode playback is paused/removed before new playback starts.
- [2026-04-06] NN-04 (`nn-04-voice-default`) completed. Added normalized `default_voice_id` parsing, stored configured default voice metadata in `systemSlice`, applied config-driven startup voice selection in bootstrap, added bootstrap voice logs, and added tests for config parsing and bootstrap behavior.
- [2026-04-06] Phase 1 validation (`phase-1-validation`) passed. `npm run --silent typecheck` and `npm test -- --runInBand` both completed successfully.
- [2026-04-06] NN-05 (`nn-05-now-playing-ui`) completed. Fixed Now Playing static rendering (non-scrollable layout and bottom control visibility), improved player dismiss routing behavior, improved mini-player above-tab layering, and added player/mini-player diagnostics plus test coverage updates.
- [2026-04-06] NN-06 (`nn-06-search-loading`) completed. Added search button loading spinner with active "Searching..." state on manual search, added search diagnostics logs, and added loading-state test coverage.
- [2026-04-06] NN-07 (`nn-07-error-handling`) completed. Added friendly inline generation error UI, one-retry enforcement with report-issue escalation after retry exhaustion, expanded client/backend error diagnostics, and added tests for error mapping and error notice behavior.
- [2026-04-06] NN-08 (`nn-08-performance`) completed. Added cache-first hot-stories loading with in-flight dedupe and async icon hydration, added Hot This Week skeleton loading cards, added mobile/Supabase performance diagnostics, added DB indexes for ranked hot stories and likes lookups, and updated tests.
- [2026-04-06] Phase 2 validation (`phase-2-validation`) passed. `npm run --silent typecheck` and `npm test -- --runInBand` both completed successfully.
- [2026-04-06] NN-09 (`nn-09-account-deletion`) completed. Added account/data deletion flow support in Supabase edge function modes and mobile profile service, plus ParseCastWeb signed-in `/delete` surface and test coverage.
- [2026-04-06] NN-10 (`nn-10-report-issue`) completed. Added `reported_issues` Supabase migration + RLS, report-issue modal/service wiring in app, ParseCastWeb admin report queue page, and tests for mobile and web report flows.
- [2026-04-06] NN-11 (`nn-11-nsfw-filter`) completed. Added episode swearing/NSFW flags + backfill migrations, Gemini transcript safety assessment + NSFW blocking/refund behavior in generation handlers, app-side "Block bad language" toggles and feed filtering, admin safety rule support, terms update, and test coverage.
- [2026-04-06] Phase 3 validation (`phase-3-validation`) passed. `npm run --silent typecheck` and `npm test -- --runInBand` both completed successfully.
- [2026-04-06] Phase 4 Step 1 (`phase-4-supabase-deploy`) passed. `supabase db push` applied outstanding migrations and `npm run --silent supabase:deploy:functions` deployed active edge functions.
- [2026-04-06] Phase 4 Step 2 (`phase-4-eas-build`) passed. Android APK EAS build completed successfully: `62a6c1f0-b332-4607-ad2f-a8d7301f66c5`.
- [2026-04-06] Phase 4 Step 3 (`phase-4-uat-report`) blocked. `mobile_list_available_devices` returned no devices, so automated mobile MCP UAT and screenshot capture could not be executed in this environment.
