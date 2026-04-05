# ParseCast MVP Gaps

The current shipped baseline is the MVP. However, several release-critical bugs and minor feature gaps have been identified for resolution before the final release.

## Remaining work

- **Cleanup & Hygiene:**
  - Remove stale search quota/abuse backend artifacts and retired config.
  - Archive non-authoritative historical planning docs.
- **Bugfixes & UX Polishing:**
  - Fix Hot Stories JWT validation on cold start.
  - Fix Player navigation (back button disappearing navbar).
  - Fix Audio session management and mini-player state sync.
  - Fix Skip 15s timeline flicker.
  - Enhance Like button feedback for anonymous users.
  - Fix signup email and resend code captcha failures.
  - Remove retired "credit pack" references.
  - Improve tap targets for player and library buttons.
- **Feature Restoration (Premium Only):**
  - Restore Playlist functionality.
  - Restore Offline Downloads and storage quota enforcement.
- **Data Management:**
  - Implement single episode deletion and "Clear All Downloads".
  - Implement self-service account deletion.
- **Validation:**
  - Re-run typecheck and full test suite after all fixes and cleanup land.

## Explicitly out of scope for MVP

- Reviving mobile admin surfaces (moved to Web Admin).
- Reviving retired search/submit plumbing.
- Custom voice/ElevenLabs integration (retired for now).
