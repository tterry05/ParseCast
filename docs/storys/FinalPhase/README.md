# Final Phase

This folder contains implementation-ready FinalPhase cleanup and release-critical bugfix stories with dependency-safe sequencing for parallel execution.

- Stage: Final Phase
- Status: Ready
- Total stories: 22
- Source note: Asks were derived from `thingsfromtesting.md` notes, release-gap docs, and restoration requests for Playlists/Downloads.

| Priority | ID | Story | Status | Depends On | File |
|---|---|---|---|---|---|
| 1 | FP-01 | Remove stale search quota backend artifacts | Ready | none | [Open](./1-fp-01-remove-stale-search-quota-backend-artifacts.md) |
| 1 | FP-02 | Remove retired search config and plumbing | Ready | none | [Open](./1-fp-02-remove-retired-search-config-and-plumbing.md) |
| 1 | FP-04 | Archive non-authoritative historical planning docs | Ready | none | [Open](./1-fp-04-archive-non-authoritative-historical-planning-docs.md) |
| 1 | FP-07 | Fix Hot Stories JWT validation on load | Ready | none | [Open](./1-fp-07-fix-hot-stories-jwt-validation-failure.md) |
| 1 | FP-08 | Enhance Like button feedback for anon users | Ready | none | [Open](./1-fp-08-enhance-like-button-feedback-for-anon.md) |
| 1 | FP-09 | Fix Player back button navigation | Ready | none | [Open](./1-fp-09-fix-player-back-navigation-disappearing-navbar.md) |
| 1 | FP-10 | Fix Player bottom overlay play icon behavior | Ready | none | [Open](./1-fp-10-fix-bottom-overlay-play-icon-behavior.md) |
| 1 | FP-11 | Fix Skip 15s timeline flicker | Ready | none | [Open](./1-fp-11-fix-skip-15s-timeline-flicker.md) |
| 1 | FP-12 | Harden audio state management and sessions | Ready | none | [Open](./1-fp-12-harden-audio-state-management-and-sessions.md) |
| 1 | FP-13 | Fix play counter increment logic | Ready | none | [Open](./1-fp-13-fix-play-counter-increment-logic.md) |
| 1 | FP-14 | Fix signup email and captcha resend failure | Ready | none | [Open](./1-fp-14-fix-signup-email-and-captcha-resend-failure.md) |
| 1 | FP-15 | Remove credit pack reference from premium page | Ready | none | [Open](./1-fp-15-remove-credit-pack-reference-from-premium-page.md) |
| 1 | FP-16 | Investigate Reddit generation failure | Ready | none | [Open](./1-fp-16-investigate-reddit-generation-failure.md) |
| 1 | FP-18 | Remove custom voice/ElevenLabs code | Ready | none | [Open](./1-fp-18-remove-custom-voice-elevenlabs-code.md) |
| 2 | FP-03 | Remove abuse-control backend infrastructure | Ready | FP-01 | [Open](./2-fp-03-remove-abuse-control-backend-infrastructure.md) |
| 2 | FP-17 | Implement audio deletion (Single and All) | Ready | none | [Open](./2-fp-17-implement-audio-deletion-single-and-all.md) |
| 2 | FP-19 | Implement account deletion self-service | Ready | none | [Open](./2-fp-19-implement-account-deletion-self-service.md) |
| 2 | FP-20 | Improve player button tap targets | Ready | none | [Open](./2-fp-20-improve-player-button-tap-targets.md) |
| 2 | FP-21 | Restore Playlist functionality (Premium only) | Ready | none | [Open](./2-fp-21-restore-playlist-functionality-premium.md) |
| 2 | FP-22 | Restore Offline Downloads functionality (Premium only) | Ready | none | [Open](./2-fp-22-restore-offline-downloads-functionality-premium.md) |
| 3 | FP-05 | Re-run typecheck after cleanup | Ready | FP-01 to FP-22 | [Open](./3-fp-05-re-run-typecheck-after-cleanup.md) |
| 4 | FP-06 | Re-run test suite after cleanup | Ready | FP-05 | [Open](./4-fp-06-re-run-test-suite-after-cleanup.md) |

## Suggested execution waves

1. Wave 1 (parallel): FP-01, FP-02, FP-04, FP-07..FP-16, FP-18
2. Wave 2 (parallel): FP-03, FP-17, FP-19, FP-20, FP-21, FP-22
3. Wave 3: FP-05
4. Wave 4: FP-06

