# UATTesting Master Control

Use this file as the orchestration contract for phased implementation of UATTesting stories.

## Agent Instructions: Orchestration & Delegation

**You are the primary execution agent for the entire UATTesting Phase.** Work through the stories systematically in phases.

- Respect dependencies: complete blocking stories before moving on.
- Parallel execution: delegate non-dependent stories within the same phase to subagents concurrently.
- Keep this snapshot aligned with the story specs as findings change.
- Always adhere to the project's core architecture and rules.
- Record blockers in Live Session Logs before moving on.

**For every story you or a subagent picks up, you MUST:**

1.  **Review the Intended Files:** Focus your context window on the specific files listed in the story.
2.  **Develop a detailed Implementation Plan:** Document the code-level steps before writing code.
3.  **Pass the Validation Checkpoint:** Empirically verify the changes using the defined checkpoint steps before marking the story complete.

## Current Audit Snapshot

| Story | State | Key blocker |
| ----- | ----- | ----------- |
| UAT-01 | Blocked | `account.tsx` still reads `res.profile` from `signInWithEmail()` and still calls `verifyOtp` / `resendOtp` instead of the service methods that exist. |
| UAT-02 | Pending | No password-reset OTP flow exists yet; it depends on UAT-01. |
| UAT-03 | Partial | Filter state works, but the filter UI does not render actual inputs and anonymous likes are still callable. |
| UAT-04 | Partial | Mode switching is wired, but the targeted `create-mode-switching` test is still missing. |
| UAT-05 | Done | None |
| UAT-06 | Done | None |

## Story manifest

| Phase | ID | Story | Depends On | Parallelizable | Story Spec |
| ----- | -- | ----- | ---------- | -------------- | ---------- |
| 1 | UAT-01 | Fix Sign-In and Verification Bugs | none | Yes | [UAT-01](./1-uat-01-auth-signin-verification-fixes.md) |
| 1 | UAT-02 | Add Password Reset OTP Flow | UAT-01 | No | [UAT-02](./1-uat-02-password-reset-otp-flow.md) |
| 2 | UAT-03 | Restore Home Filters and Anonymous Like Gating | none | Yes | [UAT-03](./2-uat-03-home-filters-anonymous-likes.md) |
| 3 | UAT-04 | Restore Create Mode Switching | none | Yes | [UAT-04](./3-uat-04-create-mode-switching.md) |
| 4 | UAT-05 | Rebuild the Admin Config Backend | none | Yes | [UAT-05](./4-uat-05-admin-config-backend-rebuild.md) |
| 4 | UAT-06 | Align Admin UI and Default Voice Behavior | UAT-05 | No | [UAT-06](./4-uat-06-admin-ui-default-voice-sync.md) |

## Execution Plan

1. **Phase 1: Auth and recovery**
   - Fix UAT-01 method-name and sign-in shape mismatches first.
   - Add UAT-02 password-reset OTP flow only after UAT-01 is stable.
   - **Phase 1 Validation:** Run `npm run --silent typecheck` and the targeted account/auth Jest coverage.

2. **Phase 2: Home feed interactions**
   - Restore the filter panel UI and gate anonymous likes.
   - **Phase 2 Validation:** Run `npm run --silent typecheck` and the targeted home-feed Jest coverage.

3. **Phase 3: Create screen behavior**
   - Keep mode-switching payload wiring aligned and add the missing create-mode test.
   - **Phase 3 Validation:** Run `npm run --silent typecheck` and the targeted create-screen Jest coverage.

4. **Phase 4: Admin config rebuild**
    - UAT-05 backend rebuild is complete; `app_control_config` is the app-control source of truth.
    - UAT-06 save-feedback UI and default-voice sync are complete.
    - **Phase 4 Validation:** Completed with targeted Supabase/function tests, bootstrap tests, and repo typecheck.

## Live Session Logs

### [2026-04-06] UAT auth/feed audit

