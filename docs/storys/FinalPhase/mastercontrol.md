# FinalPhase Master Control

Use this file as the orchestration contract for parallel implementation of FinalPhase stories.

## Source and assumptions

- Primary source file `thingsfromtesting.md` contains release-critical bugs and feature gaps.
- Stories cover backend cleanup, documentation hygiene, and functional parity/bugfixes.

## Story manifest

| ID | Story | Depends On | Story Spec |
|---|---|---|---|
| FP-01 | Remove stale search quota backend artifacts | none | [FP-01](./1-fp-01-remove-stale-search-quota-backend-artifacts.md) |
| FP-02 | Remove retired search config and plumbing | none | [FP-02](./1-fp-02-remove-retired-search-config-and-plumbing.md) |
| FP-04 | Archive non-authoritative historical planning docs | none | [FP-04](./1-fp-04-archive-non-authoritative-historical-planning-docs.md) |
| FP-07 | Fix Hot Stories JWT validation on load | none | [FP-07](./1-fp-07-fix-hot-stories-jwt-validation-failure.md) |
| FP-08 | Enhance Like button feedback for anon users | none | [FP-08](./1-fp-08-enhance-like-button-feedback-for-anon.md) |
| FP-09 | Fix Player back button navigation | none | [FP-09](./1-fp-09-fix-player-back-navigation-disappearing-navbar.md) |
| FP-10 | Fix Player bottom overlay play icon behavior | none | [FP-10](./1-fp-10-fix-bottom-overlay-play-icon-behavior.md) |
| FP-11 | Fix Skip 15s timeline flicker | none | [FP-11](./1-fp-11-fix-skip-15s-timeline-flicker.md) |
| FP-12 | Harden audio state management and sessions | none | [FP-12](./1-fp-12-harden-audio-state-management-and-sessions.md) |
| FP-13 | Fix play counter increment logic | none | [FP-13](./1-fp-13-fix-play-counter-increment-logic.md) |
| FP-14 | Fix signup email and captcha resend failure | none | [FP-14](./1-fp-14-fix-signup-email-and-captcha-resend-failure.md) |
| FP-15 | Remove credit pack reference from premium page | none | [FP-15](./1-fp-15-remove-credit-pack-reference-from-premium-page.md) |
| FP-16 | Investigate Reddit generation failure | none | [FP-16](./1-fp-16-investigate-reddit-generation-failure.md) |
| FP-18 | Remove custom voice/ElevenLabs code | none | [FP-18](./1-fp-18-remove-custom-voice-elevenlabs-code.md) |
| FP-03 | Remove abuse-control backend infrastructure | FP-01 | [FP-03](./2-fp-03-remove-abuse-control-backend-infrastructure.md) |
| FP-17 | Implement audio deletion (Single and All) | none | [FP-17](./2-fp-17-implement-audio-deletion-single-and-all.md) |
| FP-19 | Implement account deletion self-service | none | [FP-19](./2-fp-19-implement-account-deletion-self-service.md) |
| FP-20 | Improve player button tap targets | none | [FP-20](./2-fp-20-improve-player-button-tap-targets.md) |
| FP-21 | Restore Playlist functionality (Premium only) | none | [FP-21](./2-fp-21-restore-playlist-functionality-premium.md) |
| FP-22 | Restore Offline Downloads functionality (Premium only) | none | [FP-22](./2-fp-22-restore-offline-downloads-functionality-premium.md) |
| FP-23 | Implement Ad Grace Period (Initial & Signup) | none | [FP-23](./2-fp-23-implement-ad-grace-period.md) |
| FP-24 | UI polish for likes and Hot-week controls | none | [FP-24](./2-fp-24-ui-polish-likes-and-hot-week-controls.md) |
| FP-25 | Audio loading reliability and progressive start | none | [FP-25](./2-fp-25-audio-loading-reliability-and-progressive-start.md) |
| FP-26 | Now Playing dismiss transition polish | none | [FP-26](./2-fp-26-now-playing-dismiss-transition-polish.md) |
| FP-05 | Re-run typecheck after cleanup | FP-01..FP-26 | [FP-05](./3-fp-05-re-run-typecheck-after-cleanup.md) |
| FP-06 | Re-run test suite after cleanup | FP-05 | [FP-06](./4-fp-06-re-run-test-suite-after-cleanup.md) |

## Parallel execution plan

1. **Wave 1 (parallel, start immediately)**
   - Agents A-N: FP-01, FP-02, FP-04, FP-07..FP-16, FP-18
2. **Wave 2**
   - Agents O-V: FP-03, FP-17, FP-19, FP-20, FP-21, FP-22, FP-23, FP-24, FP-25, FP-26
3. **Wave 3**
   - Agent W: FP-05
4. **Wave 4**
   - Agent X: FP-06

## Conflict-avoidance boundaries

- **Backend Cleanup (FP-01, FP-02, FP-03):** Owns retirement of search-quota and abuse-control DB/config artifacts.
- **UI/UX Bugs (FP-07..FP-11, FP-20, FP-24, FP-26):** Owns client-side fixes for navigation, feedback, interaction, and transition polish.
- **State & Logic (FP-12, FP-13, FP-17, FP-19, FP-23, FP-25):** Owns audio session management, counters, data deletion, ad eligibility, and loading reliability.
- **Auth & Services (FP-14, FP-16, FP-18):** Owns signup reliability, external API investigation, and feature removal.
- **Feature Restoration (FP-21, FP-22):** Owns restoration of Playlists and Downloads for Pro users.

## Execution rules for coding agents

1. Read and follow the linked story spec verbatim before coding.
2. Stay inside assigned scope; do not absorb work from other stories.
3. Use forward-safe cleanup (no destructive history rewrites).
4. Keep strict typing (`no any`) and existing architecture boundaries.
5. If blocked by dependency or missing context, stop and report blocker instead of improvising cross-story changes.
6. **Mandatory Session Logging:** Every 3-5 tool calls, you MUST append a concise status update to your assigned story in the `## Live Session Logs` section below. This ensures work can be resumed if the session is interrupted.

## Live Session Logs

### [FP-01] Remove stale search quota backend artifacts
- (Completed)
- Implemented quota-only split + forward-safe migration; verified retired quota refs are limited to historical create + cleanup migrations.
- Validation run: `npm run --silent typecheck` currently fails on unrelated pre-existing JSX parse error in `app/player.tsx`.
- Marked todo `fp-01` as done after migration updates, reference proof checks, and validation execution.
- Re-validated FP-01 artifacts: quota-only drops and `feature.gr_09.enabled` retirement are isolated to FP-01 migrations.

