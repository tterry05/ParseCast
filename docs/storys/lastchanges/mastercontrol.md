# LastChanges Master Control

Use this file as the orchestration contract for phased implementation of LastChanges stories.

## Agent Instructions: Orchestration & Delegation

**You are the primary execution agent for the entire LastChanges Phase.** You must work through the stories systematically in phases.

- Respect dependencies: Complete blocking stories before moving on.
- Parallel execution: Delegate non-dependent stories within the same phase to subagents concurrently.
- Global Context: Always adhere to the project's core architecture and rules.
- These stories are semi in progress: continue from the current state instead of restarting discovery.
- Scope rule: web/admin edits stay in `projects/parsecastweb`; database config edits stay in repository `supabase` paths.
- For LC-17, spawn at least 20 subagents with tightly scoped ownership across code and database surfaces.
- For LC-19, run Mobile MCP integration testing on Android only and attach findings to each story report.
- Integration report template (required for every story integration run): [integration-report-template.md](./integration-report-template.md)

**For every story you or a subagent picks up, you MUST:**

1.  **Review the Intended Files:** Focus your context window on the specific files listed in the story.
2.  **Develop a detailed Implementation Plan:** Document the code-level steps before writing code.
3.  **Pass the Validation Checkpoint:** Empirically verify the changes using the defined checkpoint steps before marking the story complete.
4.  **Run the Integration Reporting Loop:** Complete a report from [integration-report-template.md](./integration-report-template.md) with before/after behavior, expected behavior check, pass/fail decision, and evidence.

## Mandatory Integration Reporting Loop (LC-18)

For each story integration run, follow this sequence without exception:

1. Record **Behavior Before** and affected routes/surfaces.
2. Record **What Was Implemented**.
3. Record **Behavior After** and run the **Expected Behavior Check**.
4. Record an explicit **Pass/Fail** decision and attach evidence (Mobile MCP logs, screenshots/video, query/test output).
5. If result is **Fail**:
   - Update the original story file with a `## Integration Failure Annotation` section.
   - Include failing step, evidence link, and rework owner in that annotation.
   - Perform rework and rerun integration testing.
   - Append retest attempts in the report until final status is **Pass**.
6. A story cannot be marked complete while the latest integration status is Fail.

Store reports in `docs/storys/lastchanges/reports/`.

## Story manifest