**UAT-01: BLOCKED**
- `app/(tabs)/account.tsx` still calls `res.profile` after `signInWithEmail()`, even though the service returns a `UserProfile`.
- `account.tsx` still calls `verifyOtp()` and `resendOtp()`, but `ProfileService` exposes `verifyEmailCode()` and `resendSignUpCode()`.
- Validation still needs targeted auth/account coverage.

**UAT-02: PENDING**
- No password-reset OTP flow or UI exists yet.
- Depends on UAT-01 being fixed first.

**UAT-03: PARTIAL**
- Filter toggle/state exist, but the filter controls never render.
- Anonymous likes still call through and optimistically flip before reverting.

### [2026-04-06] UAT create/admin audit

**UAT-04: PARTIAL**
- Mode switching UI and request payload wiring are in place.
- The dedicated `create-mode-switching` test file is still missing.

**UAT-05: DONE**
- `config-client`, admin policy writers, and idempotency paths now use `app_control_config` and `edge_idempotency_markers`.
- Targeted Supabase/function tests and repo typecheck pass.

**UAT-06: DONE**
- The admin safety-rules page now shows explicit save success/failure feedback.
- The mobile bootstrap and store wiring keep the configured default voice applied after startup.

### [2026-04-06] Mobile MCP device review

- `mobile_list_available_devices` now sees the booted Android emulator as `emulator-5554` (`Pixel 9a`).
- Home and account routes render on-device, and the account CTA path is reachable from the feed.
- The current app binary logs `expo-audio native module is unavailable in this app binary` from `src/features/player/hooks/usePlayer.ts`, which blocks audio/preview playback until the binary is rebuilt with the native module.

### [2026-04-07] Catchup UAT continuation (mobile MCP)

- Recovered from repeated black-screen startup loops by relaunching `com.parsecast.app` against active Metro.
- Verified Home anonymous download gating: tapping **Download** opens the premium sign-in modal (`Sign in to download`).
- Verified report-issue surface reachability from Settings, but submit currently fails with `Couldn't submit your issue right now. Please try again.`
- Player route opens and renders story artwork/timeline; **Save to Playlist** control is not visible/reachable in this anonymous path, so this check remains blocked.
- Relaunch persistence check: app relaunches cleanly, but route context resets to Home after a terminate/relaunch cycle.
- Added new evidence artifacts under `docs/storys/UATTesting/artifacts/*catchup*.png`.

### [2026-04-07] Catchup UAT continuation (mobile MCP) — iteration 02

- Initial startup was blocked by `Unable to load script`/black-screen loops; recovery required re-running `adb reverse tcp:8081 tcp:8081` and re-opening the dev-client deep link.
- Home **Download** gating re-validated as pass: anonymous user receives `Sign in to download` modal with premium/account messaging.
- Player **Save to Playlist** remains blocked for full E2E: anonymous path does not render the control (expected), and authenticated path could not be completed in this run (no working shared UAT credentials); additionally `app/player.tsx` currently wires the button to a no-op handler (`onPress={() => {}}`).
- Session persistence across relaunch failed for player context: after force-stop/relaunch from player state, app resumed at Home without restoring the active player route/context.
- Report-issue practical path re-validated: Settings -> Report an Issue opens correctly, but submit continues to fail with `Couldn't submit your issue right now. Please try again.`
- Captured iteration-02 evidence artifacts in `docs/storys/UATTesting/artifacts/`.

### [2026-04-07] Catchup UAT continuation (mobile MCP) — iteration 03

- Runtime recovered to stable interactive sessions; authenticated sign-in with the provided test credentials succeeds on Account.
- Player **Save to Playlist** no longer no-ops: in authenticated FREE tier it now opens the `Premium required` gate modal (`Playlists are a Premium feature. Upgrade to continue.`).
- Report-issue anonymous submission root cause reproduced with logs (`42501`, `reported_issues_insert_app` RLS mismatch when anonymous auth session writes `reporter_user_id = null`).
- Applied Supabase migration `allow_anonymous_session_reported_issues` (project `rlusbqxbsmueiwlfancr`) and re-ran UAT: anonymous report submit now shows `Thanks — your issue has been submitted.`.
- Relaunch persistence remains failing: force-stop/relaunch returns to signed-out Home and drops active player context.

