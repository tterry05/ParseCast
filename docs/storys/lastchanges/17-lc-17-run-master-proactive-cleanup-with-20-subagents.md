# LC-17: Final master proactive cleanup sweep with 20 subagents

## Metadata

- Stage: LastChanges Phase
- Epic: Program-Wide Cleanup
- Priority: 3
- Story Type: Refactoring
- Status: Done
- Depends On: LC-06, LC-13, LC-14, LC-15, LC-16

## User Story

As release lead, I want a proactive broad cleanup sweep so that hidden technical debt and stale database/code surfaces are identified and fixed before release.

## Scope

Run a coordinated audit by spawning at least 20 subagents, each owning a narrow slice of codebase or database (table families, edge function groups, UI feature slices, policy clusters). Require each subagent to inspect for orphaned logic, stale config fields, dead migrations, risky policies, and cleanup opportunities. Convert findings into actionable fixes or new follow-up stories with explicit dependencies.

## Intended Files

- `docs/storys/lastchanges/mastercontrol.md`
- `supabase/**`
- `src/**`
- `app/**`
- `projects/parsecastweb/**`
  _(Limit context to these files if possible)_

## Validation Checkpoint

- [x] Execution logs prove at least 20 distinct subagent passes with non-overlapping scopes.
- [x] Every finding is resolved or tracked as a concrete story/todo with owner, scope, and dependency.
- [x] Cleanup pass includes table-by-table relevance and edge-function relevance outcomes.

## Execution Plan (Completed)

1. Spawned 20 scoped read-only subagent audits across Supabase table families, edge function groups, mobile app slices, and ParseCastWeb admin surfaces.
2. Triaged each subagent finding into:
   - resolved now (safe direct code cleanup),
   - verified-no-change (false-positive or already-covered),
   - tracked follow-up (owner/scope/dependency assigned).
3. Applied safe direct fixes.
4. Ran targeted tests + full validation suite.
5. Recorded resolved-vs-tracked matrix and relevance outcomes.

## 20 Subagent Passes (Evidence Registry)

| Pass | Subagent | Non-overlapping scope | Key finding | Action taken |
| --- | --- | --- | --- | --- |
| P01R | `lc17-p01r-admin-tables` | `app_control_config`, `admin_*` tables + LC13/14/16 migrations | Admin table policy alignment risk | Tracked `LC17-FU-03` |
| P02 | `lc17-p02-generation-tables` | `episodes`, `generation_jobs/events/*ledger`, idempotency table + generation migrations | `generation_jobs`/`generation_events` LC16 hardening scope ambiguity | Tracked `LC17-FU-01` |
| P03 | `lc17-p03-quota-tables` | `user_quotas`, `anonymous_*` quota tables + IMP10/NN01 | Claimed anonymous RLS gap | Verified against LC16; no change. Tracked stale `daily_count` cleanup as `LC17-FU-02` |
| P04 | `lc17-p04-library-tables` | `user_library`, downloads, playlists, likes tables + FP21/FP22 | Claimed missing `user_library_insert_own` policy | Verified policy exists in prior migration; no change |
| P05R | `lc17-p05r-monetization-tables` | `rewarded_ad_grants`, `ad_reward_events`, `playback_ad_events`, `device_trials` + monetization migrations | `rewarded_ad_grants` hardening consistency concern | Tracked `LC17-FU-04` |
| P06 | `lc17-p06-trust-profile-tables` | `reported_issues`, `profiles`, `anonymous_generation_events` + NN10/follow-ups | Reported issues auth/anonymous policy intent ambiguity | Tracked `LC17-FU-05` |
| P07 | `lc17-p07-admin-write-functions` | `admin-config-update`, `admin-rate-policy-update`, `admin-voice-policy-update` | Deprecated edge write path cleanup and allowlist intent drift | Tracked `LC17-FU-03` |
| P08 | `lc17-p08-admin-read-functions` | `admin-dashboard-snapshot`, `lockdown-status`, `config-client`, kill-switch/safety edges | Redundant response fields + audit-log insert resilience | Tracked `LC17-FU-03` |
| P09 | `lc17-p09-generation-functions` | `generate-audio`, `generation-jobs`, `usage-quota`, shared generation engine | Quota fallback and credit resolver clarity concerns | Tracked `LC17-FU-06` |
| P10 | `lc17-p10-monetization-function` | `revenuecat-webhook`, `check-entitlement`, ad decision/event, rewarded grant edge | Type mismatch: selected `consumed` field missing in TS interface | **Resolved now** in `grant-rewarded-generation/index.ts` |
| P11 | `lc17-p11-user-functions` | `toggle-episode-like`, `record-play`, `delete-account`, `hot-stories-current` | Dead branch in like toggle handler | **Resolved now** in `toggle-episode-like/index.ts` |
| P12 | `lc17-p12-mobile-create` | `app/(tabs)/create.tsx`, generation hook/service path | Dead helper/state candidates and config hygiene | Tracked `LC17-FU-07` |
| P13 | `lc17-p13-mobile-library` | `app/(tabs)/library.tsx`, `src/features/library/**`, download services | Unused service interface/hook cleanup opportunities | Tracked `LC17-FU-08` |
| P14 | `lc17-p14-mobile-account` | `app/(tabs)/account.tsx`, auth feature, monetization service | Account entitlement fallback normalization drift | Tracked `LC17-FU-09` |
| P15 | `lc17-p15-mobile-player` | `app/player.tsx`, `src/features/player/**`, `MiniPlayer` | Player state cleanup opportunities (watchdog/seek refs) | Tracked `LC17-FU-10` |
| P16 | `lc17-p16-mobile-bootstrap` | app root/tab layouts, bootstrap hook, `AppBanner` | Empty props type + stale sign-out reason state | **Resolved now** in bootstrap files; tracked toggle cleanup in `LC17-FU-09` |
| P17 | `lc17-p17-web-admin-route` | `projects/parsecastweb/src/app/admin/page.tsx` only | Thin wrapper route shell | Verified acceptable; no change |
| P18 | `lc17-p18-web-admin-lib` | `projects/parsecastweb/src/lib/admin-dashboard.ts` only | Audit-log parser accepted blank actor IDs | **Resolved now** in `admin-dashboard.ts` |
| P19 | `lc17-p19-web-admin-components` | ParseCastWeb admin component files only | Component ID wiring/prop cleanup opportunities | Tracked `LC17-FU-11` |
| P20 | `lc17-p20-web-report-issues` | `projects/parsecastweb/src/lib/report-issues.ts` only | Status allowlist mismatched DB (`open/done`) and loose type check | **Resolved now** in `report-issues.ts` |