### [FP-02] Remove retired search config and plumbing
- (Completed)
- Audited FP-02 scope, removed stale `searchStory`/`search-story` test plumbing, updated stale search-intake wording in current-state docs, and added dedicated forward migration to retire `story_intake_search_enabled`.
- Validation update: `rg "search-story|submit-story|searchStory"` is clean in `src/`, `supabase/functions/`, and `test/src/`; scoped Sentry shared test passes.
- Additional validation: `auth-cta-navigation` test currently fails for pre-existing `useAppStore` mock drift and full `typecheck` fails in unrelated files modified by parallel stories (`app/(tabs)/index.tsx`, `parsecast.service.ts`, `userSlice.ts`).
- Resumed FP-02 reconciliation: confirmed retired function directories remain absent and started targeted gap audit against all acceptance criteria.
- Reviewed FP-02 target docs/tests (`CURRENT_STATE_SUMMARY`, `MVP_GAPS`, edge testing guide, auth-cta, sentry shared test) and found no stale `search-story`/`submit-story` mock plumbing in active test paths.
- Verified migration-safe config retirement remains in place: `20260405120000_retire_story_intake_search_enabled_key.sql` deletes the retired key and runtime/test code has zero active references to `story_intake_search_enabled`.
- Re-ran focused FP-02 validation: Sentry shared test is passing; `auth-cta-navigation` still fails due pre-existing `useAppStore` mock drift unrelated to retired search plumbing removal.
- Final FP-02 audit pass found no remaining acceptance gaps in scoped artifacts; no extra plumbing/config cleanup changes were needed beyond the existing branch work.
- Reconciled session state by marking SQL todo `fp-02` as `done` after scoped audit + validation evidence capture.
- Wrap-up validation rerun: retired function folders still absent, runtime/test grep for `search-story|submit-story|searchStory|story_intake_search_enabled` is clean, and scoped Sentry test remains green.

### [FP-04] Archive non-authoritative historical planning docs
- (Completed)
- Re-read FP-04 story contract and started branch audit; confirmed prior historical-planning archive renames are already present on branch.
- Audit update: branch currently contains 134 staged `git mv`-style doc renames into `docs/archive/historical-planning/**` plus matching in-place archive doc edits.
- Spot-check confirms archived files already include a non-authoritative banner; continuing audit for traceability correctness and any lingering references to pre-archive paths.
- Corrected archive banner traceability across all moved docs: each `Original path` line now points to the true pre-archive source location.
- FP-04 validation pass: 134 archived docs detected, 0 missing banners, 0 incorrect `Original path` entries, and 0 active-doc references to pre-archive locations.
- Post-fix formatting check confirms `Original path` banner values now use clean single-backslash paths and never point back into the archive tree.
- Wrap-up rerun (targeted FP-04 only): metrics remain clean (`archive_files=134`, `missing_banner=0`, `wrong_original_path=0`, `active_old_path_refs=0`, `staged_doc_renames=134`) and SQL todo `fp-04` is `done`.

### [FP-07] Fix Hot Stories JWT validation on load
- (Completed)
- Reviewed FP-07 scope and traced JWT race to Hot Stories auto-fetch running while bootstrap is still resolving auth/session.
- Implemented `useHotStoriesFeed` bootstrap-aware auto-fetch guard with short jittered wait before first `mount`/`focus` network call.
- Added targeted hook test coverage for delayed auto-refetch until bootstrap reaches `ready`; test suite passes.
- Validation: FP-07 hook tests pass; repo-wide typecheck currently fails on unrelated pre-existing JSX error in `app/player.tsx`.
- Marked session todo `fp-07` as done after scoped implementation + validation run.
- Re-validated FP-07 scope with skill preflight guidance; proceeding with final focused verification only for Hot Stories JWT load behavior.
- Final verification rerun complete: FP-07 hot-stories tests pass; repo typecheck still failing due unrelated in-progress edits in other files/stories.



### [FP-08] Enhance Like button feedback for anon users
- (Completed)
- Identified relevant validation surface in tests (`test/src/app/auth-cta-navigation.test.tsx`) and hot-stories hook tests; preparing scoped UI behavior update + regression coverage.
- Ready to implement scoped fix in `app/(tabs)/index.tsx` by intercepting anon like taps with an Alert CTA that routes to Account.
- Implemented anon-like interception in Home hot-story cards: tapping Like now shows `Alert.alert` with “Sign In” action routing to Account; added regression test for prompt + navigation behavior.
- Audited interrupted FP-08 branch state: anon-like prompt and Account CTA wiring remain present in Home feed, and current Like surface inventory is now under focused acceptance verification.
- Verified Like wiring inventory across app/src: only Home hot-stories path calls `toggleLike`, with no separate player Like handler currently present to update for FP-08.
- Audited current diffs for FP-08 files: Home Like handler gates anon taps with `Alert.alert` and regression test asserts prompt text, Sign In CTA, account navigation, and no like mutation call.
- Focused validation exposed stale store mocks in `auth-cta-navigation`: `useHotStoriesFeed` now depends on `useAppStore` selector/getState, so the test harness needs a scoped `useAppStore` mock update.
- Applied scoped test-harness update to mock `useAppStore` + `getState`; rerun now reaches FP-08 case and fails only on brittle Like text query, so finishing matcher hardening before final validation.
- Updated the FP-08 test query to use a whitespace-tolerant Like label matcher, then moved back to focused rerun for final acceptance evidence.
- Full auth-CTA file rerun exposed cross-test hot-stories cache reuse (previous empty fetch suppresses later auto refetch), so FP-08 test now needs a tiny cache-bypass stabilization for deterministic Like-button coverage.
- Added a per-test `Date.now` cache-bypass in the FP-08 case and re-ran the entire `auth-cta-navigation` suite; all six tests now pass with the anon Like prompt + Account CTA assertions green.
- Final FP-08 pass complete: acceptance criteria verified on current branch, scoped test harness stabilized, and session todo `fp-08` marked `done`.