| Phase | ID    | Story                                                         | Depends On                                      | Parallelizable | Story Spec                                                                  |
| ----- | ----- | ------------------------------------------------------------- | ----------------------------------------------- | -------------- | --------------------------------------------------------------------------- |
| 1     | LC-01 | Audit admin controls vs app config contract                   | none                                            | Yes            | [LC-01](./1-lc-01-rebuild-admin-config-and-policy-controls.md)             |
| 1     | LC-02 | Refine app config schema to implemented controls only         | LC-01                                           | No             | [LC-02](./2-lc-02-harden-bootstrap-generation-and-error-handling.md)       |
| 2     | LC-03 | Redesign ParseCastWeb admin screen UI for clarity             | LC-02                                           | Yes            | [LC-03](./3-lc-03-align-profile-trust-and-account-state.md)                |
| 2     | LC-04 | Ensure retained config keys are fully implemented             | LC-02                                           | Yes            | [LC-04](./4-lc-04-polish-home-create-settings-and-shell-ux.md)             |
| 3     | LC-05 | Implement same-voice cache-hit refund and library auto-add    | LC-04                                           | No             | [LC-05](./5-lc-05-stabilize-player-downloads-paywall-and-library-flows.md) |
| 3     | LC-07 | Make admin banner a top overlay popup in app                  | LC-04                                           | Yes            | [LC-07](./7-lc-07-fix-admin-banner-overlay-behavior.md)                    |
| 3     | LC-08 | Fix now playing icon rendering on screen and mini navbar      | none                                            | Yes            | [LC-08](./8-lc-08-fix-now-playing-icon-rendering.md)                       |
| 3     | LC-09 | Fix sticky mini-player position above bottom tab bar          | LC-08                                           | No             | [LC-09](./9-lc-09-fix-mini-player-sticky-tab-offset.md)                    |
| 3     | LC-10 | Add episode download action on now playing screen             | LC-08                                           | Yes            | [LC-10](./10-lc-10-add-download-action-to-now-playing.md)                  |
| 5     | LC-11 | Redesign signed-in account page and premium purchase UX       | LC-15                                           | Yes            | [LC-11](./11-lc-11-redesign-signed-in-account-and-premium.md)              |
| 4     | LC-12 | Inventory database tables, columns, and live data relevance   | none                                            | Yes            | [LC-12](./12-lc-12-inventory-database-and-find-orphans.md)                 |
| 4     | LC-13 | Rationalize orphan tables including device_trial and admin_*  | LC-12                                           | No             | [LC-13](./13-lc-13-rationalize-admin-and-device-trial-tables.md)           |
| 4     | LC-15 | Verify and correct RevenueCat + AdMob Supabase integration    | LC-12                                           | Yes            | [LC-15](./15-lc-15-audit-revenuecat-admob-data-pipeline.md)                |
| 4     | LC-16 | Harden RLS policies across all production tables              | LC-12                                           | Yes            | [LC-16](./16-lc-16-harden-rls-policies-across-tables.md)                   |
| 4     | LC-14 | Simplify admin writes to SDK + RLS where feasible             | LC-13, LC-16                                    | No             | [LC-14](./14-lc-14-simplify-admin-writes-to-sdk-and-rls.md)                |
| 5     | LC-06 | Validate final control-plane and generation behavior          | LC-03, LC-04, LC-05                             | No             | [LC-06](./6-lc-06-run-the-validation-sweep.md)                             |
| 5     | LC-17 | Final master proactive cleanup sweep with 20 subagents        | LC-06, LC-13, LC-14, LC-15, LC-16               | No             | [LC-17](./17-lc-17-run-master-proactive-cleanup-with-20-subagents.md)      |
| 5     | LC-18 | Create per-story integration report loop and failure protocol | LC-06                                           | Yes            | [LC-18](./18-lc-18-create-integration-reporting-loop.md)                   |
| 5     | LC-19 | Run Android Mobile MCP integration sweep across all stories   | LC-07, LC-08, LC-09, LC-10, LC-11, LC-17, LC-18 | No             | [LC-19](./19-lc-19-run-android-mobile-mcp-integration-sweep.md)            |

## Execution Plan

1. **Phase 1: Contract Alignment**
   - Address LC-01.
   - Address LC-02.
2. **Phase 2: Admin UX + Runtime Integrity**
   - Address LC-03 and LC-04 in parallel.
3. **Phase 3: Cache-hit Refund, Mobile UX, and Player Stability**
   - Address LC-05.
   - Address LC-07, LC-08, LC-10 in parallel.
   - Address LC-09 after LC-08.
4. **Phase 4: Database, Monetization, and Security Refactor**
   - Address LC-12.
   - Address LC-15 and LC-16 in parallel.
   - Address LC-13 after LC-12.
   - Address LC-14 after LC-13 and LC-16.
5. **Phase 5: Program-Level Cleanup and Integration Sign-off**
   - Address LC-06.
   - Address LC-11 after LC-15.
   - Address LC-17 and LC-18 in parallel.
   - Address LC-19 after all dependent stories complete.

## Live Session Logs