## Production QA Master Loop (Foundation)

This section is the long-running production-readiness tracker for the current cycle.  
Execution rule: run test -> log issues -> fix -> retest in repeated iterations, with a minimum target of 10 iterations unless an iteration produces zero defects across all feature areas.

### Feature Coverage Matrix

| Area | Required checks | Current status |
| --- | --- | --- |
| Launch/bootstrap | App opens cleanly, session restores, tabs render | In progress (startup recovered after Metro reconnect; force-stop relaunch still drops session/player context) |
| Home feed | Search, filters, likes, downloads, story open to player | In progress (download premium gate verified) |
| Create/generation | URL submit, mode switching, queue/cache paths | Pending |
| Library | Episodes, pending jobs, downloads tab | Pending |
| Playlists | Create/edit/delete playlists, add/remove episodes | In progress (Save-to-Playlist action now responds; free-tier account shows premium gate, so add/remove E2E needs premium entitlement account) |
| Player | Play/pause, seek, skip, speed, error handling | In progress (player route opens; relaunch does not restore player context) |
| Account/auth | Sign in, sign up, verify code, resend code, sign out, delete account | In progress (credentialed sign-in works; force-stop relaunch still returns to signed-out state) |
| Settings | Voice select/preview, toggles, clear downloads, report issue route | In progress (report issue submit now passes for anonymous after policy fix) |
| Monetization | Paywall open, package loading, restore path, terms/privacy links | Pending |
| Legal/reporting | Privacy/terms screens, report-issue submission flow | In progress (anonymous submission now passes after RLS migration) |

### Iteration Register

| Iteration | Build under test | Defects found | Fixes applied | Retest result | Status |
| --- | --- | --- | --- | --- | --- |
| 0 (pre-loop) | Dev client + Metro (`emulator-5554`) | `expo-audio native module unavailable`; overlay/toast noise from player-hook error | None yet | Home + Account route reachable; playback-related checks blocked | Complete |
| 1 | Dev client + Metro (`emulator-5554`) | Report-issue submit fails; Save-to-Playlist control not reachable; intermittent startup black-screen | None (UAT observation pass only) | Download gate passes; app relaunches to Home; report submit still failing | In progress |
| 2 | Dev client + Metro (`emulator-5554`) | Startup redbox/black-screen until adb reverse recovery; report-issue submit still fails; player relaunch context not restored; Save-to-Playlist authenticated E2E still blocked | None (UAT observation pass only) | Download gate PASS; report modal open PASS; submit FAIL; post-relaunch state returns to Home | In progress |
| 3 | Dev client + Metro (`emulator-5554`) + Supabase migration `allow_anonymous_session_reported_issues` | Anonymous report submit hit RLS `42501`; relaunch still drops auth/player context | Added `20260410100000_allow_anonymous_session_reported_issues.sql` and applied it to project `rlusbqxbsmueiwlfancr` | Report-issue anonymous submit PASS; Save-to-Playlist button opens premium gate modal (no-op fixed); relaunch persistence still FAIL | In progress |
| 4 | Pending | Pending | Pending | Pending | Pending |
| 5 | Pending | Pending | Pending | Pending | Pending |
| 6 | Pending | Pending | Pending | Pending | Pending |
| 7 | Pending | Pending | Pending | Pending | Pending |
| 8 | Pending | Pending | Pending | Pending | Pending |
| 9 | Pending | Pending | Pending | Pending | Pending |
| 10 | Pending | Pending | Pending | Pending | Pending |

### Defect Tracker