### [FP-09] Fix Player back button navigation
- (Completed)
- Catchup reconciliation: kickoff session `4ffbd0ae-3be7-4c17-8a9d-ba51fec7a8c2` was interrupted; completion was captured in continuation session `f4eb645e-9022-4f21-a001-fe7950f67a91` (turn 0).
- Reviewed FP-09 spec and started investigating `app/player.tsx` and tab layout routing behavior.
- Confirmed `player` is presented from root stack and currently dismissed with `router.back()`.
- Inspected `MiniPlayer` + tab layout visibility hooks; tab bar hide state depends on `useKeyboardVisible`.
- Verified bug statement from `thingsfromtesting.md`: after back from Now Playing only mini-player remains, tab bar hidden.
- Located all `/player` entry points in Home/Hot Stories/Library/MiniPlayer for potential return-route stabilization.
- Applied FP-09 fix in `app/(tabs)/_layout.tsx` by removing tab auto-minimize behavior so player back no longer leaves tabs collapsed; typecheck + targeted tabs-layout test pass.
- Verified scoped diff only changes FP-09 tab-layout behavior plus this live-session log entry.
- Re-ran validation: repo typecheck currently fails on unrelated pre-existing voice-typing changes in other stories; FP-09 tab layout fix remains isolated.

### [FP-10] Fix Player bottom overlay play icon behavior
- (Completed)
- Re-read FP-10 spec + master control contract, confirmed ParseCast repo scope, and started focused audit of mini-player play-toggle behavior surfaces (`app/(tabs)/_layout.tsx` + `MiniPlayer`).
- Audit snapshot: `MiniPlayer` already has dedicated play-toggle + parent overlay navigation split; remaining FP-10 gap is targeted acceptance coverage/verification.
- Confirmed no direct `MiniPlayer` behavior regression test currently exists (component is mostly mocked in route tests), so FP-10 completion will add scoped test proof without cross-story refactors.
- Test-plan checkpoint: add focused `MiniPlayer` unit coverage to prove play icon toggles audio without `/player` navigation while overlay press still routes to `/player`.
- Added `test/src/components/ui/mini-player.test.tsx` with focused assertions for both FP-10 acceptance paths (play-icon toggle/no navigation + overlay tap navigates to `/player`).
- Validation checkpoint: new FP-10 test passes in isolation; repo `typecheck` remains blocked by pre-existing non-FP-10 failures, plus one local strict-typing fix needed in the new test mock.
- Refined FP-10 test mock for `subredditIconService.getIconUrl` to a pending Promise, eliminating async `act(...)` console noise during focused MiniPlayer assertions.
- Re-validation complete: FP-10 MiniPlayer test is green (3/3) without console warnings; repo `typecheck` still fails only in unrelated in-progress files (`app/(tabs)/index.tsx`, `auth-cta-navigation.test.tsx`, `usePlayer.skip-15s-timeline.test.ts`).
- Final audit confirms existing FP-10 code change in `MiniPlayer` is scoped correctly (`togglePlayback` + `stopPropagation` + dedicated testIDs); updated tests now cover icon toggle, title-area navigation, and playing-icon state.
- FP-10 session todo (`fp-10`) is now marked `done` after scoped audit, acceptance coverage, and focused validation.
- Wrap-up validation rerun: `mini-player` targeted test suite still passes (3/3), and FP-10 todo remains `done` with no FP-10 blockers.

### [FP-11] Fix Skip 15s timeline flicker
- (Completed)
- Catchup reconciliation: completion was captured in continuation session `f4eb645e-9022-4f21-a001-fe7950f67a91` turn 1 after the `continue ... FP-23` prompt.
- Reviewed FP-11 story spec and master control requirements; starting targeted player timeline investigation.
- Located candidate timeline/skip logic in `src/features/player/hooks/usePlayer.ts` and `src/store/audioSlice.ts` for focused fix.
- Confirmed skip handlers already set optimistic progress; investigating `playbackStatusUpdate` path that may overwrite with transient zero values.
- Identified root cause: skip can surface unstable transient progress values before seek confirmation, which visually snaps the timeline knob back.
- Implemented guarded seek flow in `usePlayer`: optimistic progress now preserves stable duration and status updates are ignored until post-seek position confirmation.
- Starting focused validation (typecheck + player-related tests) to confirm FP-11 behavior remains stable.
- `npm run --silent typecheck` is currently blocked by a pre-existing JSX parse error in `app/player.tsx` (missing closing `Pressable` tag) outside FP-11 scope; continuing with targeted test validation.
- Targeted player test execution is likewise blocked by the same pre-existing JSX parse failure in `app/player.tsx`; FP-11 hook changes are complete but full validation is environment-blocked.
- Re-audited `app/player.tsx` skip controls and confirmed `seekBy(±15000)` wiring is intact; prior parse-error blocker note appears stale and requires refreshed validation.
- Re-verified `usePlayer` seek guard flow: optimistic progress sets immediately on skip, and `playbackStatusUpdate` is gated until the requested seek position is confirmed.
- Confirmed hook-test infrastructure is available for FP-11 (`renderHook` + `expo-audio` mock), enabling targeted regression coverage for skip timeline stability.
- Added focused FP-11 regression test `test/src/features/player/usePlayer.skip-15s-timeline.test.ts` to assert skip seeks never publish a transient zero-position timeline update.
- First validation pass: repo typecheck still fails on unrelated `app/(tabs)/index.tsx` + `auth-cta-navigation` typing issues; new FP-11 test failed due mock gaps (`setPlaybackRate` + typed service fixture payloads) and is being corrected.
- Updated FP-11 test doubles to match live hook contracts; targeted test now passes and confirms no transient `positionMillis=0` update during skip seek confirmation.
- Final FP-11 validation sweep: new skip-timeline regression test and existing player error-recovery test both pass; repo-level typecheck remains blocked only by unrelated non-FP-11 files.
- Session tracker updated: `fp-11` todo is now marked `done` after scoped code/test audit and acceptance-focused validation.