## Failed Run Replacement Log

- Failed run (no output due to CAPIError 400): `lc17-p01-admin-tables`
  - Replacement counted pass: `lc17-p01r-admin-tables`
  - Additional confirmation rerun: `lc17-p01-retry-admin` (successful, same scope; finding: admin table hardening asymmetry; action: tracked `LC17-FU-03`)
- Failed run (no output due to CAPIError 400): `lc17-p05-monetization-tables`
  - Replacement counted pass: `lc17-p05r-monetization-tables`
  - Additional confirmation rerun: `lc17-p05-retry-monet` (successful, same scope; finding: `rewarded_ad_grants` hardening consistency; action: tracked `LC17-FU-04`)

Counted checkpoint set remains **20 successful non-overlapping passes** with `P01R` and `P05R` as replacements.

## Direct Safe Fixes Applied

1. `supabase/functions/toggle-episode-like/index.ts`
   - Removed unreachable `desiredLike instanceof Response` branch.
2. `supabase/functions/grant-rewarded-generation/index.ts`
   - Added `consumed: boolean` to `RewardedGrantInsertRow` to match selected columns.
3. `projects/parsecastweb/src/lib/report-issues.ts`
   - Aligned status allowlist to DB (`open`, `done`) and replaced `as any` check with typed guard.
4. `projects/parsecastweb/src/lib/admin-dashboard.ts`
   - Enforced non-empty `actor_user_id` in audit log row parser.
5. `src/features/bootstrap/components/BootstrapGate.tsx`
   - Removed empty `BootstrapGateProps` interface.
6. `src/features/bootstrap/hooks/useBootstrap.ts`
   - Explicitly reset `lastSignOutReason` to `null` on successful repair path.

## Tracked Follow-up Stories/Todos