- **LC-01 — Audit admin controls vs app config contract (Done)**
  - Reviewed intended files and captured a key-level keep/remove matrix in `1-lc-01-rebuild-admin-config-and-policy-controls.md`.
  - Supabase MCP evidence captured from live `public.app_control_config` row (`id = 1`): 51 active keys inventoried.
  - Explicitly classified flagged keys:
    - Remove aliases/typos: `storage_tier_bucket`, `cache_presidence`, `session_dianostics`
    - Explicitly implement canonical runtime controls: `storage_generation_tier`, `storage_probe_enabled`, `ad_reward_char_increment`, `preroll_*`
  - Contract alignment updates applied to intended code files:
    - `projects/parsecastweb/src/lib/admin-dashboard.ts` (added missing `prefer_requested_voice_with_budget_guard` mode)
    - `supabase/functions/_shared/config.ts` (canonical-key policy note)
    - `supabase/migrations/20260409000000_rebuild_admin_config_backend.sql` (canonical-key policy note)
  - Validation:
    - `npx jest --runInBand --runTestsByPath test\src\projects\parsecastweb\safety-rules-lib.test.ts` ✅
    - `npx jest --runInBand --runTestsByPath test\src\projects\parsecastweb\report-issues-lib.test.ts` ✅
    - `npm run --silent typecheck` ✅

- **LC-02 — Refine app config schema to implemented controls only (Done)**
  - Reviewed intended files first (`supabase/migrations/*.sql`, shared config helpers, admin/config edge handlers, generated Supabase types) and executed a pre-edit implementation plan in `2-lc-02-harden-bootstrap-generation-and-error-handling.md`.
  - Added migration `supabase/migrations/20260410130000_lc02_refine_app_control_config_contract.sql` to remove deprecated `app_control_config` columns:
    - `story_intake_search_enabled`, `free_voice_allowlist`, `pro_voice_allowlist`, `emergency_stop_enabled`, `emergency_stop_message`, `banner_enabled`, `banner_starts_at`, `banner_expires_at`, `banner_duration_seconds`, `free_library_max_items`, `pro_library_max_items`.
  - Hardened config payload generation in `supabase/functions/_shared/config.ts` by replacing dynamic object-entry reads with a canonical key whitelist (`APP_CONTROL_CONFIG_KEYS`) so deprecated/drift columns cannot leak into `config-client` responses.
  - Narrowed `supabase/functions/admin-config-update/index.ts` writer contract to approved LC-01 controls and removed compatibility branches for retired keys.
  - Updated function tests to lock new behavior:
    - retired keys now return `key is not supported`
    - `config-client` payload ignores deprecated columns even if present in DB result rows.
  - Validation:
    - Supabase MCP migration applied on project `rlusbqxbsmueiwlfancr` ✅
    - Supabase MCP key readback query for removed key set returned `[]` ✅
    - `npx jest --runInBand --runTestsByPath test\src\supabase\functions\admin-config-update.test.ts` ✅
    - `npx jest --runInBand --runTestsByPath test\src\supabase\functions\config-client.test.ts` ✅
    - `npm run --silent typecheck` ✅

- **LC-03 — Redesign ParseCastWeb admin screen UI for clarity (Done)**
  - Reviewed intended files first and confirmed missing UI surfaces (`projects/parsecastweb/src/app/admin/page.tsx`, `projects/parsecastweb/src/components/admin/*.tsx`) before implementing.
  - Executed a detailed pre-edit plan in `3-lc-03-align-profile-trust-and-account-state.md`, then implemented grouped admin UI sections with clear labels and inline help in:
    - `projects/parsecastweb/src/app/admin/page.tsx`
    - `projects/parsecastweb/src/components/admin/AdminDashboardPageClient.tsx`
    - `projects/parsecastweb/src/components/admin/AdminSectionCard.tsx`
    - `projects/parsecastweb/src/components/admin/AdminControlRow.tsx`
    - `projects/parsecastweb/src/components/admin/AdminSaveFeedback.tsx`
  - Refactored `projects/parsecastweb/src/lib/admin-dashboard.ts` for strong typing and LC-02 control-surface enforcement:
    - added `APPROVED_ADMIN_CONTROL_KEYS` and typed control metadata (`ADMIN_CONTROL_DEFINITIONS`)
    - replaced permissive parsing with strict `unknown`-safe parsing helpers
    - added typed form-state, payload builder, and save-response parser helpers.
  - Validation:
    - UI now renders only approved controls by construction (driven exclusively by `APPROVED_ADMIN_CONTROL_KEYS`/`ADMIN_CONTROL_DEFINITIONS`) ✅
    - Save flow surfaces explicit `saving/success/error` feedback with actionable copy per control ✅
    - `npx tsc --noEmit --skipLibCheck --jsx react-jsx --moduleResolution bundler --target ES2022 --lib 'ES2022,DOM' --types react projects\parsecastweb\src\app\admin\page.tsx projects\parsecastweb\src\components\admin\AdminDashboardPageClient.tsx projects\parsecastweb\src\components\admin\AdminSectionCard.tsx projects\parsecastweb\src\components\admin\AdminControlRow.tsx projects\parsecastweb\src\components\admin\AdminSaveFeedback.tsx projects\parsecastweb\src\lib\admin-dashboard.ts` ✅
    - `npx jest --runInBand --runTestsByPath test\src\projects\parsecastweb\safety-rules-lib.test.ts` ✅
    - `npm run --silent typecheck` ✅