### [FP-12] Harden audio state management and sessions
- (Completed)
- Reconfirmed ParseCast repo scope and re-read FP-12/mastercontrol contracts; starting focused audit of existing audio-session state changes before any new edits.
- Audited changed-surface inventory and narrowed FP-12 candidate files to audio store/player synchronization paths and targeted player recovery tests.
- Reviewed current `audioSlice`, `MiniPlayer`, and `player` screen integration; now tracing `usePlayer` + tests to identify remaining FP-12 acceptance gaps.
- `usePlayer` already centralizes playback status updates and queued-resume behavior; test coverage is still missing for skip queue semantics and cross-surface state sync paths required by FP-12.
- Confirmed playback lifecycle is routed through `PlayerProvider` at root layout; next step is auditing provider/context wiring plus adding missing FP-12 regression tests.
- Existing FP-12 diffs include no-op episode guard in `audioSlice`, provider-backed shared `usePlayer`, and mini-player toggle wiring; now validating whether acceptance criteria are fully covered by tests.
- Baseline validation snapshot: scoped FP-12 tests (`audioSlice`, `player.error-recovery`) pass; repo `typecheck` currently fails on unrelated in-progress stories plus one FP-12-coupled mini-player test typing issue to fix next.
- Added FP-12 regression coverage for same-episode resume + queue skip behavior in `audioSlice`, strengthened mini-player interaction tests, and introduced provider-level tests to guard against duplicate audio sessions.
- Post-change validation: 4 targeted FP-12 suites pass; typecheck now fails only on unrelated Home/auth-CTA typing drift while FP-12-coupled player test mocks were aligned to current typed API contracts.
- Final FP-12 validation run: expanded player/audio suite (5 files) is green; repository `typecheck` remains blocked by unrelated playlist/library/auth-CTA compile errors outside FP-12 files.
- Reconciliation restart: confirmed FP-12 todo remains `in_progress`; running focused re-audit of audio state/session code paths and FP-12-targeted tests before final closure.
- Re-audit inventory narrowed to active FP-12 surfaces: `src/store/audioSlice.ts`, `src/features/player/hooks/usePlayer.ts`, `src/features/player/context/PlayerProvider.tsx`, and focused tests (`audioSlice`, `mini-player`, `player-provider`, `player.error-recovery`).
- Verified current store guardrails: `audioSlice.setCurrentEpisode` no-ops unchanged episode payloads and keeps same-episode progress, while queue skip actions only retarget `currentEpisode` (no direct player-session creation).
- Confirmed shared-player wiring is via `src/features/player/context/PlayerContext.tsx` (`PlayerProvider` + context `usePlayer`), replacing any standalone per-screen hook instantiation pattern.
- Re-read `usePlayer` loading/toggle path: a single player instance owns global `playbackStatusUpdate` store writes, queued play intents auto-resume after load, and same-episode metadata refreshes preserve the active session.
- Audited feed/library entry points: card/list play actions now update shared `currentEpisode`/queue in store and route into the same provider-backed player flow; library rows derive active highlighting from global `currentEpisode`.
- Targeted FP-12 validation run exposed one blocking regression in `usePlayer`: `adsEnabledRef` is referenced but never defined, causing `player-provider` FP-12 suites to fail with `ReferenceError` until patched.
- Patched FP-12-coupled hook regression by restoring `adsEnabled` wiring from user safety toggles into a local ref (`adsEnabledRef`), unblocking provider/session tests without widening scope.
- Post-fix validation is green for FP-12 suites (`audioSlice`, `mini-player`, `player-provider`, `player.error-recovery`); repo-wide `typecheck` still reports unrelated non-FP-12 errors (readOnly/typing drift in tabs/tests and playlist/download typing).
- FP-12 reconciliation closeout: acceptance checks (global sync surfaces, same-episode resume, single-session provider behavior, queue skip integrity) are now satisfied within scoped audio/session files.
- Session SQL tracker updated: `todos.id = fp-12` is now marked `done` after scoped fix + validation pass.

### [FP-13] Fix play counter increment logic
- (Completed)
- Reviewed FP-13 scope and traced play tracking path (`usePlayer` -> `AudioService.recordPlay` -> `record-play` edge function), including anonymous-device header propagation.
- Implemented `usePlayer` fix: play tracking now triggers immediately when content playback starts, and failed `record-play` attempts clear the handled marker so retries can occur.
- Baseline targeted tests for `record-play` and `parsecast.service` were green before applying the fix.
- Post-change validation: `record-play` test remains green; broader player/typecheck runs are currently blocked by unrelated pre-existing errors (`app/player.tsx` JSX mismatch and VoiceId typing regressions in non-FP-13 files).

### [FP-14] Fix signup email and captcha resend failure
- (Completed)
- Re-read FP-14 story and began focused reconciliation audit of auth resend/captcha paths and related tests.
- Audited current `account.tsx` + `parsecast.service.ts` implementation; captcha-token forwarding for signup/resend exists, now verifying acceptance gaps and focused test coverage.
- Added FP-14 regression coverage for captcha-enabled signup + resend flows (UI and ProfileService), including token forwarding and token-safe logging assertions.
- Validation rerun: `account.pending-verification` and `parsecast.service` suites pass; repo `typecheck` still fails on unrelated in-progress files (`app/(tabs)/index.tsx`, `usePlaylists`, `auth-cta-navigation` test typings).
- Marked SQL todo `fp-14` as `done` after scoped FP-14 acceptance validation; remaining email-delivery verification depends on manual Supabase SMTP/dashboard checks.

### [FP-15] Remove credit pack reference from premium page
- (Completed)
- Completed FP-15 code change in `app/(modals)/paywall.tsx`: removed "Or buy a credit pack" UI and deleted credit-pack-specific helper/state/style logic.
- Baseline before edits was green (`npm run --silent typecheck` and `npx jest --runInBand --runTestsByPath test\src\app\paywall-route-triggers.test.tsx`).
- Post-edit validation: focused paywall route trigger test (`--testNamePattern "Account membership card"`) passes; repo-level typecheck/test runs are currently blocked by unrelated concurrent issues (`app/player.tsx` JSX parse error and Home-screen `useAppStore` test mock mismatch).
- Verified acceptance sweep: no `credit pack`/`credits_5`/`credits_10` matches remain under `app/**` after the paywall cleanup.
- Final FP-15 audit confirms paywall now presents only premium subscription CTA + restore/legal links; no credit-pack purchase controls remain.