| ID | Owner | Scope | Dependency | Status |
| --- | --- | --- | --- | --- |
| `LC17-FU-01` | Backend Security | Decide/document RLS posture for `generation_jobs` + `generation_events` | LC-16 | ✅ Done |
| `LC17-FU-02` | DB Architecture | Remove/justify legacy quota fields (`daily_count`, `daily_limit`) | LC-12 inventory baseline | ✅ Done |
| `LC17-FU-03` | Admin Platform | Align admin table policies + admin edge exception list | LC-14 | ✅ Done |
| `LC17-FU-04` | Monetization Security | Validate whether `rewarded_ad_grants` should match LC16 service-role hardening | LC-15, LC-16 | ✅ Done |
| `LC17-FU-05` | Trust/Security | Confirm intended auth semantics for `reported_issues` anonymous submissions | LC-16 | ✅ Done |
| `LC17-FU-06` | Generation Platform | Audit quota fallback + required-credit resolver behavior in generation edges | LC-06 | ✅ Done |
| `LC17-FU-07` | Mobile Generation | Remove/confirm create-screen dead helpers/state refs | LC-05 | 🔄 Open |
| `LC17-FU-08` | Mobile Library | Rationalize unused library/download service interfaces/hooks | LC-05 | 🔄 Open |
| `LC17-FU-09` | Mobile Core | Normalize account/bootstrap toggle + entitlement fallback behavior | LC-04 | 🔄 Open |
| `LC17-FU-10` | Mobile Player | Clean watchdog/seek state transitions and stale UI states | LC-08/09/10 | 🔄 Open |
| `LC17-FU-11` | ParseCastWeb UI | Reduce admin component prop/ID indirection and stale render paths | LC-03 | ✅ Done |

## Resolved vs Tracked Matrix

| Category | Count | Notes |
| --- | --- | --- |
| Resolved now (code changes) | 6 | P10, P11, P16, P18, P20 + bootstrap component cleanup |
| Verified no change needed | 3 | P03 RLS claim, P04 policy claim, P17 thin wrapper acceptable |
| Tracked follow-up | 11 | Concrete `LC17-FU-*` owners/scope/dependencies assigned |
| Total passes | 20 | Requirement met (20/20 distinct scopes) |

## Table-by-table Relevance Outcomes

| Table | Outcome |
| --- | --- |
| `app_control_config` | Active control-plane table; keep |
| `admin_allowlist` | Active; policy alignment follow-up (`LC17-FU-03`) |
| `admin_audit_log` | Active; parser tightened in web admin lib |
| `admin_lockdown` | Active; sync/policy alignment tracked (`LC17-FU-03`) |
| `episodes` | Active public-read content table |
| `generation_jobs` | Active async pipeline table; now explicitly service-role-only (`LC17-FU-01`) |
| `generation_events` | Active telemetry table; now explicitly service-role-only (`LC17-FU-01`) |
| `generation_character_usage_ledger` | Active service-write ledger; no cleanup required |
| `edge_idempotency_markers` | Active idempotency table; no cleanup required |
| `user_quotas` | Active canonical quota table |
| `anonymous_usage_counters` | Active; legacy `daily_count`/`daily_limit` removed (`LC17-FU-02`) |
| `anonymous_character_usage_ledger` | Active; LC16 coverage verified |
| `anonymous_generation_events` | Active; LC16 coverage verified |
| `user_library` | Active; policy presence verified |
| `downloaded_episodes` | Active; no immediate policy/action needed |
| `episode_likes` | Active; edge handler cleanup applied |
| `playlists` | Active |
| `playlist_items` | Active |
| `rewarded_ad_grants` | Active; now explicitly service-role-only (`LC17-FU-04`) |
| `ad_reward_events` | Active service-write telemetry table |
| `playback_ad_events` | Active service-write telemetry table |
| `device_trials` | Active service-write onboarding table |
| `profiles` | Active account table |
| `reported_issues` | Active trust table; anonymous/auth insert semantics now explicitly JWT-bound (`LC17-FU-05`) |

## Edge-function Relevance Outcomes

| Function group | Outcome |
| --- | --- |
| Admin write edges (`admin-config-update`, `admin-rate-policy-update`, `admin-voice-policy-update`) | Deprecated/exception surface tracked (`LC17-FU-03`) |
| Admin read/control edges (`admin-dashboard-snapshot`, `lockdown-status`, `config-client`, kill-switch/safety) | Active; response-field cleanup tracked |
| Generation edges (`generate-audio`, `generation-jobs`, `usage-quota`, shared engine) | Active critical path; quota snapshots now use RPC read path + legacy credit inputs normalized (`LC17-FU-06`) |
| Monetization edges (`revenuecat-webhook`, `check-entitlement`, ad decision/event, rewarded grant) | Active; rewarded grant table hardening aligned with LC16 posture (`LC17-FU-04`) |
| User edges (`toggle-episode-like`, `record-play`, `delete-account`, `hot-stories-current`) | Active; like-toggle dead branch removed; tracing follow-up tracked |