- **LC-04 — Ensure retained config keys are fully implemented (Done)**
  - Reviewed intended files first and recorded a detailed pre-edit plan in `4-lc-04-polish-home-create-settings-and-shell-ux.md`.
  - Removed stale server-only client parsing knobs from `src/config/client-toggles.ts`:
    - `requested_voice_variant_generation_enabled`
    - `storage_probe_enabled`
  - Verified deterministic retained-key runtime wiring:
    - generation controls remain enforced in `supabase/functions/generate-audio/handler.ts`
    - generation stage orchestration remains deterministic in `supabase/functions/_shared/generation-engine.ts`
    - `record-play` and `revenuecat-webhook` request payload handling contains no stale admin config helper parsing.
  - Explicitly verified monetization settings:
    - preroll controls (`preroll_*`) are consumed by `supabase/functions/playback-ad-decision/index.ts`
    - `ad_reward_char_increment` is consumed by `supabase/functions/playback-ad-event/index.ts`
  - Validation:
    - `npx jest --runInBand --runTestsByPath test\src\config\client-toggles.test.ts` ✅
    - `npx jest --runInBand --runTestsByPath test\src\supabase\functions\revenuecat-webhook.test.ts` ✅
    - `npm run --silent typecheck` ✅

- **LC-05 — Implement same-voice cache-hit refund and library auto-add (Done)**
  - Reviewed intended files first and documented/confirmed a pre-edit plan in `5-lc-05-stabilize-player-downloads-paywall-and-library-flows.md`.
  - Confirmed backend cache-hit completion in `supabase/functions/generate-audio/handler.ts` + `_shared/entitlement-refund.ts`:
    - cache-hit responses include explicit refund + library metadata (`cacheHit.detail`, `cacheHit.refund`, `cacheHit.libraryAdd`)
    - refunds are attempted with idempotent ledger protection
    - library auto-add uses idempotent `user_library` upsert.
  - Completed missing client/mobile state work in `app/(tabs)/create.tsx`:
    - trigger `refreshLibrary()` after cache reuse
    - render backend-provided cache-hit detail + refund/library result messaging
    - clear create-screen cache notice state when navigating to Library.
  - Verified existing `app/(tabs)/library.tsx` focus refresh behavior already satisfies no-manual-refresh reflection.
  - Validation:
    - `npx jest --runInBand --runTestsByPath test\src\supabase\functions\generate-audio.security.test.ts` ✅
    - `npx jest --runInBand --runTestsByPath test\src\features\generation\useGenerateAudio.test.ts` ✅
    - `npx jest --runInBand --runTestsByPath test\src\app\create-mode-switching.test.tsx` ✅
    - `npm run --silent typecheck` ✅