| ID | Severity | Area | Summary | Status | Notes |
| --- | --- | --- | --- | --- | --- |
| DEF-001 | High | Player/Settings Audio | Runtime reports `expo-audio native module is unavailable in this app binary` | Open | Rebuild/install standalone debug APK and retest playback + voice preview flows |
| DEF-002 | High | Settings / Reporting | Report-issue modal submit failed with `Couldn't submit your issue right now. Please try again.` | Resolved | Root cause was `reported_issues_insert_app` RLS mismatch for anonymous auth sessions; fixed via migration `allow_anonymous_session_reported_issues` |
| DEF-003 | Medium | Player / Playlist | Save-to-Playlist add flow still blocked for full E2E on FREE entitlement | Open | Save button is now wired and opens premium gate; add-to-playlist selection requires premium entitlement account |
| DEF-004 | Medium | Session Persistence | Relaunch does not restore player/auth context | Open | Force-stop/relaunch returns to signed-out Home and drops active player context |
| DEF-005 | Medium | Dev Client Startup | Intermittent `Unable to load script` / splash black-screen loop in dev-client startup | Open | Workaround: re-run `adb reverse tcp:8081 tcp:8081` and reopen Expo deep link |

### Evidence Artifacts

| Artifact | Path | Purpose |
| --- | --- | --- |
| Account route screenshot | `C:\Users\tommy\AppData\Local\Temp\parsecast-uat-account.png` | Confirms Home CTA -> Account auth screen route is reachable on device |
| Home loaded after catchup | `docs/storys/UATTesting/artifacts/iteration-01-home-loaded-catchup.png` | Confirms app recovery to interactive Home state |
| Download gate modal | `docs/storys/UATTesting/artifacts/iteration-01-home-download-after-tap-catchup.png` | Confirms anonymous download shows premium sign-in gating modal |
| Report-issue modal open | `docs/storys/UATTesting/artifacts/iteration-01-report-issue-modal-open-catchup.png` | Confirms report modal can be opened from Settings |
| Report-issue submit failure | `docs/storys/UATTesting/artifacts/iteration-01-report-issue-submit-result-catchup.png` | Captures on-device submit failure message |
| Post-relaunch state | `docs/storys/UATTesting/artifacts/iteration-01-post-relaunch-catchup.png` | Captures app state after terminate/relaunch persistence check |
| Iteration-02 startup redbox | `docs/storys/UATTesting/artifacts/iteration-02-redbox-unable-load-script.png` | Captures startup `Unable to load script` failure before Metro/adb-reverse recovery |
| Iteration-02 Home recovered | `docs/storys/UATTesting/artifacts/iteration-02-home-loaded-recovered.png` | Confirms interactive Home recovered after startup blocker |
| Iteration-02 download gate modal | `docs/storys/UATTesting/artifacts/iteration-02-home-download-gating-dialog.png` | Re-validates anonymous Home download premium/account gating UX |
| Iteration-02 player anonymous state | `docs/storys/UATTesting/artifacts/iteration-02-player-anonymous-no-save-button.png` | Shows player renders without Save-to-Playlist button in anonymous path |
| Iteration-02 account auth gate | `docs/storys/UATTesting/artifacts/iteration-02-account-signin-form.png` | Captures authenticated retest blocker for Save-to-Playlist E2E |
| Iteration-02 report-issue modal | `docs/storys/UATTesting/artifacts/iteration-02-settings-report-issue-entry.png` | Confirms report-issue route remains reachable from Settings |
| Iteration-02 report submit failure | `docs/storys/UATTesting/artifacts/iteration-02-report-issue-submit-failure.png` | Captures repeated submit failure outcome in practical path |
| Iteration-02 post-relaunch state | `docs/storys/UATTesting/artifacts/iteration-02-post-relaunch-state.png` | Shows app returns to Home after force-stop/relaunch from player state |
| Iteration-03 player save premium gate | `docs/storys/UATTesting/artifacts/iteration-03-player-save-premium-gate.png` | Confirms Save-to-Playlist action is no longer a no-op and now opens premium-gate modal |
| Iteration-03 report submit success | `docs/storys/UATTesting/artifacts/iteration-03-report-issue-anon-submit-success.png` | Confirms anonymous report-issue submission succeeds after RLS policy fix |
| Iteration-03 post-relaunch signed-out home | `docs/storys/UATTesting/artifacts/2026-04-07-credentialed-relaunch-home-signedout.png` | Captures remaining relaunch persistence defect (auth/player context lost) |