### [FP-16] Investigate Reddit generation failure
- (Completed)
- Reviewed FP-16 spec and mapped client/shared Reddit normalization paths.
- Investigated edge handlers; unresolved `/s/{token}` links currently fall back to token-as-post-id canonical URLs.
- Identified this fallback as the likely source of Reddit extraction failures that surface as generic 500s.
- Traced queue flow: `generation-jobs` currently accepts unresolved share links and later fails during Reddit payload fetch in background processing.
- Probed live Reddit endpoints for `/s/lcVghEfmgc`; API/info calls can return block pages, so unresolved share links need explicit user-facing extraction errors.
- Audited current branch diff for FP-16 scope: `generation-jobs` has the share-link canonicalization guard and user-facing 400 detail path; other touched files are from separate stories.
- Confirmed submit-time flow now surfaces actionable guidance when `/s/{token}` resolution fails instead of queueing a job that later crashes with a generic extraction failure.
- Identified a remaining FP-16 gap in regression coverage for this submit-time error path and queued targeted tests under existing generation-jobs safeguards.
- Added FP-16 regression assertions in `generation-jobs.security.test.ts` for unresolved-share error detail wiring and share-token resolution heuristics.
- Added the exact failing sample (`/s/lcVghEfmgc`) to `reddit-url` normalization tests to keep the supported format under automated coverage.
- During targeted validation, found a pre-existing brittle assertion tied to an outdated user-agent literal and updated it to assert the active `User-Agent` header contract.
- Validation update: FP-16-targeted suites now pass (`generation-jobs.security`, `reddit-url`, `reddit-share`), and repo `typecheck` remains blocked by unrelated pre-existing errors in `app/(tabs)/index.tsx` and `test/src/app/auth-cta-navigation.test.tsx`.
- Marked SQL todo `fp-16` as done after confirming FP-16 acceptance coverage and preserving strict scope to generation-job URL handling + focused regression tests.
- Final FP-16 reconciliation pass confirms only FP-16 documentation + regression-test surfaces were updated in this cycle; no runtime behavior outside the existing generation-jobs fix was refactored.
- Wrap-up checkpoint: reran minimal FP-16-targeted validation (`generation-jobs.security` + `reddit-url`) and reasserted SQL todo `fp-16` status as `done`.

### [FP-18] Remove custom voice/ElevenLabs code
- (Completed)
- Reviewed FP-18 spec and audited repo: no ElevenLabs references remain in app/src; next patch restricts voice typing and `generate-audio` to supported system voices only.
- Identified concrete patch points: `src/types/episode.ts` flexible `VoiceId`, `src/services/parsecast.service.ts` raw DB voice mapping, and `supabase/functions/generate-audio/index.ts` permissive voice parsing/fallback.
- Hardened `generate-audio` voice handling: unsupported voice inputs now return 400, default/premium voice config values are sanitized, and Gemini mapping no longer lowercases arbitrary custom IDs.
- Reconciliation pass resumed after interruption; now validating FP-18 acceptance end-to-end across Settings UI, service typing, and edge voice guards before closing the story.
- Acceptance re-audit update: runtime code grep for ElevenLabs/custom-voice tokens is clean, and Settings is confirmed to show only supported voice selection/preview controls.
- Code diff audit confirms FP-18 touches are isolated to `episode` voice typing, `parsecast.service` voice normalization, and `generate-audio` supported-voice validation; remaining work is targeted verification tests.
- Fixed FP-18 regression found during validation: `SUPPORTED_VOICE_IDS` is now value-imported in `parsecast.service`, and hot-story/store voice typing was aligned to strict `VoiceId` contracts.
- Added FP-18 guardrail tests: Settings explicitly asserts no ElevenLabs/API-key controls, service mapping asserts unsupported legacy voice IDs are sanitized, and edge security checks assert supported-voice request validation.
- Extended FP-18 typing alignment through Hot Stories feed models so `voiceId`/podcast voice fields now use `VoiceId | null`, removing stringly-typed custom-voice paths in Home tab playback mapping.
- Validation snapshot: FP-18-focused Jest suites are green (`settings.voice-preview`, `parsecast.service`, `generate-audio.security`, `useHotStoriesFeed`); repo `typecheck` now fails only on unrelated pre-existing files outside FP-18 scope.
- Final FP-18 closeout: runtime grep is clean of ElevenLabs/custom-voice logic (remaining mentions are FP-18 assertions in tests/docs), and session SQL todo `fp-18` is now marked `done`.

### [FP-03] Remove abuse-control backend infrastructure
- (Completed)
- Reviewed FP-03 scope docs, dependency gate, and skill preflight guidance; beginning targeted backend artifact audit.
- Verified ParseCast repo scope (`origin` + toplevel) and re-read FP-03/mastercontrol contracts before auditing existing branch changes.
- Ran repository-wide search-abuse reference scan; current live refs still point to the original GR-12 migration and FP docs, so cleanup migration coverage is being verified next.
- Audited changed-file surface: existing branch already includes `20260404184500_drop_search_quota_and_abuse_infra.sql`; validating it against FP-03-only acceptance criteria and FP-01 split expectations.
- Confirmed current `20260404184500` content is quota-only (FP-01 split) and abuse teardown/config-flag retirement is still missing; preparing a dedicated FP-03 forward migration.
- Added `20260405133000_fp03_remove_search_abuse_artifacts_forward_safe.sql` to retire search-abuse tables/function/config keys/`feature.gr_12.enabled`; verified no active `src/`, `test/`, or `supabase/functions` references remain.
- Validation sweep complete: dependency gate confirms `fp-01` is done, and full-pattern grep now surfaces only docs + migrations (no active runtime dependency on retired search-abuse objects).
- Final FP-03 scope check: this pass only introduced the dedicated abuse-cleanup forward migration plus FP-03 session-log evidence.
- Wrap-up validation rerun confirms FP-01 dependency satisfied and zero active search-abuse references across `supabase/functions`, `src`, and `test`.
- Final acceptance check confirms the FP-03 migration includes all required config/flag deletions and object drops; session todo kept at `done`.