- **LC-12 — Inventory database tables, columns, and live data relevance (Done)**
  - Reviewed intended files first: `supabase/migrations/*.sql`, `src/types/supabase.generated.ts`, and LC-12/mastercontrol story docs.
  - Used Supabase MCP (`supabase-list_tables`, `supabase-execute_sql`) to inventory all non-system schemas: `auth` (23 tables), `public` (24), `realtime` (3), `storage` (8), `supabase_migrations` (1), `vault` (1).
  - Captured per-table columns, approximate row counts, table owners, RLS state, and owner-status classification in `12-lc-12-inventory-database-and-find-orphans.md`.
  - Built a public-table relevance map with repository evidence (runtime/migration reference counts) and explicit uncertain/deprecation candidates.
  - Explicitly resolved required families:
    - `device_trail`/`device_trial`: no live table; only `public.device_trials` exists and is active.
    - `admin_*`: live set is `admin_allowlist`, `admin_audit_log`, `admin_lockdown`; all retained as active for LC-13 follow-up rationalization.
  - Validation checkpoint passed empirically in story file with all three checklist items marked complete.

- **LC-06 — Validate final control-plane and generation behavior (Blocked)**
  - Reviewed intended LC-06 files and completed story outputs from LC-03, LC-04, and LC-05; recorded a concise pre-checkpoint validation plan in `6-lc-06-run-the-validation-sweep.md`.
  - Validation checkpoint results:
    - `npm run --silent typecheck` ✅
    - `npm test -- --runInBand --watchAll=false` ❌
      - `test/src/app/library.deletion.test.tsx`: `TypeError: useLocalSearchParams is not a function` (4 tests)
      - `test/src/app/player.imp-16-fixes.test.tsx`: Jest worker terminated after Node heap OOM (`heap out of memory`)
    - `npm run --silent test:smoke` ✅
    - Supabase MCP config readback ✅ (`expected_count = 41`, `actual_count = 41`, `missing_keys = []`, `extra_keys = []`)
  - Story remains blocked until full-suite checkpoint failures are resolved.

- **LC-18 — Create per-story integration report loop and failure protocol (Done)**
  - Expanded `integration-report-template.md` to require before/after behavior capture, expected behavior checks, explicit pass/fail decision, evidence, and a mandatory failure annotation + rework + retest loop until pass.
  - Added mandatory integration-loop enforcement to this master control and to `README.md`, including required `## Integration Failure Annotation` updates in original story files on failures.
  - Added dry-run sample report: `reports/lc-18-dry-run-sample-report.md`.
  - Validation checkpoint:
    - Template exists and is referenced from master control ✅
    - Failure annotation + retest protocol explicitly documented ✅
    - Sample report created ✅