## Validation

- `npx jest --runInBand --runTestsByPath test\src\supabase\functions\toggle-episode-like.security.test.ts` ✅
- `npx jest --runInBand --runTestsByPath test\src\supabase\functions\grant-rewarded-generation.test.ts` ✅
- `npx jest --runInBand --runTestsByPath test\src\projects\parsecastweb\report-issues-lib.test.ts` ✅
- `npx jest --runInBand --runTestsByPath test\src\projects\parsecastweb\safety-rules-lib.test.ts` ✅
- `npx jest --runInBand --runTestsByPath test\src\features\bootstrap\hooks\useBootstrap.test.ts` ✅
- `npx jest --runInBand --runTestsByPath test\src\features\bootstrap\components\BootstrapGate.test.tsx` ✅
- `npm run --silent typecheck` ✅
- `npm test -- --runInBand --watchAll=false` ✅
- `npm run --silent test:smoke` ✅

## Follow-up Completion Updates (Pre-LC-19)

- ✅ `LC17-FU-01` — **Clarify generation job/event RLS scope**
  - Added `supabase/migrations/20260412100000_lc17_followup_backend_hardening.sql`.
  - `public.generation_jobs` and `public.generation_events` now revoke anon/auth grants and enforce `service_role`-only RLS policies.
  - Rationale: these tables are edge-managed internals; user access remains mediated by edge handlers.
- ✅ `LC17-FU-02` — **Cleanup legacy anonymous quota fields**
  - Removed `daily_count` and `daily_limit` from `public.anonymous_usage_counters`.
  - Replaced anonymous quota/reward SQL function bodies to operate purely on character-budget fields.
  - Rationale: character-budget counters are canonical; legacy request-count fields were stale and no longer authoritative.
- ✅ `LC17-FU-04` — **Harden rewarded ad grants**
  - `public.rewarded_ad_grants` now mirrors LC16 service-managed posture: anon/auth grants revoked, `service_role`-only policy added.
  - Rationale: all read/write paths already flow through edge functions with service-role clients.
- ✅ `LC17-FU-05` — **Confirm reported issue auth semantics**
  - Tightened `reported_issues_insert_app` policy so anonymous reports require anonymous/no-auth identity, while authenticated reports must bind to `auth.uid()`.
  - Also requires `anonymous_device_id` to be null for authenticated reporters.
  - Rationale: safest anti-spoof posture while preserving anonymous-session reporting support.
- ✅ `LC17-FU-06` — **Audit generation quota fallback behavior**
  - Updated `generate-audio` and `generation-jobs` quota snapshot reads to use RPC (`get_*_generation_char_quota`) instead of direct table reads.
  - Added legacy credit-input normalization in `check-entitlement` (`required_credits=2` coerces to `1`) to prevent over-consumption from stale callers.
  - Rationale: prefer authoritative quota functions and fail-safe backward compatibility without charging legacy podcast callers extra credits.
- ✅ `LC17-FU-07` — **Rationalize create-screen dead helpers/state**
  - Removed stale create-screen scaffolding no longer wired to runtime behavior (`GenerationFailureNotice`, auto-refresh constants/state, dead helper mappers, and orphaned refs) from `app/(tabs)/create.tsx`.
  - Simplified generation submission flow to a direct callback while preserving queued/cache-hit/voice-variant handling behavior.
- ✅ `LC17-FU-08` — **Rationalize library/download service interfaces**
  - Removed unused service interfaces (`ILibraryService`, `IDownloadService`, `IDownloadCacheService`) that were not consumed by runtime code.
  - Standardized library hooks to shared singleton usage (`libraryService`) instead of per-hook class instantiation.
  - Added dedicated hook regression coverage in `test/src/features/library/useLibrary.test.ts`.
- ✅ `LC17-FU-09` — **Normalize bootstrap and account toggles/fallbacks**
  - Account entitlement fallback now treats admin/owner premium signals as active when upstream entitlement payload is unknown.
  - Bootstrap toggle application now forwards the parsed toggle object directly (`setSafetyToggles(toggles)`) to prevent key drift between config parsing and state hydration.
- ✅ `LC17-FU-10` — **Clean player watchdog and seek state handling**
  - Added bounded seek-confirmation timeout handling in `usePlayer` so seek reconciliation cannot stall indefinitely when duration metadata is unavailable.
  - Cleans pending playback messaging when queued watchdog state invalidates stale episode intents.