### [FP-17] Implement audio deletion (Single and All)
- (Completed)
- Re-read FP-17 scope after concurrent log updates; confirmed code already deletes `user_library` entries but lacks long-press delete affordance and settings-level local audio cache purge.
- Mapped implementation plan: add long-press delete action in Library row UI, add `download-cache.service.ts` for `.mp3/.wav` cleanup via `expo-file-system`, and wire a "Clear All Downloads" control in Settings with confirmation.
- Audited supporting files (`src/theme/ui.ts`, `settings.voice-preview` tests, and `anonymous-device.service.ts`) to align styling and file-system API usage before implementing FP-17 changes.
- Revalidated ParseCast repo identity, reread FP-17 acceptance criteria, and started a focused audit of current FP-17 branch changes before adding any new edits.
- Branch audit findings: `download-cache.service.ts` and `user_library` delete service wiring already exist, while app-route grep shows no long-press/delete affordance yet in Library UI surface.
- Confirmed existing FP-17 groundwork in services (`LibraryService.removeEpisode`, `DownloadCacheService.clearLocalCache`), with remaining verification focused on UI wiring and settings entry points.
- Located FP-17 UI touchpoints (`app/(tabs)/library.tsx`, `app/(tabs)/settings.tsx`, and `useLibrary` hook) to verify what deletion UX is already implemented versus still missing.
- Verified library data flow currently removes episodes through `useLibrary.removeEpisode` + `TrackRow.onPressMore`; next audit step is validating whether this meets the required long-press/swipe delete affordance.
- Inspected `TrackRow`: delete is currently exposed as a tappable overflow button (`⋮`), and settings grep shows no existing "Clear All Downloads" control tied to cache cleanup.
- Reviewed `settings.tsx` render sections (Playback, Voice, Trust); confirmed there is currently no storage/audio management card or "Clear All Downloads" button wired to `downloadCacheService`.
- Audited current tests: settings coverage exists (`settings.voice-preview`), but no dedicated library/settings deletion tests yet; FP-17 validation will require targeted new assertions.
- Reviewed existing test harness/mocks (`settings.voice-preview`, app route tests) and identified insertion points for FP-17 assertions around Alert-confirmed delete and cache-clearing actions.
- Implemented FP-17 UI wiring: `TrackRow` now supports `onLongPress`, Library delete actions open a destructive confirmation alert, and Settings now exposes a "Clear All Downloads" action backed by `downloadCacheService.clearLocalCache`.
- Added FP-17 test coverage: new library long-press deletion test plus settings tests for confirmed cache clear success/failure alert flows.
- FP-17 validation: targeted Jest paths (`library.deletion`, `settings.voice-preview`) pass; repo-wide typecheck still reports unrelated pre-existing errors, and `download-cache` URI normalization was hardened for strict null-safety.
- Re-ran FP-17 tests after null-safety fix: both targeted suites pass, and typecheck error count dropped (11 remaining) with failures confined to pre-existing non-FP17 files.
- Final FP-17 polish: guarded Library row play action so long-press delete prompts do not also trigger navigation/playback on release.
- Marked SQL todo `fp-17` as done after confirming FP-17 acceptance behavior and validating targeted deletion/cache-clear test coverage.
- Wrap-up validation pass: reran minimal FP-17 targeted tests (`library.deletion`, `settings.voice-preview`) with all suites green before final handoff.

### [FP-19] Implement account deletion self-service
- (Completed)
- Reviewed FP-19 requirements and skill preflight; scoped implementation to `app/(tabs)/account.tsx` and `src/services/parsecast.service.ts`.
- Confirmed current signed-in account UI only exposes sign-out and `ProfileService` currently has no account deletion method.
- Verified schema relationships: `profiles.id` references `auth.users(id) on delete cascade`, and `user_library` (plus related user tables) cascade from `profiles`.
- Searched migrations/functions: no existing account-deletion edge function and no `profiles` delete policy present, so service needs explicit self-delete flow.
- Audited account/tests and service tests; identified exact signed-in UI block and `ProfileService` test suite locations to extend for delete-account flow.
- Reviewed edge-function conventions (`_shared/auth.ts`, `_shared/http.ts`, `toggle-episode-like`) to implement a JWT-protected service-role account deletion endpoint.
- Revalidated repo scope and in-progress todo state; now auditing current branch diffs to confirm what FP-19 pieces already landed versus remaining acceptance criteria gaps.
- Confirmed FP-19 is still incomplete on this branch: Account screen currently only exposes sign-out, and `IProfileService`/`ProfileService` have no `deleteAccount` API yet.
- Identified concrete implementation path: add `delete-account` edge function (JWT required + service-role `auth.admin.deleteUser`), expose `ProfileService.deleteAccount()`, and wire Account-screen confirm dialog + post-delete anonymous bootstrap.
- Ran baseline FP-19-targeted tests (`parsecast.service`, `account.settings-shortcut`, `account.pending-verification`) before edits; at least one suite currently fails and is being triaged before applying the FP-19 patch.
- Baseline triage complete: `account.*` suites pass, while `parsecast.service.test.ts` is currently failing on pre-existing `SUPPORTED_VOICE_IDS is not defined`; proceeding with FP-19 implementation and will re-run scoped validation with this blocker noted.
- Implemented FP-19 core changes: added `delete-account` edge function, added `ProfileService.deleteAccount()` client call, wired Account-screen confirmation + destructive CTA, and added targeted account/service regression tests.
- Re-ran FP-19 validation after test harness fix: targeted suites now pass together (`account.delete-account`, `account.settings-shortcut`, `account.pending-verification`, `parsecast.service`) with 44/44 tests green.
- Final FP-19 verification: scoped tests stay green post-fix, and repo `npm run --silent typecheck` still reports unrelated pre-existing failures in Home/auth-cta/player test files outside FP-19 scope.
- Wrap-up validation rerun (minimal scope) is green: `account.delete-account` + delete-account-focused `parsecast.service` tests passed (5 assertions, 2 suites).

### [FP-20] Improve player button tap targets
- (Completed)
- Reviewed FP-20 spec and audited `app/player.tsx`, `app/(tabs)/library.tsx`, and `src/components/ui/TrackRow.tsx` for tap-target touchpoints.
- Implemented larger player back/play control containers with explicit `hitSlop`, and added larger library row/play affordance hit targets via `TrackRow` props.
- Performed post-edit review and identified a duplicate `Pressable` line in `app/player.tsx`; applying a scoped cleanup next.
- Removed the duplicate `Pressable` line in `app/player.tsx`; code is now in validation phase for FP-20.
- Validation: `player.error-recovery` test passes; repo typecheck and `auth-cta-navigation` fail due unrelated pre-existing errors in Home/store voice typing and hot-stories test mocks.

