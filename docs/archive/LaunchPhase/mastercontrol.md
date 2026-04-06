# LaunchPhase Master Control

Use this file as the orchestration contract for sequential/phased implementation of LaunchPhase stories.

## Agent Instructions: Single-Agent Phased Execution

**You are the primary execution agent for the entire Launch Phase.** You must work through the stories systematically in phases, respecting the dependencies. Complete one phase entirely before moving on to the next.

## Story manifest

| Phase | ID    | Story                                                | Depends On | Story Spec                                                     |
| ----- | ----- | ---------------------------------------------------- | ---------- | -------------------------------------------------------------- |
| 1     | LP-01 | Remove Deprecated Hot Story Refresh Infrastructure   | none       | [LP-01](./1-lp-01-remove-deprecated-hot-story-refresh.md)      |
| 1     | LP-02 | Remove Deprecated Curation Infrastructure            | none       | [LP-02](./1-lp-02-remove-deprecated-curation-infra.md)         |
| 1     | LP-03 | Remove Deprecated Weekly Collection Infrastructure   | none       | [LP-03](./1-lp-03-remove-deprecated-weekly-collections.md)     |
| 1     | LP-04 | Retire PostgreSQL Cron Schema and Jobs               | none       | [LP-04](./1-lp-04-retire-postgres-cron-schema.md)              |
| 2     | LP-05 | UI Polish for Hot This Week Cards                    | none       | [LP-05](./2-lp-05-ui-polish-hot-this-week-cards.md)            |
| 2     | LP-06 | Fix Premium Like Popup Fullscreen Bleed              | none       | [LP-06](./2-lp-06-fix-premium-popup-fullscreen.md)             |
| 2     | LP-07 | Fix Hot Stories JWT Validation Failure               | none       | [LP-07](./2-lp-07-fix-hot-stories-jwt-validation.md)           |
| 2     | LP-08 | Enhance Anonymous Like Button Feedback               | none       | [LP-08](./2-lp-08-enhance-anon-like-button-feedback.md)        |
| 2     | LP-09 | Fix Now Playing Back Navigation Navbar Bug           | none       | [LP-09](./2-lp-09-fix-player-back-nav-navbar.md)               |
| 2     | LP-10 | Fix Player Bottom Overlay Play Icon Behavior         | none       | [LP-10](./2-lp-10-fix-bottom-overlay-play-icon.md)             |
| 2     | LP-15 | Remove Stale "Credit Pack" References                | none       | [LP-15](./2-lp-15-remove-stale-credit-pack-references.md)      |
| 3     | LP-16 | Fix High Priority Security Vulnerabilities           | none       | [LP-16](./3-lp-16-fix-high-priority-security-vulns.md)         |
| 3     | LP-17 | Refactor Edge Function Validation to Zod             | none       | [LP-17](./3-lp-17-refactor-edge-validation-to-zod.md)          |
| 4     | LP-18 | Redesign Generation Schema and Queue                 | Phase 1    | [LP-18](./4-lp-18-redesign-generation-schema-and-queue.md)     |
| 4     | LP-19 | Consolidate Generation into Single Edge Function     | LP-18      | [LP-19](./4-lp-19-consolidate-generation-edge-function.md)     |
| 4     | LP-20 | Enhance Generation Notifications and Library Sync    | LP-19      | [LP-20](./4-lp-20-enhance-generation-notifications-library.md) |
| 4     | LP-21 | Investigate Reddit Generation Failure for Shorteners | LP-19      | [LP-21](./4-lp-21-investigate-reddit-generation-failure.md)    |
| 5     | LP-22 | Web Project Foundation                               | all mobile | [LP-22](./5-lp-22-web-project-foundation.md)                   |

## Sequential Execution Plan

1. **Phase 1: Backend Cleanup**
   - Execute LP-01 through LP-04.
2. **Phase 2: UI/UX & Bug Fixes**
   - Execute LP-05 through LP-15.
3. **Phase 3: Security & Maintenance**
   - Execute LP-16 and LP-17.
4. **Phase 4: Generation Redesign**
   - Execute LP-18 through LP-21.
5. **Phase 5: Post-Mobile**
   - Execute LP-22.

## Live Session Logs

### [LP-01] Remove Deprecated Hot Story Refresh Infrastructure

- Completed: Deprecated hot story refresh state/event/transition tables, related refresh functions, and scheduler linkage were removed via migration `20260407103000_lp01_remove_deprecated_hot_story_refresh_infrastructure.sql`.

### [LP-02] Remove Deprecated Curation Infrastructure

- (Pending)

### [LP-03] Remove Deprecated Weekly Collection Infrastructure

- (Pending)

### [LP-04] Retire PostgreSQL Cron Schema and Jobs

- (Done) Added `20260407113000_retire_postgres_cron_schema_and_jobs.sql`, removed pg_cron bootstrap/scheduling from historical migration, and removed `hot_stories_scheduler_tick` from generated Supabase types.

### [LP-05] UI Polish for Hot This Week Cards

