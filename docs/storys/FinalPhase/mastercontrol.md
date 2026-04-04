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
| FP-05 | Re-run typecheck after cleanup | FP-01..FP-22 | [FP-05](./3-fp-05-re-run-typecheck-after-cleanup.md) |
| FP-06 | Re-run test suite after cleanup | FP-05 | [FP-06](./4-fp-06-re-run-test-suite-after-cleanup.md) |

## Parallel execution plan

1. **Wave 1 (parallel, start immediately)**
   - Agents A-N: FP-01, FP-02, FP-04, FP-07..FP-16, FP-18
2. **Wave 2**
   - Agents O-V: FP-03, FP-17, FP-19, FP-20, FP-21, FP-22
3. **Wave 3**
   - Agent W: FP-05
4. **Wave 4**
   - Agent X: FP-06

## Conflict-avoidance boundaries

- **Backend Cleanup (FP-01, FP-02, FP-03):** Owns retirement of search-quota and abuse-control DB/config artifacts.
- **UI/UX Bugs (FP-07..FP-11, FP-20):** Owns client-side fixes for navigation, feedback, and interaction.
- **State & Logic (FP-12, FP-13, FP-17, FP-19):** Owns audio session management, counters, and data deletion flows.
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
- (Pending)

### [FP-02] Remove retired search config and plumbing
- (Pending)

### [FP-04] Archive non-authoritative historical planning docs
- (Pending)

### [FP-07] Fix Hot Stories JWT validation on load
- (Pending)

### [FP-08] Enhance Like button feedback for anon users
- (Pending)

### [FP-09] Fix Player back button navigation
- (Pending)

### [FP-10] Fix Player bottom overlay play icon behavior
- (Pending)

### [FP-11] Fix Skip 15s timeline flicker
- (Pending)

### [FP-12] Harden audio state management and sessions
- (Pending)

### [FP-13] Fix play counter increment logic
- (Pending)

### [FP-14] Fix signup email and captcha resend failure
- (Pending)

### [FP-15] Remove credit pack reference from premium page
- (Pending)

### [FP-16] Investigate Reddit generation failure
- (Pending)

### [FP-18] Remove custom voice/ElevenLabs code
- (Pending)

### [FP-03] Remove abuse-control backend infrastructure
- (Pending)

### [FP-17] Implement audio deletion (Single and All)
- (Pending)

### [FP-19] Implement account deletion self-service
- (Pending)

### [FP-20] Improve player button tap targets
- (Pending)

### [FP-21] Restore Playlist functionality (Premium only)
- (Pending)

### [FP-22] Restore Offline Downloads functionality (Premium only)
- (Pending)

### [FP-05] Re-run typecheck after cleanup
- (Pending)

### [FP-06] Re-run test suite after cleanup
- (Pending)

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