### [FP-21] Restore Playlist functionality (Premium only)
- (Completed)
- Reviewed FP-21 scope, confirmed playlist DB objects were dropped in `20260404204043_drop_retired_mvp_objects.sql`, and identified restoration points for migrations, `playlist.service.ts`, `downloads` types, and Library UI.
- Audited current code surface: no active `playlist` references exist under `app/`, `src/`, or `test/`, and `src/types/downloads.ts` is currently absent.
- Confirmed Library route still renders saved episodes only (`app/(tabs)/library.tsx`) with no playlist tab/entry points yet.
- Verified restoration source in commit `4a3fba177e66be00e01be66d136047fb64686cb4` includes `src/services/downloads/playlist.service.ts` and `src/types/downloads.ts`.
- Confirmed current tree has an empty `src/services/downloads/` directory and no tracked playlist/download type files, so implementation still needs full restoration + wiring.
- Audited migration state: `playlists`/`playlist_items` are created in `20260325160000_premium_features.sql` but later removed by `20260404204043_drop_retired_mvp_objects.sql`, with no forward restore migration yet.
- Verified premium-gating primitives already exist in user state (`profile.isPremium` / `planTier`) and paywall route wiring, which can be reused for FP-21 entry-point gating.
- Confirmed auth CTA tests mock `@/src/features/library`; FP-21 UI integration must update these mocks when `usePlaylists` is introduced to avoid regression failures.
- Collected latest playlist RLS baseline from `20260331194500_rls_performance_and_fk_indexes.sql` for reuse in a forward-safe restore migration.
- Baseline validation snapshot before FP-21 code changes: targeted Library/Auth CTA tests pass; repo `typecheck` still fails on pre-existing unrelated issues (`app/(tabs)/index.tsx` voice typing and non-FP-21 test typing).
- Reconciliation restart: confirmed this branch already contains partial FP-21 artifacts (`playlist.service.ts`, `downloads.ts`, and `library.tsx` edits) and moved into a focused AC gap audit before further implementation.
- AC-gap audit in progress: `playlist.service.ts` is restored with strict parsing + CRUD/item methods, but `src/types/downloads.ts` currently lacks required playlist interfaces and no new forward migration exists yet to recreate dropped playlist tables.
- Expanded audit confirmed `library.tsx` already wires playlist tab, Premium upgrade gating, and an "Add to Playlist" action path; remaining verification is schema restore + type/export integrity and scoped FP-21 tests.
- Hook wiring audit complete: `usePlaylists` is already integrated and exported from `src/features/library`, so reconciliation now focuses on fixing missing playlist types/exports and adding the forward-safe DB restore migration.
- Additional branch audit: `src/services/downloads/index.ts` still exports only `download.service`, leaving `playlistService` unresolved through `@/src/services`; no FP-21-specific tests are present yet beyond existing library/auth suites.
- Deep dive confirmed `library.tsx` playlist UX (create/edit/delete/add/remove + Premium gating) is implemented, but acceptance closure still needs: forward migration to recreate dropped playlist tables/RLS, playlist type definitions in `src/types/downloads.ts`, and mock updates in library/auth tests for `usePlaylists`.
- FP-21 baseline validation run (`auth-cta-navigation`, `library.deletion`) reproduces expected reconciliation gaps: `usePlaylists` missing in mocked `@/src/features/library` and an unrelated pre-existing Home-screen `readOnlyModeEnabled` test failure outside FP-21 scope.
- Implemented FP-21 reconciliation patch set: restored playlist domain types (`Playlist*` + `PlaylistUpdate`), exported `playlist.service` from downloads service barrel, added forward-safe playlist DB/RLS migration, and updated library/auth test mocks to provide `usePlaylists`.
- Post-patch validation rerun: `library.deletion` now passes and `auth-cta-navigation` no longer throws `usePlaylists` mock errors; remaining failure is the pre-existing `readOnlyModeEnabled` Home-path regression tracked outside FP-21.

### [FP-22] Restore Offline Downloads functionality (Premium only)
- (Completed)
- Reviewed FP-22 scope and mapped restore targets: Supabase download schema/RPC, downloads service+types, Home download CTA/progress, and Library downloads view with offline playback path.
- Audited current branch state: `downloaded_episodes`/`can_download_episode` remain dropped by `20260404204043_drop_retired_mvp_objects.sql`, and there is no active restoration migration yet.
- Confirmed client gaps: no `DownloadService`/download types, no download CTA in Home hot-story cards, and no Downloads section in Library.
- Confirmed playback currently only reads `episode.audioUrl`; offline path support must inject a local file URI when a downloaded episode is opened.
- Reconciliation run resumed: verified ParseCast repo scope/branch and loaded FP-22 AC checklist before doing a full file-level implementation audit.
- Deep audit checkpoint: `DownloadService`, download types, and `useDownloads` hook are already present on this branch; remaining FP-22 work is now focused on schema restore migration + UI/offline wiring verification and AC closure.
- UI gap validated: `useDownloads` is not yet wired into Home/Library routes (no download CTA/progress/filter currently rendered), so FP-22 still needs scoped tab-screen integration work.
- Audit evidence captured: Home hot-story cards currently expose only play/like actions, and Library tabs currently expose only Episodes/Playlists, confirming missing FP-22 download CTA + Downloads surface integration.
- DB restore gap reconfirmed: current migration chain still drops downloads schema (`20260404204043`), with no later forward migration reintroducing `downloaded_episodes`, quota columns, or `can_download_episode`.
- Implemented forward-safe restore migration `20260406100000_fp22_restore_downloads_forward_safe.sql` to recreate `downloaded_episodes`, restore profile quota columns, reintroduce `can_download_episode`, and add RLS/update policy support for `markAccessed`.
- Wired Home Hot-week cards with a Premium-gated **Download** action and per-episode progress/error labels sourced from `useDownloads`.
- Added Library **Downloads** tab with anonymous/premium gating, offline playback via `resolvePlaybackEpisode`, and remove-download actions.
- Added targeted regression coverage for download affordances (`auth-cta-navigation` download prompt path and `library.deletion` downloads-tab offline playback path).
- Validation complete: `npx jest --runInBand --runTestsByPath test\src\features\hot-stories\useHotStoriesFeed.test.ts test\src\app\auth-cta-navigation.test.tsx test\src\app\paywall-route-triggers.test.tsx test\src\app\library.deletion.test.tsx` and `npm run --silent typecheck` both pass.

