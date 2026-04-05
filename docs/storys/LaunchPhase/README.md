# Launch Phase

This folder contains the complete roadmap for the Launch Phase, covering backend cleanup, UI/UX polish, bug fixes, monetization, security, and a major redesign of the episode generation system.

- Stage: Launch Phase
- Status: Ready
- Total stories: 22
- Source notes: `finalphasereview.md`, `monitization follow up.md`, `security_review_report.md`, and `thingsfromtesting.md`.

| Phase | ID | Story | Status | Depends On | File |
|---|---|---|---|---|---|
| 1 | LP-01 | Remove Deprecated Hot Story Refresh Infrastructure | Ready | none | [Open](./1-lp-01-remove-deprecated-hot-story-refresh.md) |
| 1 | LP-02 | Remove Deprecated Curation Infrastructure | Ready | none | [Open](./1-lp-02-remove-deprecated-curation-infra.md) |
| 1 | LP-03 | Remove Deprecated Weekly Collection Infrastructure | Ready | none | [Open](./1-lp-03-remove-deprecated-weekly-collections.md) |
| 1 | LP-04 | Retire PostgreSQL Cron Schema and Jobs | Ready | none | [Open](./1-lp-04-retire-postgres-cron-schema.md) |
| 2 | LP-05 | UI Polish for Hot This Week Cards | Ready | none | [Open](./2-lp-05-ui-polish-hot-this-week-cards.md) |
| 2 | LP-06 | Fix Premium Like Popup Fullscreen Bleed | Ready | none | [Open](./2-lp-06-fix-premium-popup-fullscreen.md) |
| 2 | LP-07 | Fix Hot Stories JWT Validation Failure | Ready | none | [Open](./2-lp-07-fix-hot-stories-jwt-validation.md) |
| 2 | LP-08 | Enhance Anonymous Like Button Feedback | Ready | none | [Open](./2-lp-08-enhance-anon-like-button-feedback.md) |
| 2 | LP-09 | Fix Now Playing Back Navigation Navbar Bug | Ready | none | [Open](./2-lp-09-fix-player-back-nav-navbar.md) |
| 2 | LP-10 | Fix Player Bottom Overlay Play Icon Behavior | Ready | none | [Open](./2-lp-10-fix-bottom-overlay-play-icon.md) |
| 2 | LP-11 | Fix Skip 15s Timeline Dot Flicker | Ready | none | [Open](./2-lp-11-fix-skip-15s-timeline-flicker.md) |
| 2 | LP-12 | Synchronize Audio State Across All Player Surfaces | Ready | none | [Open](./2-lp-12-sync-audio-state-across-players.md) |
| 2 | LP-13 | Fix Plays Counter Increment Logic | Ready | none | [Open](./2-lp-13-play-counter-increment.md) |
| 2 | LP-14 | Fix Signup Email and Captcha Resend Errors | Ready | none | [Open](./2-lp-14-fix-signup-email-captcha-resend.md) |
| 2 | LP-15 | Remove Stale "Credit Pack" References | Ready | none | [Open](./2-lp-15-remove-stale-credit-pack-references.md) |
| 3 | LP-16 | Fix High Priority Security Vulnerabilities | Ready | none | [Open](./3-lp-16-fix-high-priority-security-vulns.md) |
| 3 | LP-17 | Refactor Edge Function Validation to Zod | Ready | none | [Open](./3-lp-17-refactor-edge-validation-to-zod.md) |
| 4 | LP-18 | Redesign Generation Schema and Queue | Ready | LP-01..LP-04 | [Open](./4-lp-18-redesign-generation-schema-and-queue.md) |
| 4 | LP-19 | Consolidate Generation into Single Edge Function | Ready | LP-18 | [Open](./4-lp-19-consolidate-generation-edge-function.md) |
| 4 | LP-20 | Enhance Generation Notifications and Library Sync | Ready | LP-19 | [Open](./4-lp-20-enhance-generation-notifications-library.md) |
| 4 | LP-21 | Investigate Reddit Generation Failure for Shorteners | Ready | LP-19 | [Open](./4-lp-21-investigate-reddit-generation-failure.md) |
| 5 | LP-22 | Web Project Foundation | Ready | all mobile stories | [Open](./5-lp-22-web-project-foundation.md) |
