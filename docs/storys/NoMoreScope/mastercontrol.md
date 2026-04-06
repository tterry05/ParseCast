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