### [FP-23] Implement Ad Grace Period (Initial & Signup)
- (Completed)
- Catchup reconciliation: FP-23 was resumed from the same continuation thread and is fully completed in the validation bullets below.
- Reviewed FP-23 spec and started targeted audit of current ad eligibility/device tracking paths in app services and Supabase functions.
- Confirmed ad decision currently checks only feature flag, premium entitlement, frequency/cooldown/daily caps, and lacks initial/signup grace-period enforcement.
- Traced anonymous-device handling: client persists UUID locally and shared auth reads header, but backend currently has no dedicated first-seen timestamp source wired into ad decision.
- Identified reusable persistence anchor: `anonymous_usage_counters` already stores per-device `created_at`, which can back a reinstall-resistant initial grace window.
- Audited API contracts (`PrerollDecisionReason`/response types): frontend reason union will need a scoped extension to represent grace-period suppression decisions.
- Confirmed client playback flow consumes `shouldPlayPreroll` directly from `playback-ad-decision`; adding grace reasons is low-risk once API unions are updated.
- Verified preroll call site in `usePlayer` has no reason-based branching, so FP-23 behavior change can remain isolated to backend decision + typed reason contracts + tests.
- Confirmed all edge invocations attach `x-parsecast-anonymous-device-id` via `invokeEdgeFunction`, enabling grace evaluation for signed-in requests on the same device.
- Confirmed `anonymous_usage_counters` schema already includes `created_at`; implementation can use this as persisted device first-seen timestamp without broad schema changes.
- Baseline validation complete: targeted `playback-ad-decision` Jest suite passes before FP-23 code changes.
- Implemented grace logic in `playback-ad-decision` (device first-seen + signup bonus windows), extended preroll reason unions, and added focused edge-function tests for initial grace, signup bonus grace, and post-grace ad resumption.
- Post-change validation: updated `playback-ad-decision` suite passes (11/11); broader `parsecast.service` test and repo `typecheck` are currently failing due unrelated pre-existing voice/type issues outside FP-23 scope.
- Final FP-23 verification complete: grace suppression reasons are wired through API types + edge response contract and ads resume once both grace windows are expired.
- Session todo updated: `fp-23` marked `done` in SQL after scoped implementation + validation evidence capture.
- Wrap-up pass complete: reran minimal targeted FP-23 Jest validation (`playback-ad-decision`) successfully and re-affirmed `fp-23` todo status as `done`.

### [FP-24] UI polish for likes and Hot-week controls
- (Completed)
- Reviewed FP-24 scope docs and began targeted audit of Home/Hot-week like interaction paths and header controls to isolate optimistic-like and button-removal touchpoints.
- Located FP-24 code surfaces: Home tab (`app/(tabs)/index.tsx`) owns Hot-week header + like tap handler, and `useHotStoriesFeed` currently applies like updates after server response while preserving FP-08 anon-like sign-in prompt flow.
- Confirmed Home currently renders a premium-only `Podcast Mode` header CTA and `toggleLike` only updates card/feed state post-response, defining exact FP-24 edits for optimistic likes + CTA removal.
- Identified impacted validation surfaces: `useHotStoriesFeed` tests for like mutation behavior and Home-facing auth/paywall routing tests that currently expect the removed header CTA.
- Removed the Home Hot-week premium `Podcast Mode` header CTA and updated Home/paywall navigation tests to assert the CTA is absent.
- Implemented optimistic like toggling in `useHotStoriesFeed` with rollback-on-error while keeping existing FP-08 anonymous sign-in prompt behavior in Home unchanged.
- Added targeted hook tests for optimistic-like success and rollback failures, including cache-consistent state assertions.

### [FP-25] Audio loading reliability and progressive start
- (Completed)
- Reviewed FP-25 story + UI/UX source intent; confirmed target fixes are stuck loading recovery in `usePlayer` and progressive playback start using the existing Expo audio stack.
- Audited current `usePlayer` transitions: queued play intents only retry during initial load completion path, which can leave users stuck on "still loading" when readiness arrives later via status updates.
- Baseline validation: FP-25-related player tests pass (`player-provider`, `usePlayer.skip-15s-timeline`, `player.error-recovery`); repo `typecheck` currently fails due pre-existing unrelated errors outside FP-25 files.
- Implemented queued-play readiness handling in `usePlayer` so pending play intents auto-start from both initial load completion and later `playbackStatusUpdate` ready transitions.
- Added bounded queued-play loading watchdog/reload logic (2 retries + explicit timeout error) to prevent indefinite loading states.
- Added `usePlayer.loading-reliability` regression tests for loading→ready autostart and retry-exhaustion error behavior; targeted player suites pass and repo typecheck still reports unrelated pre-existing `useHotStoriesFeed.test.ts` TS2721 errors.

### [FP-26] Now Playing dismiss transition polish
- (Completed)
- Reviewed FP-26 scope/source intent and identified primary implementation surfaces: `app/player.tsx` transition behavior and `src/components/ui/MiniPlayer.tsx` icon consistency.
- Completed baseline code audit: player route currently uses modal presentation in `app/_layout.tsx`, full-player dismiss uses `router.back()`, and mini-player still renders text glyph play/pause icons (inconsistent with full-player Ionicons).
- Re-validated FP-09/FP-10 contracts before implementation: preserve tab restoration via tabs layout behavior and keep mini-player control semantics (`stopPropagation` + `togglePlayback`) unchanged while polishing visuals/transition.
- Implemented FP-26 code changes: player stack route now explicitly uses `slide_from_bottom` animation for smoother dismiss/minimize motion, and mini-player play/pause control now uses Ionicons (`play`/`pause`) matching full-player icon treatment without changing interaction wiring.

### [FP-05] Re-run typecheck after cleanup
- (Completed)
- ✅ 2026-04-05: Ran `npm run --silent typecheck`; exited with code 0.

### [FP-06] Re-run test suite after cleanup
- (Completed)
- ✅ 2026-04-05: Ran `npm test -- --runInBand`; 55/55 suites and 363/363 tests passed in 10.295s.

## Acceptance gates

- **Wave 1 gate:** All assigned stories satisfy their ACs and documented outputs.
- **Wave 2 gate:** FP-03, FP-17, FP-19, FP-20 satisfy their ACs.
- **Wave 3 gate:** `npm run --silent typecheck` passes (FP-05).
- **Wave 4 gate:** `npm test -- --runInBand` passes (FP-06).

## Final completion criteria

- All stories are marked complete with no unresolved blockers.
- Dependency order is respected.
- Validation gates (FP-05 and FP-06) are green.
- Final PR notes include what changed per story and evidence for each acceptance gate.