- ✅ `LC17-FU-03` — **Align admin table policies + edge exception list**
  - Added explicit ParseCastWeb admin policy metadata in `projects/parsecastweb/src/lib/admin-dashboard.ts`:
    - `ADMIN_TABLE_POLICY_SURFACES`
    - `ADMIN_WRITE_EDGE_EXCEPTIONS`
    - `DEPRECATED_ADMIN_WRITE_EDGE_FUNCTIONS`
    - `listAdminPolicyAlignmentIssues()`
  - The mapping now explicitly encodes that only `admin-kill-switch-toggle` and `admin-safety-rules-update` remain as active write exceptions, and deprecated admin write edges are guarded against reintroduction.
- ✅ `LC17-FU-11` — **Simplify ParseCastWeb admin components**
  - Reduced Admin component prop/ID indirection by:
    - introducing `getAdminControlInputId()` in `admin-dashboard.ts`
    - simplifying `AdminControlRow` to accept a single `definition` object instead of separate key/label/help/id props
    - updating `AdminDashboardPageClient` to consume the simplified row contract
  - Added explicit policy-surface rendering in the admin hero block so route/component behavior matches the documented admin policy posture.

### Follow-up Validation Evidence

- `npx jest --runInBand --runTestsByPath test\src\projects\parsecastweb\safety-rules-lib.test.ts test\src\projects\parsecastweb\report-issues-lib.test.ts` ✅
- `npx jest --runInBand --runTestsByPath test\src\supabase\functions\generate-audio.security.test.ts test\src\supabase\functions\generation-jobs.security.test.ts test\src\supabase\functions\grant-rewarded-generation.test.ts test\src\supabase\functions\usage-quota.test.ts test\src\supabase\functions\check-entitlement.test.ts test\src\supabase\functions\lc17-followup-backend-hardening.test.ts` ✅
- `npx jest --runInBand --runTestsByPath test\src\app\create-mode-switching.test.tsx test\src\app\account.settings-shortcut.test.tsx test\src\features\bootstrap\hooks\useBootstrap.test.ts test\src\features\player\usePlayer.skip-15s-timeline.test.ts test\src\features\library\useLibrary.test.ts test\src\features\player\usePlayer.loading-reliability.test.ts` ✅
- `npm run --silent typecheck` ✅

### Closure Evidence Refresh (FU-01, FU-06)

- Added explicit regression assertions in `test/src/supabase/functions/lc17-followup-backend-hardening.test.ts` for:
  - service-role-only grants/policies on `generation_jobs` + `generation_events` (FU-01),
  - quota-RPC + required-credit normalization safety path coverage across generation edges and entitlement checks (FU-06).
- Added parity logging in `supabase/functions/generation-jobs/index.ts` (`usage-quota-anonymous-device-missing`) so fallback-to-zero snapshots are observable during anonymous quota-read failures.
- Re-ran focused validation:
  - `npx jest --runInBand --runTestsByPath test\src\supabase\functions\lc17-followup-backend-hardening.test.ts test\src\supabase\functions\generate-audio.security.test.ts test\src\supabase\functions\generation-jobs.security.test.ts test\src\supabase\functions\check-entitlement.test.ts` ✅
  - `npm run --silent typecheck` ✅

### Todo Closure Audit Evidence (`lc17-fu-02`, `lc17-fu-04`, `lc17-fu-05`)

- Re-audited migration contract in `supabase/migrations/20260412100000_lc17_followup_backend_hardening.sql`:
  - `lc17-fu-02`: drops `anonymous_usage_counters.daily_count` and `daily_limit`, with quota functions operating on char-budget fields only.
  - `lc17-fu-04`: revokes anon/auth access and enforces `rewarded_ad_grants_service_role_only`.
  - `lc17-fu-05`: enforces JWT-bound anonymous vs authenticated semantics in `reported_issues_insert_app`.
- Added explicit regression assertion for `lc17-fu-04` in `test/src/supabase/functions/lc17-followup-backend-hardening.test.ts`.
- Validation rerun:
  - `npx jest --runInBand --runTestsByPath test\src\supabase\functions\lc17-followup-backend-hardening.test.ts test\src\supabase\functions\generation-jobs.security.test.ts test\src\supabase\functions\grant-rewarded-generation.test.ts test\src\services\report-issue.service.test.ts` ✅
  - `npm run --silent typecheck` ✅