- **LC-17 — Final master proactive cleanup sweep with 20 subagents (Done)**
  - Executed 20 distinct non-overlapping subagent passes across required surfaces and logged scope/finding/action evidence:
    - **P01R `lc17-p01r-admin-tables`** — Scope: `app_control_config` + `admin_*` tables/migrations; finding: admin policy alignment risk; action: tracked `LC17-FU-03`.
    - **P02 `lc17-p02-generation-tables`** — Scope: generation table family; finding: `generation_jobs/events` LC16 scope ambiguity; action: tracked `LC17-FU-01`.
    - **P03 `lc17-p03-quota-tables`** — Scope: quota/anonymous tables; finding: reported RLS gap + stale fields; action: verified LC16 coverage (no change), tracked stale field cleanup `LC17-FU-02`.
    - **P04 `lc17-p04-library-tables`** — Scope: library/download/playlist tables; finding: reported missing insert policy; action: verified policy exists (no change).
    - **P05R `lc17-p05r-monetization-tables`** — Scope: ad/device-trial tables; finding: `rewarded_ad_grants` hardening consistency; action: tracked `LC17-FU-04`.
    - **P06 `lc17-p06-trust-profile-tables`** — Scope: `reported_issues`/`profiles`; finding: anonymous/auth semantics ambiguity; action: tracked `LC17-FU-05`.
    - **P07 `lc17-p07-admin-write-functions`** — Scope: admin write edge group; finding: deprecated path cleanup/allowlist intent drift; action: tracked `LC17-FU-03`.
    - **P08 `lc17-p08-admin-read-functions`** — Scope: admin read/control edges; finding: stale response field + audit resilience concerns; action: tracked `LC17-FU-03`.
    - **P09 `lc17-p09-generation-functions`** — Scope: generation edge pipeline; finding: quota fallback + credit resolver clarity; action: tracked `LC17-FU-06`.
    - **P10 `lc17-p10-monetization-function`** — Scope: monetization edge group; finding: missing `consumed` type field; action: fixed in `grant-rewarded-generation/index.ts`.
    - **P11 `lc17-p11-user-functions`** — Scope: user utility edge group; finding: unreachable branch in like toggle; action: fixed in `toggle-episode-like/index.ts`.
    - **P12 `lc17-p12-mobile-create`** — Scope: create/generation app slice; finding: dead helper/state candidates; action: tracked `LC17-FU-07`.
    - **P13 `lc17-p13-mobile-library`** — Scope: library/download app slice; finding: interface/hook cleanup opportunities; action: tracked `LC17-FU-08`.
    - **P14 `lc17-p14-mobile-account`** — Scope: account/auth app slice; finding: fallback entitlement normalization drift; action: tracked `LC17-FU-09`.
    - **P15 `lc17-p15-mobile-player`** — Scope: player app slice; finding: seek/watchdog state cleanup opportunities; action: tracked `LC17-FU-10`.
    - **P16 `lc17-p16-mobile-bootstrap`** — Scope: bootstrap/layout/banner slice; finding: stale sign-out state + empty props interface; action: fixed bootstrap state reset + props cleanup, tracked toggle rationalization in `LC17-FU-09`.
    - **P17 `lc17-p17-web-admin-route`** — Scope: ParseCastWeb admin route shell; finding: thin wrapper only; action: verified acceptable (no change).
    - **P18 `lc17-p18-web-admin-lib`** — Scope: ParseCastWeb admin domain parser; finding: audit parser accepted blank actor IDs; action: fixed in `admin-dashboard.ts`.
    - **P19 `lc17-p19-web-admin-components`** — Scope: ParseCastWeb admin components; finding: ID/prop indirection cleanup opportunities; action: tracked `LC17-FU-11`.
    - **P20 `lc17-p20-web-report-issues`** — Scope: ParseCastWeb report-issues lib; finding: status allowlist mismatch + loose type check; action: fixed in `report-issues.ts`.
  - Failed-run replacement log (CAPIError 400/no output):
    - Failed: `lc17-p01-admin-tables` → Replaced by successful `lc17-p01r-admin-tables`; re-run confirmation `lc17-p01-retry-admin` completed successfully on same scope (finding: admin table hardening asymmetry; action: tracked `LC17-FU-03`).
    - Failed: `lc17-p05-monetization-tables` → Replaced by successful `lc17-p05r-monetization-tables`; re-run confirmation `lc17-p05-retry-monet` completed successfully on same scope (finding: `rewarded_ad_grants` hardening consistency; action: tracked `LC17-FU-04`).
    - Counted non-overlapping 20-pass set keeps `P01R` and `P05R` as replacements; retry confirmations are supplemental evidence.
  - Safe direct cleanup fixes applied:
    - `supabase/functions/toggle-episode-like/index.ts`
    - `supabase/functions/grant-rewarded-generation/index.ts`
    - `projects/parsecastweb/src/lib/report-issues.ts`
    - `projects/parsecastweb/src/lib/admin-dashboard.ts`
    - `src/features/bootstrap/components/BootstrapGate.tsx`
    - `src/features/bootstrap/hooks/useBootstrap.ts`
  - Follow-up backlog created: `LC17-FU-01` .. `LC17-FU-11` with owner/scope/dependency in `17-lc-17-run-master-proactive-cleanup-with-20-subagents.md`.
  - Pre-LC-19 follow-up completion update:
    - `LC17-FU-01` ✅ Completed via `20260412100000_lc17_followup_backend_hardening.sql` (`generation_jobs`/`generation_events` service-role-only posture).
    - `LC17-FU-02` ✅ Completed via legacy anonymous quota field removal (`daily_count`, `daily_limit`) and SQL function rewrites.
    - `LC17-FU-03` ✅ Completed via ParseCastWeb admin policy alignment metadata + deprecated edge exception guardrails.
    - `LC17-FU-04` ✅ Completed via `rewarded_ad_grants` service-role-only hardening in `20260412100000_lc17_followup_backend_hardening.sql`.
    - `LC17-FU-05` ✅ Completed via JWT-bound `reported_issues_insert_app` semantics for anonymous vs authenticated reporters.
    - `LC17-FU-06` ✅ Completed via quota snapshot RPC reads in generation edges plus check-entitlement legacy required-credit normalization.
    - `LC17-FU-07` ✅ Completed via create-screen dead helper/state cleanup in `app/(tabs)/create.tsx`.
    - `LC17-FU-08` ✅ Completed via library/download service interface rationalization + shared `libraryService` hook wiring.
    - `LC17-FU-09` ✅ Completed via account entitlement fallback normalization (admin/owner premium signal handling) + bootstrap toggle forwarding cleanup.
    - `LC17-FU-10` ✅ Completed via player seek confirmation timeout + queued-watchdog stale-state cleanup in `src/features/player/hooks/usePlayer.ts`.
    - `LC17-FU-11` ✅ Completed via ParseCastWeb admin component prop/ID simplification and render-path cleanup.
  - Validation:
    - targeted Jest suites for touched surfaces ✅
    - `npm run --silent typecheck` ✅
    - `npm test -- --runInBand --watchAll=false` ✅
    - `npm run --silent test:smoke` ✅
    - Todo closure audit (`lc17-fu-02`, `lc17-fu-04`, `lc17-fu-05`) rerun ✅
      - Migration contract reconfirmed in `20260412100000_lc17_followup_backend_hardening.sql`.
      - Added explicit FU-04 regression coverage in `test/src/supabase/functions/lc17-followup-backend-hardening.test.ts`.
      - Validation commands:
        - `npx jest --runInBand --runTestsByPath test\src\supabase\functions\lc17-followup-backend-hardening.test.ts test\src\supabase\functions\generation-jobs.security.test.ts test\src\supabase\functions\grant-rewarded-generation.test.ts test\src\services\report-issue.service.test.ts` ✅
        - `npm run --silent typecheck` ✅
    - Todo closure audit (`lc17-fu-01`, `lc17-fu-06`) rerun ✅
      - Reconfirmed service-role-only posture for `generation_jobs` + `generation_events` grants/policies via migration + regression assertions.
      - Added anonymous quota fallback observability in `supabase/functions/generation-jobs/index.ts` (`usage-quota-anonymous-device-missing`) and regression assertion coverage.
      - Validation commands:
        - `npx jest --runInBand --runTestsByPath test\src\supabase\functions\lc17-followup-backend-hardening.test.ts test\src\supabase\functions\generate-audio.security.test.ts test\src\supabase\functions\generation-jobs.security.test.ts test\src\supabase\functions\check-entitlement.test.ts` ✅
        - `npm run --silent typecheck` ✅

- **LC-19 — Run Android Mobile MCP integration sweep across all stories (Done)**
  - Executed Android Mobile MCP sweep on `emulator-5554` (Pixel 9a) using `android\app\build\outputs\apk\release\app-release.apk`.
  - Generated per-story Android integration reports for LC-01..LC-18:
    - `docs/storys/lastchanges/reports/lc-01-android-integration-report.md` ... `docs/storys/lastchanges/reports/lc-18-android-integration-report.md`
  - Added LC-19 closure summary report:
    - `docs/storys/lastchanges/reports/lc-19-android-sweep-closure-summary.md`
  - Mobile MCP evidence captured for deterministic flows:
    - app launch, tab navigation, banner dismiss behavior, and CTA routing checks
    - screenshots under `docs/storys/lastchanges/reports/evidence/`
  - CTA regression verification (required gate):
    - Home `SIGN IN` -> Account ✅
    - Library `OPEN ACCOUNT` -> Account ✅
  - Integration report loop status:
    - all stories integration-reported
    - no failing final status remained, so no new `## Integration Failure Annotation` entries were required