- (Done) Hot This Week cards were trimmed to icon, rank, title, likes/plays, and like/download controls; repetitive reason/meta copy was removed and regression coverage was added in `test/src/app/hot-this-week-card-polish.test.tsx`.

### [LP-06] Fix Premium Like Popup Fullscreen Bleed

- (Pending)

### [LP-07] Fix Hot Stories JWT Validation Failure

- (Done) Hot Stories auto refetch now waits for Supabase session token readiness and applies a single jittered retry for first-attempt JWT validation failures; regression coverage was added in `test/src/features/hot-stories/useHotStoriesFeed.test.ts`.

### [LP-08] Enhance Anonymous Like Button Feedback

- (Done) Anonymous Hot Stories Like controls now show a clear "Sign in to like" warning-styled label and still open the account sign-in prompt flow on tap, with regression coverage in `test/src/app/anon-like-button-feedback.test.tsx`.

### [LP-09] Fix Now Playing Back Navigation Navbar Bug

- Completed: Now Playing close actions dismiss modal routes safely (with back/replace fallback), and mini-player bottom positioning now respects safe-area inset to keep tab navbar visible.

### [LP-10] Fix Player Bottom Overlay Play Icon Behavior

- Completed: `MiniPlayer` play button now toggles playback (`togglePlayback`) without navigating, while non-icon mini-player presses still open `/player`.
- Completed: Behavior is covered by `test/src/components/ui/mini-player.test.tsx` including a regression check that play-toggle press does not call router navigation.

### [LP-14] Fix Signup Email and Captcha Resend Errors

- (Pending)

### [LP-15] Remove Stale "Credit Pack" References

- Completed: Premium package filtering is now centralized in `src/features/monetization/paywall-package-filter.ts`, keeping the paywall scoped to subscription offerings only.
- Completed: `app/(modals)/paywall.tsx` now checks filtered premium packages when deciding whether to show the "No purchase options" fallback state.
- Completed: Added regression tests in `test/src/features/monetization/paywall-package-filter.test.ts` to ensure premium packages are kept and retired credit-pack products are excluded.

### [LP-16] Fix High Priority Security Vulnerabilities

- Completed: Added root `package.json` overrides for `@xmldom/xmldom` (`0.8.12`) and `lodash` (`4.18.1`), regenerated `package-lock.json`, and validated `npm audit --json` now reports zero high-severity vulnerabilities.

### [LP-17] Refactor Edge Function Validation to Zod

- (Done) `generate-audio` now validates Reddit payloads with a `Zod` schema and issue-to-problem mapping instead of the prior manual field/type guard chain.
- (Done) `generation-jobs` now validates submit/list request payloads with `Zod`, including mode/status guards and podcast dual-voice requirements.

### [LP-18] Redesign Generation Schema and Queue

- (Done) Added migration `20260405183000_lp18_generation_job_pending_states.sql` to migrate queue status semantics from `queued/running` to `pending/in_progress` with an updated status constraint/default.
- (Done) Updated the `generation-jobs` edge function and shared API/Supabase type contracts to use the new pending/in-progress queue lifecycle.
- (Done) Library now surfaces active generation queue entries in the Episodes tab so users can see pending generations while they are processing.

### [LP-19] Consolidate Generation into Single Edge Function

- (Done) `generation-jobs` now invokes the reusable `generate-audio` handler directly in-process, removing the previous cross-edge HTTP handoff while keeping queue status transitions in one orchestrator path.
- (Done) Removed duplicate `user_library` upsert from `generation-jobs`; library linking is now owned solely by `generate-audio` post-processing.
- (Done) Added regression coverage for local consolidated-handler wiring and `generate-audio` main-module runtime registration safeguards.

### [LP-20] Enhance Generation Notifications and Library Sync

- (Done) Home generation polling now treats first-load jobs as baseline only, but alerts for newly observed terminal jobs so quick completions still surface "Episode ready"/failure notifications.
- (Done) Library Episodes tab now auto-refreshes while pending jobs exist and shows an in-app sync hint, keeping completed episodes immediately available for playback.
- (Done) Added LP-20 regression tests covering terminal-job notification delivery and library queue auto-refresh behavior.

### [LP-21] Investigate Reddit Generation Failure for Shorteners

- (Done) Generation queue submission now rejects unresolved Reddit shortener links with an actionable 400 error instead of allowing downstream extraction failures.
- (Done) LP-21 exact shortener sample (`/s/lcVghEfmgc`) is covered in normalization/share-resolution regression tests and generation-jobs safeguard assertions.

### [LP-22] Web Project Foundation

- (Done) Added `projects/parsecastweb`, a strict-TypeScript Next.js web foundation with public launch routes for `/`, `/privacy`, `/terms`, `/support`, and `/app-ads.txt`.
- (Done) Privacy and Terms pages now render the canonical legal markdown files from `docs/legal`, keeping app-store policy text in one source of truth.
- (Done) Added ParseCastWeb environment/setup docs (`projects/parsecastweb/.env.example` and `projects/parsecastweb/README.md`) for deployment and launch handoff.
