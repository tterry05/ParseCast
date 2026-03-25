# ThreadCast Part Two Specification (Enterprise v2.0)

## Document Status
- Status: Finalized Part Two Product + Platform Specification
- Scope: Post-v1 evolution focused on curation, control plane, configurable operations, and user growth
- Complements: `spec.md` (Part One baseline architecture and reliability controls)

## Executive Summary
Part Two evolves ThreadCast from a single-flow generator into a configurable, curator-assisted, admin-operable platform that minimizes deploy dependence and maximizes user delight.
This version formalizes a hard **50 generations/day cap per user**, introduces deterministic **voice-choice with cache precedence**, and adds a weekly **Hot Stories** pipeline that auto-selects exactly **5 curated picks**.
It also introduces an admin control plane in the mobile app, a strict owner-admin bootstrap process, and a remote-config system so business and product behavior can change without app redeploys.
Finally, it adds frictionless story intake (link, title, share, clipboard) and a broad set of user-centric quality-of-life features to increase retention and listening depth.

## Mandatory Product Deltas from Part One
1. Hard cap: every user is limited to **50 generation requests/day** (UTC rolling day boundary policy in this spec).
2. Voice choice policy: users may choose voice on generation requests, **except when matching content is already cached** and cache policy returns existing audio.
3. Weekly curation: build Hot Stories as a scheduled system job with final output fixed to **5 curated picks per week**.
4. Candidate harvest policy: system can scan up to **50 configured sources** and sample up to **10 posts/source** before ranking and final selection.
5. Admin controls: add protected admin tab in mobile app for configuration and operations; owner-only bootstrap script in repo.
6. No-deploy operations: major behavior knobs move to remote config and feature flags.
7. Story intake UX: support easy intake from link, title, and lightweight capture pathways.
8. Add user-first features to improve satisfaction, trust, and repeat use.

## Product Principles (Part Two)
- **Predictable limits**: users always understand remaining usage and reset timing.
- **Low friction capture**: getting a story into the app should take <10 seconds in common paths.
- **Cache efficiency first**: avoid duplicate AI compute whenever acceptable for user experience.
- **Admin velocity without redeploy**: knobs live in data, not hardcoded constants.
- **Human-trustworthy curation**: weekly picks must feel relevant, diverse, and high quality.
- **Strict type and policy boundaries**: no fuzzy contracts, no implicit permissions.

## Non-Goals
- Not a social network in Part Two (no user comments layer or public profiles required).
- Not a generalized podcast platform for arbitrary media ingestion.
- Not replacing Reddit source validation with uncontrolled web scraping.
- Not introducing custom model hosting in this phase.

## High-Level Architecture (v2)
```text
┌──────────────────────────────────────────────────────────────────────────────┐
│                            ThreadCast Mobile App                            │
│  Home | Hot Stories | Library | Player | Settings | Admin (owner/admin)     │
│  Capture: Share link, paste link, clipboard suggest, title search            │
└───────────────────────────────┬──────────────────────────────────────────────┘
                                │
                                ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                     Supabase Edge API Layer (Functions)                     │
│ generate-audio | search-story | submit-story | admin-config | curation-run  │
└───────────────┬──────────────────────┬───────────────────────┬──────────────┘
                │                      │                       │
                ▼                      ▼                       ▼
      ┌──────────────────┐   ┌────────────────────┐   ┌────────────────────┐
      │ Postgres + RLS   │   │ Storage audio_cache│   │ External Providers │
      │ users/config/jobs│   │ + artwork cache    │   │ Reddit + Gemini    │
      └──────────────────┘   └────────────────────┘   └────────────────────┘
                │
                ▼
      ┌──────────────────────────────────────────────────────────────────────┐
      │ Weekly Scheduler (Supabase cron) -> Harvest -> Rank -> Publish Top 5│
      └──────────────────────────────────────────────────────────────────────┘
```

## Data Model Additions and Changes
### 1) Profiles and Usage
- `profiles.daily_hard_cap` default `50` (int, non-null).
- `profiles.daily_used` default `0` (int, non-null).
- `profiles.daily_reset_at` (timestamptz, non-null).
- `profiles.role` enum-like text (`user`, `admin`, `owner`) with check constraint.
- `profiles.admin_enabled` boolean default false.

### 2) Generation Usage Ledger
- New table `generation_usage_ledger` for immutable accounting.
- Columns: `id`, `user_id`, `event_type`, `delta`, `reason`, `request_id`, `created_at`.
- Guarantees: append-only, no updates/deletes outside owner-maintained maintenance windows.

### 3) Story and Audio Variant Modeling
- `stories` table stores canonical story entities: `canonical_story_hash`, `reddit_post_id`, `subreddit`, `title`, `source_url`, `created_at`.
- `story_audio_variants` table stores voice/model specific output:
  - `story_id`, `voice_id`, `model_id`, `prompt_version`, `audio_url`, `duration_seconds`, `created_at`.
- Unique constraint: `(story_id, voice_id, model_id, prompt_version)`.
- This structure supports cache policies that can return any preexisting variant or force voice-specific generation based on remote config.

### 4) Curation and Weekly Picks
- `curation_sources` table: configured subreddit/source list, active flag, priority weight.
- `curation_runs` table: run metadata, timings, candidate counts, status, failure reason.
- `curation_candidates` table: harvested candidates before ranking.
- `curation_rankings` table: scored/ranked outputs with rationale fields.
- `weekly_curated_collections` table: one published collection per ISO week.
- `weekly_curated_items` table: exactly 5 published picks per collection.

### 5) Remote Configuration
- `remote_config` key-value table with typed value columns (`value_json`, `value_text`, `value_num`, `value_bool`).
- `remote_config_history` immutable audit trail on changes.
- `feature_flags` table with rollout fields (`enabled`, `target_percent`, `audience_rule`, `expires_at`).

### 6) Story Intake Requests
- `story_submissions` table tracks user requests from link/title/search:
  - `user_id`, `submission_type` (`url`,`title`,`share`,`clipboard`), `raw_input`, `normalized_url`, `status`, `resolution`, timestamps.
- Used to optimize onboarding, intake quality, and unresolved-input troubleshooting.

### 7) Admin Access Control
- `admin_allowlist` table for explicit admin principals.
- Unique policy for owner mode: exactly one `owner` row active at a time.
- Optional emergency lock table `admin_lockdown` for disabling admin actions globally.

## Hard 50/Day Rate Limit Specification
### Policy
- Every authenticated principal is hard-capped to **50 generation attempts/day**.
- The cap applies to both cache hits and misses unless `count_cache_hit_as_usage` is set false in remote config.
- Default for Part Two: cache hits **do count** to prevent abuse and unfair load patterns.
- Reset boundary: `00:00:00 UTC`.
- Exemptions: owner/admin can be exempt only via explicit config key `admin_rate_limit_exempt=true`.

### Enforcement
- Enforce in Edge Function before expensive operations.
- Use transactional update with row lock (`SELECT ... FOR UPDATE`) on profile/usage state.
- Write immutable ledger event for each accepted/denied request.
- Return 429 with structured payload containing reset timestamp and remaining quota.

### Client UX
- Show quota meter on Home and Settings.
- Show warning at 40, 45, 49 requests/day.
- On cap reached: clear CTA disable state, reset countdown, upgrade/help actions.

## Voice Selection and Cache Precedence
### Core Rule
- Users can choose voice in request UI.
- If story is already cached and `cache_precedence_mode = return_cached_any_voice` (default), return existing cached audio regardless of requested voice.
- If `cache_precedence_mode = match_requested_voice`, return requested voice variant if exists; otherwise generate new variant.
- If `cache_precedence_mode = prefer_requested_voice_with_budget_guard`, allow new variant only when budget guard permits.

### Default Launch Configuration
- Default mode: `return_cached_any_voice`.
- Rationale: maximize cache utilization, control cost, preserve low latency.
- UX copy: “Using existing audio for this story to keep things fast.”

### Advanced Configuration Keys
- `cache_precedence_mode`
- `voice_generation_allowed_on_cache_hit` (bool)
- `voice_generation_pro_only` (bool)
- `max_voice_variants_per_story` (int)
- `default_voice_id` (text)
- `premium_voice_allowlist` (json array)

## Weekly Hot Stories (5 Picks) Specification
### Objective
Publish exactly **5 curated stories per week** selected automatically by a scheduled pipeline.

### Weekly Pipeline
1. Scheduler triggers weekly run (e.g., Mondays 09:00 UTC).
2. Harvest candidates:
   - Load up to 50 active sources from `curation_sources`.
   - Pull up to 10 top candidates/source for configured time window.
3. Normalize and de-duplicate candidates by canonical hash and source post ID.
4. Filter by policy (content safety, NSFW settings, min score, min text length).
5. Rank using hybrid scoring:
   - Community engagement score (upvotes/comments ratio)
   - Freshness score
   - Narrative potential score (AI)
   - Diversity penalty to avoid repetitive subreddits/themes
6. Produce short list (e.g., top 25).
7. Final AI curator pass selects **exactly 5** picks with reason strings.
8. Publish weekly collection and pre-generate audio for top picks.
9. Record run diagnostics and quality metrics.

### Admin Overrides
- Admin may pin/unpin items in weekly list.
- Admin may force regenerate one pick with alternate voice.
- Admin may rerun curation pipeline manually with `dry_run` mode.

## Supabase Cron / Scheduled Job Design
- Use scheduled invocation against `curation-run` edge function.
- Run lock: ensure single active run via advisory lock/row lock.
- Timeout and retry policy: bounded retries with backoff, no duplicate publish.
- Persist run state transitions: `queued -> harvesting -> ranking -> publishing -> complete|failed`.
- Alert when run fails, returns fewer than 5 picks, or ranking confidence too low.

## Admin Tab (Mobile) Specification
### Access
- Admin tab only appears for users with `role in ('admin','owner')`.
- Owner-only actions have second confirmation and audit logging.
- Optional passcode re-check for sensitive actions.

### Admin Modules
1. Remote Config
2. Feature Flags
3. Curation Sources
4. Weekly Picks Monitor
5. Quota Policy Controls
6. Voice Policy Controls
7. Content Safety Rules
8. User Support Tools (read-only profile diagnostics, no secret exposure)
9. System Health Snapshot
10. Incident Kill Switches

### Owner Bootstrap Script
- Add repository script: `scripts/grant-admin.ts`.
- Usage: `npx tsx scripts/grant-admin.ts --user-id <uuid> --role owner`.
- Guardrails:
  - Refuse to grant second owner unless `--force-transfer-owner` is provided.
  - Write audit event with actor + timestamp.
  - Refuse to run outside approved environment unless `ALLOW_OWNER_BOOTSTRAP=true`.

## Remote Config-First Operations (No Deploy for Common Changes)
### Config Domains
- Generation policy: caps, retry counts, timeout budgets.
- Cache policy: precedence mode, variant limits.
- Voice catalog and defaults.
- Curation policy: source list, candidate/sample sizes, pick count (locked to 5 unless owner override).
- UX copy strings for temporary messaging and experiments.
- Monetization thresholds (ad cadence / upgrade prompts).
- Safety thresholds and block rules.

### Config Delivery
- Client fetches signed config bundle on app launch and periodic refresh.
- Edge functions fetch config from in-memory cache with TTL and fallback to DB.
- Every config has `version`, `effective_at`, `rollback_to`, and `changed_by`.
- Support staged rollout by audience expression.

### Safety
- Critical keys are schema-validated before activation.
- Config changes trigger automatic synthetic checks.
- Invalid config auto-reverts to last known good version.

## Frictionless Story Intake
### Intake Methods
1. Direct URL paste (fast path).
2. Share-to-App deep link from Reddit app/browser.
3. Clipboard detection with one-tap import suggestion.
4. Title search mode (user pastes title text, backend resolves likely Reddit matches).
5. Subreddit + keywords quick search.
6. “Surprise me” button from trending/curated pools.

### Intake UX Requirements
- Home CTA supports smart parsing for URL/title in one input field.
- If input is not URL, classify as title/query and route to search API.
- Keep prefilled examples and “paste from clipboard” shortcut visible.
- Show parser outcome before generation (e.g., “resolved to r/xxx post”).
- One tap from result list to generation.
- Avoid dead-end errors; always provide recovery path.

## Additional User-First Features (Part Two Expansion)
- Feature U01: Continue listening row on Home with one-tap resume.
- Feature U02: Sleep timer (10/20/30/45/60 minutes).
- Feature U03: Smart queue: play next from same subreddit, curated, or similar tone.
- Feature U04: Autoplay toggle with queue strategy settings.
- Feature U05: Offline downloads for saved stories (policy-controlled by plan).
- Feature U06: Playback presets (speed + skip interval + voice preference profile).
- Feature U07: Chapter markers: intro/body/comments/outro segments when available.
- Feature U08: Story length estimate before generation.
- Feature U09: Audio quality selector (balanced/high) where supported.
- Feature U10: Skip intro / skip outro quick controls.
- Feature U11: Dislike topic feedback to tune recommendations.
- Feature U12: Follow subreddits and receive digest recommendations.
- Feature U13: Weekly recap card with listening stats and top picks.
- Feature U14: Search within library by title/subreddit/date/tag.
- Feature U15: Folder-like collections in library (e.g., Drama, Advice, Funny).
- Feature U16: Bulk save/remove in library.
- Feature U17: Share generated episode link/audio card to friends.
- Feature U18: Duplicate detection warning before generation.
- Feature U19: Pronunciation tuning setting for known words/names.
- Feature U20: Safe mode: hide potentially sensitive themes.
- Feature U21: NSFW preference controls with explicit confirmation.
- Feature U22: Language/localization selection for app UI and narration style hints.
- Feature U23: Quick report button for bad/misleading narration output.
- Feature U24: Retry generation with alternate narrative style.
- Feature U25: ‘Make shorter’ and ‘make longer’ generation intents.
- Feature U26: Comment-weight tuning slider (how much comments influence story).
- Feature U27: Top comments count preference (0/1/3/5).
- Feature U28: History of recent inputs and fast re-run.
- Feature U29: Pinned voices in picker with favorite star.
- Feature U30: Daily streak and listening achievements (optional gamification).
- Feature U31: Car mode UI (large controls, minimal distraction).
- Feature U32: Watch/phone handoff support for playback controls (future-ready).
- Feature U33: Accessibility first controls: large text mode and reduced motion support.
- Feature U34: Onboarding mode that teaches best inputs with one-tap examples.
- Feature U35: Voice preview samples before choosing.
- Feature U36: ‘Explain why this was picked’ for curated stories.
- Feature U37: ‘More like this’ recommendation action on each episode.
- Feature U38: Suppress source repeats to avoid same subreddit fatigue.
- Feature U39: Personal taste profile editable in settings.
- Feature U40: Generation ETA indicator with stage-level progress.
- Feature U41: Fallback text summary if audio generation fails.
- Feature U42: In-player transcript view for accessibility and skimming.
- Feature U43: Tap-to-seek visual waveform scrubber.
- Feature U44: Per-story notes/bookmarks at timestamps.
- Feature U45: Quote highlights from comments section.
- Feature U46: Mature content warning gate with opt-in memory.
- Feature U47: Data export request flow for user history.
- Feature U48: Delete-my-data self-service flow.
- Feature U49: Transparent usage meter with exact reset time.
- Feature U50: Trust center page linking moderation and privacy policies.

## API Surface Additions (Part Two)
### User APIs
- `POST /functions/v1/generate-audio` (updated with cap + voice/cache policy metadata)
- `POST /functions/v1/search-story` (resolve title/query to candidate posts)
- `POST /functions/v1/submit-story` (record intake request and optional immediate resolve)
- `GET /functions/v1/hot-stories/current` (current weekly 5)
- `GET /functions/v1/config/client` (client-safe remote config bundle)
- `GET /functions/v1/usage/quota` (remaining, cap, reset timestamp)

### Admin APIs
- `POST /functions/v1/admin/config/update`
- `POST /functions/v1/admin/feature-flag/update`
- `POST /functions/v1/admin/curation/run-now`
- `POST /functions/v1/admin/curation/publish`
- `POST /functions/v1/admin/voice-policy/update`
- `POST /functions/v1/admin/rate-policy/update`
- `POST /functions/v1/admin/safety-rules/update`
- `POST /functions/v1/admin/kill-switch/toggle`

## Error Contract Enhancements
- Continue using RFC-style problem JSON.
- Add stable problem `type` identifiers:
  - `https://threadcast.app/problems/quota-hard-cap-reached`
  - `https://threadcast.app/problems/cache-policy-denied-regenerate`
  - `https://threadcast.app/problems/voice-not-allowed`
  - `https://threadcast.app/problems/story-resolution-failed`
  - `https://threadcast.app/problems/curation-run-in-progress`
  - `https://threadcast.app/problems/admin-forbidden`
  - `https://threadcast.app/problems/owner-action-required`
  - `https://threadcast.app/problems/config-validation-failed`
  - `https://threadcast.app/problems/kill-switch-enabled`
  - `https://threadcast.app/problems/upstream-reddit-unavailable`
  - `https://threadcast.app/problems/upstream-gemini-timeout`

## Security, Privacy, and Abuse Control Additions
- Add anti-automation throttles to intake endpoints.
- Enforce owner/admin action audit trail with immutable records.
- Add suspicious usage detection for cap-edge burst behavior.
- Add source URL allowlist validation for generation endpoints.
- Add remote-config write restrictions and approval workflow for critical keys.
- Add data minimization policy for stored source content.
- Add retention windows for usage and submission logs.
- Add explicit content safety filter for curation candidates.

## Observability and Operations Additions
### New SLOs
- SLO-HOT-001: weekly curation success >= 99% on scheduled runs.
- SLO-HOT-002: weekly curation publish has exactly 5 items.
- SLO-ADM-001: admin config update propagation < 60 seconds p95.
- SLO-INT-001: title search resolution success >= 85% for valid user queries.
- SLO-RATE-001: quota accounting mismatch rate < 0.01%.

### New Alerts
- Alert when curation candidate pool < configured minimum.
- Alert when owner/admin action errors exceed threshold.
- Alert on repeated config rollback events.
- Alert when `quota_remaining` unexpectedly negative for any user.
- Alert when cache miss ratio spikes beyond baseline window.

## Implementation Phases (Part Two)
- Phase A: Data model migrations for usage ledger, curation, config, admin roles.
- Phase B: Edge API updates for 50/day cap and voice/cache precedence logic.
- Phase C: Hot Stories scheduler, harvest pipeline, ranking, and publish path.
- Phase D: Admin APIs and mobile admin tab with owner-only controls.
- Phase E: Remote config fetch and runtime policy wiring on client + edge.
- Phase F: Story intake expansion (title search, share deep links, clipboard flow).
- Phase G: User-first QoL feature set rollout and experimentation flags.
- Phase H: SRE hardening, load tests, and controlled production rollout.

## Acceptance Criteria for Requested Changes
### AC-01 Hard Cap 50/Day
- Given a user has performed 50 accepted generations in UTC day, request 51 returns 429.
- Response includes reset timestamp and remaining quota = 0.
- Ledger records deny event with reason `hard_cap_reached`.

### AC-02 Voice Choice with Cache Precedence
- Given cache hit exists and mode `return_cached_any_voice`, response returns cached audio and notes `voice_override=cache`.
- Given cache miss, requested voice is used if allowed by policy.
- Given requested voice is not allowed, return `voice-not-allowed` problem type.

### AC-03 Weekly Hot Stories = 5
- Weekly published collection exists for current week.
- Collection has exactly 5 active items.
- All 5 items have playable audio assets or fallback generation status.

### AC-04 Admin Control Plane
- Non-admin users cannot discover or invoke admin endpoints.
- Owner script can grant owner/admin and writes immutable audit entry.
- Critical config keys require owner role and confirmation.

### AC-05 No-Deploy Config
- Changing selected config keys affects runtime behavior within propagation SLO.
- Invalid config auto-reverts without service outage.
- Config history captures before/after values and actor.

### AC-06 Easy Story Intake
- User can generate from pasted Reddit URL.
- User can search by title text and select from candidate matches.
- User can use clipboard suggestion and one-tap import.

## Detailed Execution Catalog (Part Two) 
The catalog below is intentionally exhaustive and implementation-grade.

### Workstream 01: Rate Limit & Usage Accounting
- Objective: hard cap correctness, ledger integrity, and abuse resistance.
- Step 01.01: Implement deterministic policy evaluation with explicit precedence rules.
  - Design Detail: Make idempotency keys mandatory for retriable write paths.
  - Deliverable: Dashboard panels and alerts tied to SLO and policy thresholds.
  - Verification Gate: Config rollback path executes successfully in staging rehearsal.
  - Failure Policy: Suspend admin writes when audit integrity checks fail.
- Step 01.02: Create immutable audit events for all critical state transitions.
  - Design Detail: Use least-privilege DB roles and deny-by-default endpoint behavior.
  - Deliverable: Audit samples proving admin and config change traceability.
  - Verification Gate: Admin action audit trail is complete and queryable.
  - Failure Policy: Block promotion and open a release blocker until remediation is verified.
- Step 01.03: Add transactional safeguards for concurrent access and retry conditions.
  - Design Detail: Design for graceful degradation instead of binary failure where possible.
  - Deliverable: Performance report including p95/p99 latency and cost implications.
  - Verification Gate: All designated tests pass with no open severity-1 defects.
  - Failure Policy: Rollback to last known good behavior via config or function version switch.
- Step 01.04: Integrate telemetry spans and structured metrics for each critical path.
  - Design Detail: Ensure all policy branches are traceable in logs with stable reason codes.
  - Deliverable: Checked-in implementation and migration artifacts with review notes.
  - Verification Gate: SLO-aligned latency and error metrics stay within pre-set launch envelope.
  - Failure Policy: Disable affected feature behind kill switch and notify operators.
- Step 01.05: Run adversarial tests against common failure and abuse scenarios.
  - Design Detail: Make idempotency keys mandatory for retriable write paths.
  - Deliverable: Operational runbook updates with owner, trigger, and mitigation steps.
  - Verification Gate: Policy checks prove unauthorized actions are denied in all tested paths.
  - Failure Policy: Re-run migration/validation in staging and require signoff before retry.
- Step 01.06: Build admin-safe controls with role checks and confirmation patterns.
  - Design Detail: Use least-privilege DB roles and deny-by-default endpoint behavior.
  - Deliverable: Automated tests covering happy path and critical failure branches.
  - Verification Gate: Replay and retry tests show no duplicate side effects.
  - Failure Policy: Escalate to incident response if user-facing error budget is threatened.
- Step 01.07: Implement rollback-safe migration and deployment strategy.
  - Design Detail: Design for graceful degradation instead of binary failure where possible.
  - Deliverable: Dashboard panels and alerts tied to SLO and policy thresholds.
  - Verification Gate: Config rollback path executes successfully in staging rehearsal.
  - Failure Policy: Suspend admin writes when audit integrity checks fail.
- Step 01.08: Add user-facing UX states for loading, empty, partial, and error outcomes.
  - Design Detail: Ensure all policy branches are traceable in logs with stable reason codes.
  - Deliverable: Audit samples proving admin and config change traceability.
  - Verification Gate: Admin action audit trail is complete and queryable.
  - Failure Policy: Block promotion and open a release blocker until remediation is verified.
- Step 01.09: Benchmark performance and cost envelopes under realistic workload.
  - Design Detail: Make idempotency keys mandatory for retriable write paths.
  - Deliverable: Performance report including p95/p99 latency and cost implications.
  - Verification Gate: All designated tests pass with no open severity-1 defects.
  - Failure Policy: Rollback to last known good behavior via config or function version switch.
- Step 01.10: Establish release gates with objective pass/fail evidence.
  - Design Detail: Use least-privilege DB roles and deny-by-default endpoint behavior.
  - Deliverable: Checked-in implementation and migration artifacts with review notes.
  - Verification Gate: SLO-aligned latency and error metrics stay within pre-set launch envelope.
  - Failure Policy: Disable affected feature behind kill switch and notify operators.
- Step 01.11: Freeze scope and bind decision ownership for the workstream objective.
  - Design Detail: Design for graceful degradation instead of binary failure where possible.
  - Deliverable: Operational runbook updates with owner, trigger, and mitigation steps.
  - Verification Gate: Policy checks prove unauthorized actions are denied in all tested paths.
  - Failure Policy: Re-run migration/validation in staging and require signoff before retry.
- Step 01.12: Define canonical contracts and reject ambiguity at all boundaries.
  - Design Detail: Ensure all policy branches are traceable in logs with stable reason codes.
  - Deliverable: Automated tests covering happy path and critical failure branches.
  - Verification Gate: Replay and retry tests show no duplicate side effects.
  - Failure Policy: Escalate to incident response if user-facing error budget is threatened.
- Step 01.13: Implement deterministic policy evaluation with explicit precedence rules.
  - Design Detail: Make idempotency keys mandatory for retriable write paths.
  - Deliverable: Dashboard panels and alerts tied to SLO and policy thresholds.
  - Verification Gate: Config rollback path executes successfully in staging rehearsal.
  - Failure Policy: Suspend admin writes when audit integrity checks fail.
- Step 01.14: Create immutable audit events for all critical state transitions.
  - Design Detail: Use least-privilege DB roles and deny-by-default endpoint behavior.
  - Deliverable: Audit samples proving admin and config change traceability.
  - Verification Gate: Admin action audit trail is complete and queryable.
  - Failure Policy: Block promotion and open a release blocker until remediation is verified.

### Workstream 02: Voice + Cache Policy Engine
- Objective: voice UX, cache precedence, and cost-aware generation behavior.
- Step 02.01: Create immutable audit events for all critical state transitions.
  - Design Detail: Apply remote-config schema validation before activation.
  - Deliverable: Performance report including p95/p99 latency and cost implications.
  - Verification Gate: SLO-aligned latency and error metrics stay within pre-set launch envelope.
  - Failure Policy: Re-run migration/validation in staging and require signoff before retry.
- Step 02.02: Add transactional safeguards for concurrent access and retry conditions.
  - Design Detail: Treat upstream dependencies as unreliable and budget retries strictly.
  - Deliverable: Checked-in implementation and migration artifacts with review notes.
  - Verification Gate: Policy checks prove unauthorized actions are denied in all tested paths.
  - Failure Policy: Escalate to incident response if user-facing error budget is threatened.
- Step 02.03: Integrate telemetry spans and structured metrics for each critical path.
  - Design Detail: Use row-level locking where arithmetic counters can race under concurrent requests.
  - Deliverable: Operational runbook updates with owner, trigger, and mitigation steps.
  - Verification Gate: Replay and retry tests show no duplicate side effects.
  - Failure Policy: Suspend admin writes when audit integrity checks fail.
- Step 02.04: Run adversarial tests against common failure and abuse scenarios.
  - Design Detail: Prefer append-only records for accounting and moderation decisions.
  - Deliverable: Automated tests covering happy path and critical failure branches.
  - Verification Gate: Config rollback path executes successfully in staging rehearsal.
  - Failure Policy: Block promotion and open a release blocker until remediation is verified.
- Step 02.05: Build admin-safe controls with role checks and confirmation patterns.
  - Design Detail: Apply remote-config schema validation before activation.
  - Deliverable: Dashboard panels and alerts tied to SLO and policy thresholds.
  - Verification Gate: Admin action audit trail is complete and queryable.
  - Failure Policy: Rollback to last known good behavior via config or function version switch.
- Step 02.06: Implement rollback-safe migration and deployment strategy.
  - Design Detail: Treat upstream dependencies as unreliable and budget retries strictly.
  - Deliverable: Audit samples proving admin and config change traceability.
  - Verification Gate: All designated tests pass with no open severity-1 defects.
  - Failure Policy: Disable affected feature behind kill switch and notify operators.
- Step 02.07: Add user-facing UX states for loading, empty, partial, and error outcomes.
  - Design Detail: Use row-level locking where arithmetic counters can race under concurrent requests.
  - Deliverable: Performance report including p95/p99 latency and cost implications.
  - Verification Gate: SLO-aligned latency and error metrics stay within pre-set launch envelope.
  - Failure Policy: Re-run migration/validation in staging and require signoff before retry.
- Step 02.08: Benchmark performance and cost envelopes under realistic workload.
  - Design Detail: Prefer append-only records for accounting and moderation decisions.
  - Deliverable: Checked-in implementation and migration artifacts with review notes.
  - Verification Gate: Policy checks prove unauthorized actions are denied in all tested paths.
  - Failure Policy: Escalate to incident response if user-facing error budget is threatened.
- Step 02.09: Establish release gates with objective pass/fail evidence.
  - Design Detail: Apply remote-config schema validation before activation.
  - Deliverable: Operational runbook updates with owner, trigger, and mitigation steps.
  - Verification Gate: Replay and retry tests show no duplicate side effects.
  - Failure Policy: Suspend admin writes when audit integrity checks fail.
- Step 02.10: Freeze scope and bind decision ownership for the workstream objective.
  - Design Detail: Treat upstream dependencies as unreliable and budget retries strictly.
  - Deliverable: Automated tests covering happy path and critical failure branches.
  - Verification Gate: Config rollback path executes successfully in staging rehearsal.
  - Failure Policy: Block promotion and open a release blocker until remediation is verified.
- Step 02.11: Define canonical contracts and reject ambiguity at all boundaries.
  - Design Detail: Use row-level locking where arithmetic counters can race under concurrent requests.
  - Deliverable: Dashboard panels and alerts tied to SLO and policy thresholds.
  - Verification Gate: Admin action audit trail is complete and queryable.
  - Failure Policy: Rollback to last known good behavior via config or function version switch.
- Step 02.12: Implement deterministic policy evaluation with explicit precedence rules.
  - Design Detail: Prefer append-only records for accounting and moderation decisions.
  - Deliverable: Audit samples proving admin and config change traceability.
  - Verification Gate: All designated tests pass with no open severity-1 defects.
  - Failure Policy: Disable affected feature behind kill switch and notify operators.
- Step 02.13: Create immutable audit events for all critical state transitions.
  - Design Detail: Apply remote-config schema validation before activation.
  - Deliverable: Performance report including p95/p99 latency and cost implications.
  - Verification Gate: SLO-aligned latency and error metrics stay within pre-set launch envelope.
  - Failure Policy: Re-run migration/validation in staging and require signoff before retry.
- Step 02.14: Add transactional safeguards for concurrent access and retry conditions.
  - Design Detail: Treat upstream dependencies as unreliable and budget retries strictly.
  - Deliverable: Checked-in implementation and migration artifacts with review notes.
  - Verification Gate: Policy checks prove unauthorized actions are denied in all tested paths.
  - Failure Policy: Escalate to incident response if user-facing error budget is threatened.

### Workstream 03: Hot Stories Harvest
- Objective: source ingestion and candidate pool quality.
- Step 03.01: Add transactional safeguards for concurrent access and retry conditions.
  - Design Detail: Use least-privilege DB roles and deny-by-default endpoint behavior.
  - Deliverable: Operational runbook updates with owner, trigger, and mitigation steps.
  - Verification Gate: Config rollback path executes successfully in staging rehearsal.
  - Failure Policy: Rollback to last known good behavior via config or function version switch.
- Step 03.02: Integrate telemetry spans and structured metrics for each critical path.
  - Design Detail: Design for graceful degradation instead of binary failure where possible.
  - Deliverable: Automated tests covering happy path and critical failure branches.
  - Verification Gate: Admin action audit trail is complete and queryable.
  - Failure Policy: Disable affected feature behind kill switch and notify operators.
- Step 03.03: Run adversarial tests against common failure and abuse scenarios.
  - Design Detail: Ensure all policy branches are traceable in logs with stable reason codes.
  - Deliverable: Dashboard panels and alerts tied to SLO and policy thresholds.
  - Verification Gate: All designated tests pass with no open severity-1 defects.
  - Failure Policy: Re-run migration/validation in staging and require signoff before retry.
- Step 03.04: Build admin-safe controls with role checks and confirmation patterns.
  - Design Detail: Make idempotency keys mandatory for retriable write paths.
  - Deliverable: Audit samples proving admin and config change traceability.
  - Verification Gate: SLO-aligned latency and error metrics stay within pre-set launch envelope.
  - Failure Policy: Escalate to incident response if user-facing error budget is threatened.
- Step 03.05: Implement rollback-safe migration and deployment strategy.
  - Design Detail: Use least-privilege DB roles and deny-by-default endpoint behavior.
  - Deliverable: Performance report including p95/p99 latency and cost implications.
  - Verification Gate: Policy checks prove unauthorized actions are denied in all tested paths.
  - Failure Policy: Suspend admin writes when audit integrity checks fail.
- Step 03.06: Add user-facing UX states for loading, empty, partial, and error outcomes.
  - Design Detail: Design for graceful degradation instead of binary failure where possible.
  - Deliverable: Checked-in implementation and migration artifacts with review notes.
  - Verification Gate: Replay and retry tests show no duplicate side effects.
  - Failure Policy: Block promotion and open a release blocker until remediation is verified.
- Step 03.07: Benchmark performance and cost envelopes under realistic workload.
  - Design Detail: Ensure all policy branches are traceable in logs with stable reason codes.
  - Deliverable: Operational runbook updates with owner, trigger, and mitigation steps.
  - Verification Gate: Config rollback path executes successfully in staging rehearsal.
  - Failure Policy: Rollback to last known good behavior via config or function version switch.
- Step 03.08: Establish release gates with objective pass/fail evidence.
  - Design Detail: Make idempotency keys mandatory for retriable write paths.
  - Deliverable: Automated tests covering happy path and critical failure branches.
  - Verification Gate: Admin action audit trail is complete and queryable.
  - Failure Policy: Disable affected feature behind kill switch and notify operators.
- Step 03.09: Freeze scope and bind decision ownership for the workstream objective.
  - Design Detail: Use least-privilege DB roles and deny-by-default endpoint behavior.
  - Deliverable: Dashboard panels and alerts tied to SLO and policy thresholds.
  - Verification Gate: All designated tests pass with no open severity-1 defects.
  - Failure Policy: Re-run migration/validation in staging and require signoff before retry.
- Step 03.10: Define canonical contracts and reject ambiguity at all boundaries.
  - Design Detail: Design for graceful degradation instead of binary failure where possible.
  - Deliverable: Audit samples proving admin and config change traceability.
  - Verification Gate: SLO-aligned latency and error metrics stay within pre-set launch envelope.
  - Failure Policy: Escalate to incident response if user-facing error budget is threatened.
- Step 03.11: Implement deterministic policy evaluation with explicit precedence rules.
  - Design Detail: Ensure all policy branches are traceable in logs with stable reason codes.
  - Deliverable: Performance report including p95/p99 latency and cost implications.
  - Verification Gate: Policy checks prove unauthorized actions are denied in all tested paths.
  - Failure Policy: Suspend admin writes when audit integrity checks fail.
- Step 03.12: Create immutable audit events for all critical state transitions.
  - Design Detail: Make idempotency keys mandatory for retriable write paths.
  - Deliverable: Checked-in implementation and migration artifacts with review notes.
  - Verification Gate: Replay and retry tests show no duplicate side effects.
  - Failure Policy: Block promotion and open a release blocker until remediation is verified.
- Step 03.13: Add transactional safeguards for concurrent access and retry conditions.
  - Design Detail: Use least-privilege DB roles and deny-by-default endpoint behavior.
  - Deliverable: Operational runbook updates with owner, trigger, and mitigation steps.
  - Verification Gate: Config rollback path executes successfully in staging rehearsal.
  - Failure Policy: Rollback to last known good behavior via config or function version switch.
- Step 03.14: Integrate telemetry spans and structured metrics for each critical path.
  - Design Detail: Design for graceful degradation instead of binary failure where possible.
  - Deliverable: Automated tests covering happy path and critical failure branches.
  - Verification Gate: Admin action audit trail is complete and queryable.
  - Failure Policy: Disable affected feature behind kill switch and notify operators.

### Workstream 04: Curation Ranking & Publish
- Objective: selection quality and weekly 5-pick guarantees.
- Step 04.01: Integrate telemetry spans and structured metrics for each critical path.
  - Design Detail: Treat upstream dependencies as unreliable and budget retries strictly.
  - Deliverable: Dashboard panels and alerts tied to SLO and policy thresholds.
  - Verification Gate: SLO-aligned latency and error metrics stay within pre-set launch envelope.
  - Failure Policy: Suspend admin writes when audit integrity checks fail.
- Step 04.02: Run adversarial tests against common failure and abuse scenarios.
  - Design Detail: Use row-level locking where arithmetic counters can race under concurrent requests.
  - Deliverable: Audit samples proving admin and config change traceability.
  - Verification Gate: Policy checks prove unauthorized actions are denied in all tested paths.
  - Failure Policy: Block promotion and open a release blocker until remediation is verified.
- Step 04.03: Build admin-safe controls with role checks and confirmation patterns.
  - Design Detail: Prefer append-only records for accounting and moderation decisions.
  - Deliverable: Performance report including p95/p99 latency and cost implications.
  - Verification Gate: Replay and retry tests show no duplicate side effects.
  - Failure Policy: Rollback to last known good behavior via config or function version switch.
- Step 04.04: Implement rollback-safe migration and deployment strategy.
  - Design Detail: Apply remote-config schema validation before activation.
  - Deliverable: Checked-in implementation and migration artifacts with review notes.
  - Verification Gate: Config rollback path executes successfully in staging rehearsal.
  - Failure Policy: Disable affected feature behind kill switch and notify operators.
- Step 04.05: Add user-facing UX states for loading, empty, partial, and error outcomes.
  - Design Detail: Treat upstream dependencies as unreliable and budget retries strictly.
  - Deliverable: Operational runbook updates with owner, trigger, and mitigation steps.
  - Verification Gate: Admin action audit trail is complete and queryable.
  - Failure Policy: Re-run migration/validation in staging and require signoff before retry.
- Step 04.06: Benchmark performance and cost envelopes under realistic workload.
  - Design Detail: Use row-level locking where arithmetic counters can race under concurrent requests.
  - Deliverable: Automated tests covering happy path and critical failure branches.
  - Verification Gate: All designated tests pass with no open severity-1 defects.
  - Failure Policy: Escalate to incident response if user-facing error budget is threatened.
- Step 04.07: Establish release gates with objective pass/fail evidence.
  - Design Detail: Prefer append-only records for accounting and moderation decisions.
  - Deliverable: Dashboard panels and alerts tied to SLO and policy thresholds.
  - Verification Gate: SLO-aligned latency and error metrics stay within pre-set launch envelope.
  - Failure Policy: Suspend admin writes when audit integrity checks fail.
- Step 04.08: Freeze scope and bind decision ownership for the workstream objective.
  - Design Detail: Apply remote-config schema validation before activation.
  - Deliverable: Audit samples proving admin and config change traceability.
  - Verification Gate: Policy checks prove unauthorized actions are denied in all tested paths.
  - Failure Policy: Block promotion and open a release blocker until remediation is verified.
- Step 04.09: Define canonical contracts and reject ambiguity at all boundaries.
  - Design Detail: Treat upstream dependencies as unreliable and budget retries strictly.
  - Deliverable: Performance report including p95/p99 latency and cost implications.
  - Verification Gate: Replay and retry tests show no duplicate side effects.
  - Failure Policy: Rollback to last known good behavior via config or function version switch.
- Step 04.10: Implement deterministic policy evaluation with explicit precedence rules.
  - Design Detail: Use row-level locking where arithmetic counters can race under concurrent requests.
  - Deliverable: Checked-in implementation and migration artifacts with review notes.
  - Verification Gate: Config rollback path executes successfully in staging rehearsal.
  - Failure Policy: Disable affected feature behind kill switch and notify operators.
- Step 04.11: Create immutable audit events for all critical state transitions.
  - Design Detail: Prefer append-only records for accounting and moderation decisions.
  - Deliverable: Operational runbook updates with owner, trigger, and mitigation steps.
  - Verification Gate: Admin action audit trail is complete and queryable.
  - Failure Policy: Re-run migration/validation in staging and require signoff before retry.
- Step 04.12: Add transactional safeguards for concurrent access and retry conditions.
  - Design Detail: Apply remote-config schema validation before activation.
  - Deliverable: Automated tests covering happy path and critical failure branches.
  - Verification Gate: All designated tests pass with no open severity-1 defects.
  - Failure Policy: Escalate to incident response if user-facing error budget is threatened.
- Step 04.13: Integrate telemetry spans and structured metrics for each critical path.
  - Design Detail: Treat upstream dependencies as unreliable and budget retries strictly.
  - Deliverable: Dashboard panels and alerts tied to SLO and policy thresholds.
  - Verification Gate: SLO-aligned latency and error metrics stay within pre-set launch envelope.
  - Failure Policy: Suspend admin writes when audit integrity checks fail.
- Step 04.14: Run adversarial tests against common failure and abuse scenarios.
  - Design Detail: Use row-level locking where arithmetic counters can race under concurrent requests.
  - Deliverable: Audit samples proving admin and config change traceability.
  - Verification Gate: Policy checks prove unauthorized actions are denied in all tested paths.
  - Failure Policy: Block promotion and open a release blocker until remediation is verified.

### Workstream 05: Admin Control Plane
- Objective: secure in-app administration and owner controls.
- Step 05.01: Run adversarial tests against common failure and abuse scenarios.
  - Design Detail: Design for graceful degradation instead of binary failure where possible.
  - Deliverable: Performance report including p95/p99 latency and cost implications.
  - Verification Gate: Config rollback path executes successfully in staging rehearsal.
  - Failure Policy: Re-run migration/validation in staging and require signoff before retry.
- Step 05.02: Build admin-safe controls with role checks and confirmation patterns.
  - Design Detail: Ensure all policy branches are traceable in logs with stable reason codes.
  - Deliverable: Checked-in implementation and migration artifacts with review notes.
  - Verification Gate: Admin action audit trail is complete and queryable.
  - Failure Policy: Escalate to incident response if user-facing error budget is threatened.
- Step 05.03: Implement rollback-safe migration and deployment strategy.
  - Design Detail: Make idempotency keys mandatory for retriable write paths.
  - Deliverable: Operational runbook updates with owner, trigger, and mitigation steps.
  - Verification Gate: All designated tests pass with no open severity-1 defects.
  - Failure Policy: Suspend admin writes when audit integrity checks fail.
- Step 05.04: Add user-facing UX states for loading, empty, partial, and error outcomes.
  - Design Detail: Use least-privilege DB roles and deny-by-default endpoint behavior.
  - Deliverable: Automated tests covering happy path and critical failure branches.
  - Verification Gate: SLO-aligned latency and error metrics stay within pre-set launch envelope.
  - Failure Policy: Block promotion and open a release blocker until remediation is verified.
- Step 05.05: Benchmark performance and cost envelopes under realistic workload.
  - Design Detail: Design for graceful degradation instead of binary failure where possible.
  - Deliverable: Dashboard panels and alerts tied to SLO and policy thresholds.
  - Verification Gate: Policy checks prove unauthorized actions are denied in all tested paths.
  - Failure Policy: Rollback to last known good behavior via config or function version switch.
- Step 05.06: Establish release gates with objective pass/fail evidence.
  - Design Detail: Ensure all policy branches are traceable in logs with stable reason codes.
  - Deliverable: Audit samples proving admin and config change traceability.
  - Verification Gate: Replay and retry tests show no duplicate side effects.
  - Failure Policy: Disable affected feature behind kill switch and notify operators.
- Step 05.07: Freeze scope and bind decision ownership for the workstream objective.
  - Design Detail: Make idempotency keys mandatory for retriable write paths.
  - Deliverable: Performance report including p95/p99 latency and cost implications.
  - Verification Gate: Config rollback path executes successfully in staging rehearsal.
  - Failure Policy: Re-run migration/validation in staging and require signoff before retry.
- Step 05.08: Define canonical contracts and reject ambiguity at all boundaries.
  - Design Detail: Use least-privilege DB roles and deny-by-default endpoint behavior.
  - Deliverable: Checked-in implementation and migration artifacts with review notes.
  - Verification Gate: Admin action audit trail is complete and queryable.
  - Failure Policy: Escalate to incident response if user-facing error budget is threatened.
- Step 05.09: Implement deterministic policy evaluation with explicit precedence rules.
  - Design Detail: Design for graceful degradation instead of binary failure where possible.
  - Deliverable: Operational runbook updates with owner, trigger, and mitigation steps.
  - Verification Gate: All designated tests pass with no open severity-1 defects.
  - Failure Policy: Suspend admin writes when audit integrity checks fail.
- Step 05.10: Create immutable audit events for all critical state transitions.
  - Design Detail: Ensure all policy branches are traceable in logs with stable reason codes.
  - Deliverable: Automated tests covering happy path and critical failure branches.
  - Verification Gate: SLO-aligned latency and error metrics stay within pre-set launch envelope.
  - Failure Policy: Block promotion and open a release blocker until remediation is verified.
- Step 05.11: Add transactional safeguards for concurrent access and retry conditions.
  - Design Detail: Make idempotency keys mandatory for retriable write paths.
  - Deliverable: Dashboard panels and alerts tied to SLO and policy thresholds.
  - Verification Gate: Policy checks prove unauthorized actions are denied in all tested paths.
  - Failure Policy: Rollback to last known good behavior via config or function version switch.
- Step 05.12: Integrate telemetry spans and structured metrics for each critical path.
  - Design Detail: Use least-privilege DB roles and deny-by-default endpoint behavior.
  - Deliverable: Audit samples proving admin and config change traceability.
  - Verification Gate: Replay and retry tests show no duplicate side effects.
  - Failure Policy: Disable affected feature behind kill switch and notify operators.
- Step 05.13: Run adversarial tests against common failure and abuse scenarios.
  - Design Detail: Design for graceful degradation instead of binary failure where possible.
  - Deliverable: Performance report including p95/p99 latency and cost implications.
  - Verification Gate: Config rollback path executes successfully in staging rehearsal.
  - Failure Policy: Re-run migration/validation in staging and require signoff before retry.
- Step 05.14: Build admin-safe controls with role checks and confirmation patterns.
  - Design Detail: Ensure all policy branches are traceable in logs with stable reason codes.
  - Deliverable: Checked-in implementation and migration artifacts with review notes.
  - Verification Gate: Admin action audit trail is complete and queryable.
  - Failure Policy: Escalate to incident response if user-facing error budget is threatened.

### Workstream 06: Remote Config Platform
- Objective: runtime policy updates without redeploy.
- Step 06.01: Build admin-safe controls with role checks and confirmation patterns.
  - Design Detail: Use row-level locking where arithmetic counters can race under concurrent requests.
  - Deliverable: Operational runbook updates with owner, trigger, and mitigation steps.
  - Verification Gate: SLO-aligned latency and error metrics stay within pre-set launch envelope.
  - Failure Policy: Rollback to last known good behavior via config or function version switch.
- Step 06.02: Implement rollback-safe migration and deployment strategy.
  - Design Detail: Prefer append-only records for accounting and moderation decisions.
  - Deliverable: Automated tests covering happy path and critical failure branches.
  - Verification Gate: Policy checks prove unauthorized actions are denied in all tested paths.
  - Failure Policy: Disable affected feature behind kill switch and notify operators.
- Step 06.03: Add user-facing UX states for loading, empty, partial, and error outcomes.
  - Design Detail: Apply remote-config schema validation before activation.
  - Deliverable: Dashboard panels and alerts tied to SLO and policy thresholds.
  - Verification Gate: Replay and retry tests show no duplicate side effects.
  - Failure Policy: Re-run migration/validation in staging and require signoff before retry.
- Step 06.04: Benchmark performance and cost envelopes under realistic workload.
  - Design Detail: Treat upstream dependencies as unreliable and budget retries strictly.
  - Deliverable: Audit samples proving admin and config change traceability.
  - Verification Gate: Config rollback path executes successfully in staging rehearsal.
  - Failure Policy: Escalate to incident response if user-facing error budget is threatened.
- Step 06.05: Establish release gates with objective pass/fail evidence.
  - Design Detail: Use row-level locking where arithmetic counters can race under concurrent requests.
  - Deliverable: Performance report including p95/p99 latency and cost implications.
  - Verification Gate: Admin action audit trail is complete and queryable.
  - Failure Policy: Suspend admin writes when audit integrity checks fail.
- Step 06.06: Freeze scope and bind decision ownership for the workstream objective.
  - Design Detail: Prefer append-only records for accounting and moderation decisions.
  - Deliverable: Checked-in implementation and migration artifacts with review notes.
  - Verification Gate: All designated tests pass with no open severity-1 defects.
  - Failure Policy: Block promotion and open a release blocker until remediation is verified.
- Step 06.07: Define canonical contracts and reject ambiguity at all boundaries.
  - Design Detail: Apply remote-config schema validation before activation.
  - Deliverable: Operational runbook updates with owner, trigger, and mitigation steps.
  - Verification Gate: SLO-aligned latency and error metrics stay within pre-set launch envelope.
  - Failure Policy: Rollback to last known good behavior via config or function version switch.
- Step 06.08: Implement deterministic policy evaluation with explicit precedence rules.
  - Design Detail: Treat upstream dependencies as unreliable and budget retries strictly.
  - Deliverable: Automated tests covering happy path and critical failure branches.
  - Verification Gate: Policy checks prove unauthorized actions are denied in all tested paths.
  - Failure Policy: Disable affected feature behind kill switch and notify operators.
- Step 06.09: Create immutable audit events for all critical state transitions.
  - Design Detail: Use row-level locking where arithmetic counters can race under concurrent requests.
  - Deliverable: Dashboard panels and alerts tied to SLO and policy thresholds.
  - Verification Gate: Replay and retry tests show no duplicate side effects.
  - Failure Policy: Re-run migration/validation in staging and require signoff before retry.
- Step 06.10: Add transactional safeguards for concurrent access and retry conditions.
  - Design Detail: Prefer append-only records for accounting and moderation decisions.
  - Deliverable: Audit samples proving admin and config change traceability.
  - Verification Gate: Config rollback path executes successfully in staging rehearsal.
  - Failure Policy: Escalate to incident response if user-facing error budget is threatened.
- Step 06.11: Integrate telemetry spans and structured metrics for each critical path.
  - Design Detail: Apply remote-config schema validation before activation.
  - Deliverable: Performance report including p95/p99 latency and cost implications.
  - Verification Gate: Admin action audit trail is complete and queryable.
  - Failure Policy: Suspend admin writes when audit integrity checks fail.
- Step 06.12: Run adversarial tests against common failure and abuse scenarios.
  - Design Detail: Treat upstream dependencies as unreliable and budget retries strictly.
  - Deliverable: Checked-in implementation and migration artifacts with review notes.
  - Verification Gate: All designated tests pass with no open severity-1 defects.
  - Failure Policy: Block promotion and open a release blocker until remediation is verified.
- Step 06.13: Build admin-safe controls with role checks and confirmation patterns.
  - Design Detail: Use row-level locking where arithmetic counters can race under concurrent requests.
  - Deliverable: Operational runbook updates with owner, trigger, and mitigation steps.
  - Verification Gate: SLO-aligned latency and error metrics stay within pre-set launch envelope.
  - Failure Policy: Rollback to last known good behavior via config or function version switch.
- Step 06.14: Implement rollback-safe migration and deployment strategy.
  - Design Detail: Prefer append-only records for accounting and moderation decisions.
  - Deliverable: Automated tests covering happy path and critical failure branches.
  - Verification Gate: Policy checks prove unauthorized actions are denied in all tested paths.
  - Failure Policy: Disable affected feature behind kill switch and notify operators.

### Workstream 07: Story Intake UX
- Objective: multi-path low-friction story capture.
- Step 07.01: Implement rollback-safe migration and deployment strategy.
  - Design Detail: Ensure all policy branches are traceable in logs with stable reason codes.
  - Deliverable: Dashboard panels and alerts tied to SLO and policy thresholds.
  - Verification Gate: Config rollback path executes successfully in staging rehearsal.
  - Failure Policy: Suspend admin writes when audit integrity checks fail.
- Step 07.02: Add user-facing UX states for loading, empty, partial, and error outcomes.
  - Design Detail: Make idempotency keys mandatory for retriable write paths.
  - Deliverable: Audit samples proving admin and config change traceability.
  - Verification Gate: Admin action audit trail is complete and queryable.
  - Failure Policy: Block promotion and open a release blocker until remediation is verified.
- Step 07.03: Benchmark performance and cost envelopes under realistic workload.
  - Design Detail: Use least-privilege DB roles and deny-by-default endpoint behavior.
  - Deliverable: Performance report including p95/p99 latency and cost implications.
  - Verification Gate: All designated tests pass with no open severity-1 defects.
  - Failure Policy: Rollback to last known good behavior via config or function version switch.
- Step 07.04: Establish release gates with objective pass/fail evidence.
  - Design Detail: Design for graceful degradation instead of binary failure where possible.
  - Deliverable: Checked-in implementation and migration artifacts with review notes.
  - Verification Gate: SLO-aligned latency and error metrics stay within pre-set launch envelope.
  - Failure Policy: Disable affected feature behind kill switch and notify operators.
- Step 07.05: Freeze scope and bind decision ownership for the workstream objective.
  - Design Detail: Ensure all policy branches are traceable in logs with stable reason codes.
  - Deliverable: Operational runbook updates with owner, trigger, and mitigation steps.
  - Verification Gate: Policy checks prove unauthorized actions are denied in all tested paths.
  - Failure Policy: Re-run migration/validation in staging and require signoff before retry.
- Step 07.06: Define canonical contracts and reject ambiguity at all boundaries.
  - Design Detail: Make idempotency keys mandatory for retriable write paths.
  - Deliverable: Automated tests covering happy path and critical failure branches.
  - Verification Gate: Replay and retry tests show no duplicate side effects.
  - Failure Policy: Escalate to incident response if user-facing error budget is threatened.
- Step 07.07: Implement deterministic policy evaluation with explicit precedence rules.
  - Design Detail: Use least-privilege DB roles and deny-by-default endpoint behavior.
  - Deliverable: Dashboard panels and alerts tied to SLO and policy thresholds.
  - Verification Gate: Config rollback path executes successfully in staging rehearsal.
  - Failure Policy: Suspend admin writes when audit integrity checks fail.
- Step 07.08: Create immutable audit events for all critical state transitions.
  - Design Detail: Design for graceful degradation instead of binary failure where possible.
  - Deliverable: Audit samples proving admin and config change traceability.
  - Verification Gate: Admin action audit trail is complete and queryable.
  - Failure Policy: Block promotion and open a release blocker until remediation is verified.
- Step 07.09: Add transactional safeguards for concurrent access and retry conditions.
  - Design Detail: Ensure all policy branches are traceable in logs with stable reason codes.
  - Deliverable: Performance report including p95/p99 latency and cost implications.
  - Verification Gate: All designated tests pass with no open severity-1 defects.
  - Failure Policy: Rollback to last known good behavior via config or function version switch.
- Step 07.10: Integrate telemetry spans and structured metrics for each critical path.
  - Design Detail: Make idempotency keys mandatory for retriable write paths.
  - Deliverable: Checked-in implementation and migration artifacts with review notes.
  - Verification Gate: SLO-aligned latency and error metrics stay within pre-set launch envelope.
  - Failure Policy: Disable affected feature behind kill switch and notify operators.
- Step 07.11: Run adversarial tests against common failure and abuse scenarios.
  - Design Detail: Use least-privilege DB roles and deny-by-default endpoint behavior.
  - Deliverable: Operational runbook updates with owner, trigger, and mitigation steps.
  - Verification Gate: Policy checks prove unauthorized actions are denied in all tested paths.
  - Failure Policy: Re-run migration/validation in staging and require signoff before retry.
- Step 07.12: Build admin-safe controls with role checks and confirmation patterns.
  - Design Detail: Design for graceful degradation instead of binary failure where possible.
  - Deliverable: Automated tests covering happy path and critical failure branches.
  - Verification Gate: Replay and retry tests show no duplicate side effects.
  - Failure Policy: Escalate to incident response if user-facing error budget is threatened.
- Step 07.13: Implement rollback-safe migration and deployment strategy.
  - Design Detail: Ensure all policy branches are traceable in logs with stable reason codes.
  - Deliverable: Dashboard panels and alerts tied to SLO and policy thresholds.
  - Verification Gate: Config rollback path executes successfully in staging rehearsal.
  - Failure Policy: Suspend admin writes when audit integrity checks fail.
- Step 07.14: Add user-facing UX states for loading, empty, partial, and error outcomes.
  - Design Detail: Make idempotency keys mandatory for retriable write paths.
  - Deliverable: Audit samples proving admin and config change traceability.
  - Verification Gate: Admin action audit trail is complete and queryable.
  - Failure Policy: Block promotion and open a release blocker until remediation is verified.

### Workstream 08: Playback & Library Enhancements
- Objective: retention-oriented listening quality.
- Step 08.01: Add user-facing UX states for loading, empty, partial, and error outcomes.
  - Design Detail: Prefer append-only records for accounting and moderation decisions.
  - Deliverable: Performance report including p95/p99 latency and cost implications.
  - Verification Gate: SLO-aligned latency and error metrics stay within pre-set launch envelope.
  - Failure Policy: Re-run migration/validation in staging and require signoff before retry.
- Step 08.02: Benchmark performance and cost envelopes under realistic workload.
  - Design Detail: Apply remote-config schema validation before activation.
  - Deliverable: Checked-in implementation and migration artifacts with review notes.
  - Verification Gate: Policy checks prove unauthorized actions are denied in all tested paths.
  - Failure Policy: Escalate to incident response if user-facing error budget is threatened.
- Step 08.03: Establish release gates with objective pass/fail evidence.
  - Design Detail: Treat upstream dependencies as unreliable and budget retries strictly.
  - Deliverable: Operational runbook updates with owner, trigger, and mitigation steps.
  - Verification Gate: Replay and retry tests show no duplicate side effects.
  - Failure Policy: Suspend admin writes when audit integrity checks fail.
- Step 08.04: Freeze scope and bind decision ownership for the workstream objective.
  - Design Detail: Use row-level locking where arithmetic counters can race under concurrent requests.
  - Deliverable: Automated tests covering happy path and critical failure branches.
  - Verification Gate: Config rollback path executes successfully in staging rehearsal.
  - Failure Policy: Block promotion and open a release blocker until remediation is verified.
- Step 08.05: Define canonical contracts and reject ambiguity at all boundaries.
  - Design Detail: Prefer append-only records for accounting and moderation decisions.
  - Deliverable: Dashboard panels and alerts tied to SLO and policy thresholds.
  - Verification Gate: Admin action audit trail is complete and queryable.
  - Failure Policy: Rollback to last known good behavior via config or function version switch.
- Step 08.06: Implement deterministic policy evaluation with explicit precedence rules.
  - Design Detail: Apply remote-config schema validation before activation.
  - Deliverable: Audit samples proving admin and config change traceability.
  - Verification Gate: All designated tests pass with no open severity-1 defects.
  - Failure Policy: Disable affected feature behind kill switch and notify operators.
- Step 08.07: Create immutable audit events for all critical state transitions.
  - Design Detail: Treat upstream dependencies as unreliable and budget retries strictly.
  - Deliverable: Performance report including p95/p99 latency and cost implications.
  - Verification Gate: SLO-aligned latency and error metrics stay within pre-set launch envelope.
  - Failure Policy: Re-run migration/validation in staging and require signoff before retry.
- Step 08.08: Add transactional safeguards for concurrent access and retry conditions.
  - Design Detail: Use row-level locking where arithmetic counters can race under concurrent requests.
  - Deliverable: Checked-in implementation and migration artifacts with review notes.
  - Verification Gate: Policy checks prove unauthorized actions are denied in all tested paths.
  - Failure Policy: Escalate to incident response if user-facing error budget is threatened.
- Step 08.09: Integrate telemetry spans and structured metrics for each critical path.
  - Design Detail: Prefer append-only records for accounting and moderation decisions.
  - Deliverable: Operational runbook updates with owner, trigger, and mitigation steps.
  - Verification Gate: Replay and retry tests show no duplicate side effects.
  - Failure Policy: Suspend admin writes when audit integrity checks fail.
- Step 08.10: Run adversarial tests against common failure and abuse scenarios.
  - Design Detail: Apply remote-config schema validation before activation.
  - Deliverable: Automated tests covering happy path and critical failure branches.
  - Verification Gate: Config rollback path executes successfully in staging rehearsal.
  - Failure Policy: Block promotion and open a release blocker until remediation is verified.
- Step 08.11: Build admin-safe controls with role checks and confirmation patterns.
  - Design Detail: Treat upstream dependencies as unreliable and budget retries strictly.
  - Deliverable: Dashboard panels and alerts tied to SLO and policy thresholds.
  - Verification Gate: Admin action audit trail is complete and queryable.
  - Failure Policy: Rollback to last known good behavior via config or function version switch.
- Step 08.12: Implement rollback-safe migration and deployment strategy.
  - Design Detail: Use row-level locking where arithmetic counters can race under concurrent requests.
  - Deliverable: Audit samples proving admin and config change traceability.
  - Verification Gate: All designated tests pass with no open severity-1 defects.
  - Failure Policy: Disable affected feature behind kill switch and notify operators.
- Step 08.13: Add user-facing UX states for loading, empty, partial, and error outcomes.
  - Design Detail: Prefer append-only records for accounting and moderation decisions.
  - Deliverable: Performance report including p95/p99 latency and cost implications.
  - Verification Gate: SLO-aligned latency and error metrics stay within pre-set launch envelope.
  - Failure Policy: Re-run migration/validation in staging and require signoff before retry.
- Step 08.14: Benchmark performance and cost envelopes under realistic workload.
  - Design Detail: Apply remote-config schema validation before activation.
  - Deliverable: Checked-in implementation and migration artifacts with review notes.
  - Verification Gate: Policy checks prove unauthorized actions are denied in all tested paths.
  - Failure Policy: Escalate to incident response if user-facing error budget is threatened.

### Workstream 09: Content Safety & Moderation
- Objective: policy compliance and trust.
- Step 09.01: Benchmark performance and cost envelopes under realistic workload.
  - Design Detail: Make idempotency keys mandatory for retriable write paths.
  - Deliverable: Operational runbook updates with owner, trigger, and mitigation steps.
  - Verification Gate: Config rollback path executes successfully in staging rehearsal.
  - Failure Policy: Rollback to last known good behavior via config or function version switch.
- Step 09.02: Establish release gates with objective pass/fail evidence.
  - Design Detail: Use least-privilege DB roles and deny-by-default endpoint behavior.
  - Deliverable: Automated tests covering happy path and critical failure branches.
  - Verification Gate: Admin action audit trail is complete and queryable.
  - Failure Policy: Disable affected feature behind kill switch and notify operators.
- Step 09.03: Freeze scope and bind decision ownership for the workstream objective.
  - Design Detail: Design for graceful degradation instead of binary failure where possible.
  - Deliverable: Dashboard panels and alerts tied to SLO and policy thresholds.
  - Verification Gate: All designated tests pass with no open severity-1 defects.
  - Failure Policy: Re-run migration/validation in staging and require signoff before retry.
- Step 09.04: Define canonical contracts and reject ambiguity at all boundaries.
  - Design Detail: Ensure all policy branches are traceable in logs with stable reason codes.
  - Deliverable: Audit samples proving admin and config change traceability.
  - Verification Gate: SLO-aligned latency and error metrics stay within pre-set launch envelope.
  - Failure Policy: Escalate to incident response if user-facing error budget is threatened.
- Step 09.05: Implement deterministic policy evaluation with explicit precedence rules.
  - Design Detail: Make idempotency keys mandatory for retriable write paths.
  - Deliverable: Performance report including p95/p99 latency and cost implications.
  - Verification Gate: Policy checks prove unauthorized actions are denied in all tested paths.
  - Failure Policy: Suspend admin writes when audit integrity checks fail.
- Step 09.06: Create immutable audit events for all critical state transitions.
  - Design Detail: Use least-privilege DB roles and deny-by-default endpoint behavior.
  - Deliverable: Checked-in implementation and migration artifacts with review notes.
  - Verification Gate: Replay and retry tests show no duplicate side effects.
  - Failure Policy: Block promotion and open a release blocker until remediation is verified.
- Step 09.07: Add transactional safeguards for concurrent access and retry conditions.
  - Design Detail: Design for graceful degradation instead of binary failure where possible.
  - Deliverable: Operational runbook updates with owner, trigger, and mitigation steps.
  - Verification Gate: Config rollback path executes successfully in staging rehearsal.
  - Failure Policy: Rollback to last known good behavior via config or function version switch.
- Step 09.08: Integrate telemetry spans and structured metrics for each critical path.
  - Design Detail: Ensure all policy branches are traceable in logs with stable reason codes.
  - Deliverable: Automated tests covering happy path and critical failure branches.
  - Verification Gate: Admin action audit trail is complete and queryable.
  - Failure Policy: Disable affected feature behind kill switch and notify operators.
- Step 09.09: Run adversarial tests against common failure and abuse scenarios.
  - Design Detail: Make idempotency keys mandatory for retriable write paths.
  - Deliverable: Dashboard panels and alerts tied to SLO and policy thresholds.
  - Verification Gate: All designated tests pass with no open severity-1 defects.
  - Failure Policy: Re-run migration/validation in staging and require signoff before retry.
- Step 09.10: Build admin-safe controls with role checks and confirmation patterns.
  - Design Detail: Use least-privilege DB roles and deny-by-default endpoint behavior.
  - Deliverable: Audit samples proving admin and config change traceability.
  - Verification Gate: SLO-aligned latency and error metrics stay within pre-set launch envelope.
  - Failure Policy: Escalate to incident response if user-facing error budget is threatened.
- Step 09.11: Implement rollback-safe migration and deployment strategy.
  - Design Detail: Design for graceful degradation instead of binary failure where possible.
  - Deliverable: Performance report including p95/p99 latency and cost implications.
  - Verification Gate: Policy checks prove unauthorized actions are denied in all tested paths.
  - Failure Policy: Suspend admin writes when audit integrity checks fail.
- Step 09.12: Add user-facing UX states for loading, empty, partial, and error outcomes.
  - Design Detail: Ensure all policy branches are traceable in logs with stable reason codes.
  - Deliverable: Checked-in implementation and migration artifacts with review notes.
  - Verification Gate: Replay and retry tests show no duplicate side effects.
  - Failure Policy: Block promotion and open a release blocker until remediation is verified.
- Step 09.13: Benchmark performance and cost envelopes under realistic workload.
  - Design Detail: Make idempotency keys mandatory for retriable write paths.
  - Deliverable: Operational runbook updates with owner, trigger, and mitigation steps.
  - Verification Gate: Config rollback path executes successfully in staging rehearsal.
  - Failure Policy: Rollback to last known good behavior via config or function version switch.
- Step 09.14: Establish release gates with objective pass/fail evidence.
  - Design Detail: Use least-privilege DB roles and deny-by-default endpoint behavior.
  - Deliverable: Automated tests covering happy path and critical failure branches.
  - Verification Gate: Admin action audit trail is complete and queryable.
  - Failure Policy: Disable affected feature behind kill switch and notify operators.

### Workstream 10: Data Platform Evolution
- Objective: schema safety, migration reliability, and query performance.
- Step 10.01: Establish release gates with objective pass/fail evidence.
  - Design Detail: Apply remote-config schema validation before activation.
  - Deliverable: Dashboard panels and alerts tied to SLO and policy thresholds.
  - Verification Gate: SLO-aligned latency and error metrics stay within pre-set launch envelope.
  - Failure Policy: Suspend admin writes when audit integrity checks fail.
- Step 10.02: Freeze scope and bind decision ownership for the workstream objective.
  - Design Detail: Treat upstream dependencies as unreliable and budget retries strictly.
  - Deliverable: Audit samples proving admin and config change traceability.
  - Verification Gate: Policy checks prove unauthorized actions are denied in all tested paths.
  - Failure Policy: Block promotion and open a release blocker until remediation is verified.
- Step 10.03: Define canonical contracts and reject ambiguity at all boundaries.
  - Design Detail: Use row-level locking where arithmetic counters can race under concurrent requests.
  - Deliverable: Performance report including p95/p99 latency and cost implications.
  - Verification Gate: Replay and retry tests show no duplicate side effects.
  - Failure Policy: Rollback to last known good behavior via config or function version switch.
- Step 10.04: Implement deterministic policy evaluation with explicit precedence rules.
  - Design Detail: Prefer append-only records for accounting and moderation decisions.
  - Deliverable: Checked-in implementation and migration artifacts with review notes.
  - Verification Gate: Config rollback path executes successfully in staging rehearsal.
  - Failure Policy: Disable affected feature behind kill switch and notify operators.
- Step 10.05: Create immutable audit events for all critical state transitions.
  - Design Detail: Apply remote-config schema validation before activation.
  - Deliverable: Operational runbook updates with owner, trigger, and mitigation steps.
  - Verification Gate: Admin action audit trail is complete and queryable.
  - Failure Policy: Re-run migration/validation in staging and require signoff before retry.
- Step 10.06: Add transactional safeguards for concurrent access and retry conditions.
  - Design Detail: Treat upstream dependencies as unreliable and budget retries strictly.
  - Deliverable: Automated tests covering happy path and critical failure branches.
  - Verification Gate: All designated tests pass with no open severity-1 defects.
  - Failure Policy: Escalate to incident response if user-facing error budget is threatened.
- Step 10.07: Integrate telemetry spans and structured metrics for each critical path.
  - Design Detail: Use row-level locking where arithmetic counters can race under concurrent requests.
  - Deliverable: Dashboard panels and alerts tied to SLO and policy thresholds.
  - Verification Gate: SLO-aligned latency and error metrics stay within pre-set launch envelope.
  - Failure Policy: Suspend admin writes when audit integrity checks fail.
- Step 10.08: Run adversarial tests against common failure and abuse scenarios.
  - Design Detail: Prefer append-only records for accounting and moderation decisions.
  - Deliverable: Audit samples proving admin and config change traceability.
  - Verification Gate: Policy checks prove unauthorized actions are denied in all tested paths.
  - Failure Policy: Block promotion and open a release blocker until remediation is verified.
- Step 10.09: Build admin-safe controls with role checks and confirmation patterns.
  - Design Detail: Apply remote-config schema validation before activation.
  - Deliverable: Performance report including p95/p99 latency and cost implications.
  - Verification Gate: Replay and retry tests show no duplicate side effects.
  - Failure Policy: Rollback to last known good behavior via config or function version switch.
- Step 10.10: Implement rollback-safe migration and deployment strategy.
  - Design Detail: Treat upstream dependencies as unreliable and budget retries strictly.
  - Deliverable: Checked-in implementation and migration artifacts with review notes.
  - Verification Gate: Config rollback path executes successfully in staging rehearsal.
  - Failure Policy: Disable affected feature behind kill switch and notify operators.
- Step 10.11: Add user-facing UX states for loading, empty, partial, and error outcomes.
  - Design Detail: Use row-level locking where arithmetic counters can race under concurrent requests.
  - Deliverable: Operational runbook updates with owner, trigger, and mitigation steps.
  - Verification Gate: Admin action audit trail is complete and queryable.
  - Failure Policy: Re-run migration/validation in staging and require signoff before retry.
- Step 10.12: Benchmark performance and cost envelopes under realistic workload.
  - Design Detail: Prefer append-only records for accounting and moderation decisions.
  - Deliverable: Automated tests covering happy path and critical failure branches.
  - Verification Gate: All designated tests pass with no open severity-1 defects.
  - Failure Policy: Escalate to incident response if user-facing error budget is threatened.
- Step 10.13: Establish release gates with objective pass/fail evidence.
  - Design Detail: Apply remote-config schema validation before activation.
  - Deliverable: Dashboard panels and alerts tied to SLO and policy thresholds.
  - Verification Gate: SLO-aligned latency and error metrics stay within pre-set launch envelope.
  - Failure Policy: Suspend admin writes when audit integrity checks fail.
- Step 10.14: Freeze scope and bind decision ownership for the workstream objective.
  - Design Detail: Treat upstream dependencies as unreliable and budget retries strictly.
  - Deliverable: Audit samples proving admin and config change traceability.
  - Verification Gate: Policy checks prove unauthorized actions are denied in all tested paths.
  - Failure Policy: Block promotion and open a release blocker until remediation is verified.

### Workstream 11: API Contracts & Error Semantics
- Objective: strict typed contracts and predictable failures.
- Step 11.01: Freeze scope and bind decision ownership for the workstream objective.
  - Design Detail: Use least-privilege DB roles and deny-by-default endpoint behavior.
  - Deliverable: Performance report including p95/p99 latency and cost implications.
  - Verification Gate: Config rollback path executes successfully in staging rehearsal.
  - Failure Policy: Re-run migration/validation in staging and require signoff before retry.
- Step 11.02: Define canonical contracts and reject ambiguity at all boundaries.
  - Design Detail: Design for graceful degradation instead of binary failure where possible.
  - Deliverable: Checked-in implementation and migration artifacts with review notes.
  - Verification Gate: Admin action audit trail is complete and queryable.
  - Failure Policy: Escalate to incident response if user-facing error budget is threatened.
- Step 11.03: Implement deterministic policy evaluation with explicit precedence rules.
  - Design Detail: Ensure all policy branches are traceable in logs with stable reason codes.
  - Deliverable: Operational runbook updates with owner, trigger, and mitigation steps.
  - Verification Gate: All designated tests pass with no open severity-1 defects.
  - Failure Policy: Suspend admin writes when audit integrity checks fail.
- Step 11.04: Create immutable audit events for all critical state transitions.
  - Design Detail: Make idempotency keys mandatory for retriable write paths.
  - Deliverable: Automated tests covering happy path and critical failure branches.
  - Verification Gate: SLO-aligned latency and error metrics stay within pre-set launch envelope.
  - Failure Policy: Block promotion and open a release blocker until remediation is verified.
- Step 11.05: Add transactional safeguards for concurrent access and retry conditions.
  - Design Detail: Use least-privilege DB roles and deny-by-default endpoint behavior.
  - Deliverable: Dashboard panels and alerts tied to SLO and policy thresholds.
  - Verification Gate: Policy checks prove unauthorized actions are denied in all tested paths.
  - Failure Policy: Rollback to last known good behavior via config or function version switch.
- Step 11.06: Integrate telemetry spans and structured metrics for each critical path.
  - Design Detail: Design for graceful degradation instead of binary failure where possible.
  - Deliverable: Audit samples proving admin and config change traceability.
  - Verification Gate: Replay and retry tests show no duplicate side effects.
  - Failure Policy: Disable affected feature behind kill switch and notify operators.
- Step 11.07: Run adversarial tests against common failure and abuse scenarios.
  - Design Detail: Ensure all policy branches are traceable in logs with stable reason codes.
  - Deliverable: Performance report including p95/p99 latency and cost implications.
  - Verification Gate: Config rollback path executes successfully in staging rehearsal.
  - Failure Policy: Re-run migration/validation in staging and require signoff before retry.
- Step 11.08: Build admin-safe controls with role checks and confirmation patterns.
  - Design Detail: Make idempotency keys mandatory for retriable write paths.
  - Deliverable: Checked-in implementation and migration artifacts with review notes.
  - Verification Gate: Admin action audit trail is complete and queryable.
  - Failure Policy: Escalate to incident response if user-facing error budget is threatened.
- Step 11.09: Implement rollback-safe migration and deployment strategy.
  - Design Detail: Use least-privilege DB roles and deny-by-default endpoint behavior.
  - Deliverable: Operational runbook updates with owner, trigger, and mitigation steps.
  - Verification Gate: All designated tests pass with no open severity-1 defects.
  - Failure Policy: Suspend admin writes when audit integrity checks fail.
- Step 11.10: Add user-facing UX states for loading, empty, partial, and error outcomes.
  - Design Detail: Design for graceful degradation instead of binary failure where possible.
  - Deliverable: Automated tests covering happy path and critical failure branches.
  - Verification Gate: SLO-aligned latency and error metrics stay within pre-set launch envelope.
  - Failure Policy: Block promotion and open a release blocker until remediation is verified.
- Step 11.11: Benchmark performance and cost envelopes under realistic workload.
  - Design Detail: Ensure all policy branches are traceable in logs with stable reason codes.
  - Deliverable: Dashboard panels and alerts tied to SLO and policy thresholds.
  - Verification Gate: Policy checks prove unauthorized actions are denied in all tested paths.
  - Failure Policy: Rollback to last known good behavior via config or function version switch.
- Step 11.12: Establish release gates with objective pass/fail evidence.
  - Design Detail: Make idempotency keys mandatory for retriable write paths.
  - Deliverable: Audit samples proving admin and config change traceability.
  - Verification Gate: Replay and retry tests show no duplicate side effects.
  - Failure Policy: Disable affected feature behind kill switch and notify operators.
- Step 11.13: Freeze scope and bind decision ownership for the workstream objective.
  - Design Detail: Use least-privilege DB roles and deny-by-default endpoint behavior.
  - Deliverable: Performance report including p95/p99 latency and cost implications.
  - Verification Gate: Config rollback path executes successfully in staging rehearsal.
  - Failure Policy: Re-run migration/validation in staging and require signoff before retry.
- Step 11.14: Define canonical contracts and reject ambiguity at all boundaries.
  - Design Detail: Design for graceful degradation instead of binary failure where possible.
  - Deliverable: Checked-in implementation and migration artifacts with review notes.
  - Verification Gate: Admin action audit trail is complete and queryable.
  - Failure Policy: Escalate to incident response if user-facing error budget is threatened.

### Workstream 12: Security & Access Controls
- Objective: least privilege and admin boundary hardening.
- Step 12.01: Define canonical contracts and reject ambiguity at all boundaries.
  - Design Detail: Treat upstream dependencies as unreliable and budget retries strictly.
  - Deliverable: Operational runbook updates with owner, trigger, and mitigation steps.
  - Verification Gate: SLO-aligned latency and error metrics stay within pre-set launch envelope.
  - Failure Policy: Rollback to last known good behavior via config or function version switch.
- Step 12.02: Implement deterministic policy evaluation with explicit precedence rules.
  - Design Detail: Use row-level locking where arithmetic counters can race under concurrent requests.
  - Deliverable: Automated tests covering happy path and critical failure branches.
  - Verification Gate: Policy checks prove unauthorized actions are denied in all tested paths.
  - Failure Policy: Disable affected feature behind kill switch and notify operators.
- Step 12.03: Create immutable audit events for all critical state transitions.
  - Design Detail: Prefer append-only records for accounting and moderation decisions.
  - Deliverable: Dashboard panels and alerts tied to SLO and policy thresholds.
  - Verification Gate: Replay and retry tests show no duplicate side effects.
  - Failure Policy: Re-run migration/validation in staging and require signoff before retry.
- Step 12.04: Add transactional safeguards for concurrent access and retry conditions.
  - Design Detail: Apply remote-config schema validation before activation.
  - Deliverable: Audit samples proving admin and config change traceability.
  - Verification Gate: Config rollback path executes successfully in staging rehearsal.
  - Failure Policy: Escalate to incident response if user-facing error budget is threatened.
- Step 12.05: Integrate telemetry spans and structured metrics for each critical path.
  - Design Detail: Treat upstream dependencies as unreliable and budget retries strictly.
  - Deliverable: Performance report including p95/p99 latency and cost implications.
  - Verification Gate: Admin action audit trail is complete and queryable.
  - Failure Policy: Suspend admin writes when audit integrity checks fail.
- Step 12.06: Run adversarial tests against common failure and abuse scenarios.
  - Design Detail: Use row-level locking where arithmetic counters can race under concurrent requests.
  - Deliverable: Checked-in implementation and migration artifacts with review notes.
  - Verification Gate: All designated tests pass with no open severity-1 defects.
  - Failure Policy: Block promotion and open a release blocker until remediation is verified.
- Step 12.07: Build admin-safe controls with role checks and confirmation patterns.
  - Design Detail: Prefer append-only records for accounting and moderation decisions.
  - Deliverable: Operational runbook updates with owner, trigger, and mitigation steps.
  - Verification Gate: SLO-aligned latency and error metrics stay within pre-set launch envelope.
  - Failure Policy: Rollback to last known good behavior via config or function version switch.
- Step 12.08: Implement rollback-safe migration and deployment strategy.
  - Design Detail: Apply remote-config schema validation before activation.
  - Deliverable: Automated tests covering happy path and critical failure branches.
  - Verification Gate: Policy checks prove unauthorized actions are denied in all tested paths.
  - Failure Policy: Disable affected feature behind kill switch and notify operators.
- Step 12.09: Add user-facing UX states for loading, empty, partial, and error outcomes.
  - Design Detail: Treat upstream dependencies as unreliable and budget retries strictly.
  - Deliverable: Dashboard panels and alerts tied to SLO and policy thresholds.
  - Verification Gate: Replay and retry tests show no duplicate side effects.
  - Failure Policy: Re-run migration/validation in staging and require signoff before retry.
- Step 12.10: Benchmark performance and cost envelopes under realistic workload.
  - Design Detail: Use row-level locking where arithmetic counters can race under concurrent requests.
  - Deliverable: Audit samples proving admin and config change traceability.
  - Verification Gate: Config rollback path executes successfully in staging rehearsal.
  - Failure Policy: Escalate to incident response if user-facing error budget is threatened.
- Step 12.11: Establish release gates with objective pass/fail evidence.
  - Design Detail: Prefer append-only records for accounting and moderation decisions.
  - Deliverable: Performance report including p95/p99 latency and cost implications.
  - Verification Gate: Admin action audit trail is complete and queryable.
  - Failure Policy: Suspend admin writes when audit integrity checks fail.
- Step 12.12: Freeze scope and bind decision ownership for the workstream objective.
  - Design Detail: Apply remote-config schema validation before activation.
  - Deliverable: Checked-in implementation and migration artifacts with review notes.
  - Verification Gate: All designated tests pass with no open severity-1 defects.
  - Failure Policy: Block promotion and open a release blocker until remediation is verified.
- Step 12.13: Define canonical contracts and reject ambiguity at all boundaries.
  - Design Detail: Treat upstream dependencies as unreliable and budget retries strictly.
  - Deliverable: Operational runbook updates with owner, trigger, and mitigation steps.
  - Verification Gate: SLO-aligned latency and error metrics stay within pre-set launch envelope.
  - Failure Policy: Rollback to last known good behavior via config or function version switch.
- Step 12.14: Implement deterministic policy evaluation with explicit precedence rules.
  - Design Detail: Use row-level locking where arithmetic counters can race under concurrent requests.
  - Deliverable: Automated tests covering happy path and critical failure branches.
  - Verification Gate: Policy checks prove unauthorized actions are denied in all tested paths.
  - Failure Policy: Disable affected feature behind kill switch and notify operators.

### Workstream 13: SRE & Observability
- Objective: SLO-driven operations and fast diagnostics.
- Step 13.01: Implement deterministic policy evaluation with explicit precedence rules.
  - Design Detail: Design for graceful degradation instead of binary failure where possible.
  - Deliverable: Dashboard panels and alerts tied to SLO and policy thresholds.
  - Verification Gate: Config rollback path executes successfully in staging rehearsal.
  - Failure Policy: Suspend admin writes when audit integrity checks fail.
- Step 13.02: Create immutable audit events for all critical state transitions.
  - Design Detail: Ensure all policy branches are traceable in logs with stable reason codes.
  - Deliverable: Audit samples proving admin and config change traceability.
  - Verification Gate: Admin action audit trail is complete and queryable.
  - Failure Policy: Block promotion and open a release blocker until remediation is verified.
- Step 13.03: Add transactional safeguards for concurrent access and retry conditions.
  - Design Detail: Make idempotency keys mandatory for retriable write paths.
  - Deliverable: Performance report including p95/p99 latency and cost implications.
  - Verification Gate: All designated tests pass with no open severity-1 defects.
  - Failure Policy: Rollback to last known good behavior via config or function version switch.
- Step 13.04: Integrate telemetry spans and structured metrics for each critical path.
  - Design Detail: Use least-privilege DB roles and deny-by-default endpoint behavior.
  - Deliverable: Checked-in implementation and migration artifacts with review notes.
  - Verification Gate: SLO-aligned latency and error metrics stay within pre-set launch envelope.
  - Failure Policy: Disable affected feature behind kill switch and notify operators.
- Step 13.05: Run adversarial tests against common failure and abuse scenarios.
  - Design Detail: Design for graceful degradation instead of binary failure where possible.
  - Deliverable: Operational runbook updates with owner, trigger, and mitigation steps.
  - Verification Gate: Policy checks prove unauthorized actions are denied in all tested paths.
  - Failure Policy: Re-run migration/validation in staging and require signoff before retry.
- Step 13.06: Build admin-safe controls with role checks and confirmation patterns.
  - Design Detail: Ensure all policy branches are traceable in logs with stable reason codes.
  - Deliverable: Automated tests covering happy path and critical failure branches.
  - Verification Gate: Replay and retry tests show no duplicate side effects.
  - Failure Policy: Escalate to incident response if user-facing error budget is threatened.
- Step 13.07: Implement rollback-safe migration and deployment strategy.
  - Design Detail: Make idempotency keys mandatory for retriable write paths.
  - Deliverable: Dashboard panels and alerts tied to SLO and policy thresholds.
  - Verification Gate: Config rollback path executes successfully in staging rehearsal.
  - Failure Policy: Suspend admin writes when audit integrity checks fail.
- Step 13.08: Add user-facing UX states for loading, empty, partial, and error outcomes.
  - Design Detail: Use least-privilege DB roles and deny-by-default endpoint behavior.
  - Deliverable: Audit samples proving admin and config change traceability.
  - Verification Gate: Admin action audit trail is complete and queryable.
  - Failure Policy: Block promotion and open a release blocker until remediation is verified.
- Step 13.09: Benchmark performance and cost envelopes under realistic workload.
  - Design Detail: Design for graceful degradation instead of binary failure where possible.
  - Deliverable: Performance report including p95/p99 latency and cost implications.
  - Verification Gate: All designated tests pass with no open severity-1 defects.
  - Failure Policy: Rollback to last known good behavior via config or function version switch.
- Step 13.10: Establish release gates with objective pass/fail evidence.
  - Design Detail: Ensure all policy branches are traceable in logs with stable reason codes.
  - Deliverable: Checked-in implementation and migration artifacts with review notes.
  - Verification Gate: SLO-aligned latency and error metrics stay within pre-set launch envelope.
  - Failure Policy: Disable affected feature behind kill switch and notify operators.
- Step 13.11: Freeze scope and bind decision ownership for the workstream objective.
  - Design Detail: Make idempotency keys mandatory for retriable write paths.
  - Deliverable: Operational runbook updates with owner, trigger, and mitigation steps.
  - Verification Gate: Policy checks prove unauthorized actions are denied in all tested paths.
  - Failure Policy: Re-run migration/validation in staging and require signoff before retry.
- Step 13.12: Define canonical contracts and reject ambiguity at all boundaries.
  - Design Detail: Use least-privilege DB roles and deny-by-default endpoint behavior.
  - Deliverable: Automated tests covering happy path and critical failure branches.
  - Verification Gate: Replay and retry tests show no duplicate side effects.
  - Failure Policy: Escalate to incident response if user-facing error budget is threatened.
- Step 13.13: Implement deterministic policy evaluation with explicit precedence rules.
  - Design Detail: Design for graceful degradation instead of binary failure where possible.
  - Deliverable: Dashboard panels and alerts tied to SLO and policy thresholds.
  - Verification Gate: Config rollback path executes successfully in staging rehearsal.
  - Failure Policy: Suspend admin writes when audit integrity checks fail.
- Step 13.14: Create immutable audit events for all critical state transitions.
  - Design Detail: Ensure all policy branches are traceable in logs with stable reason codes.
  - Deliverable: Audit samples proving admin and config change traceability.
  - Verification Gate: Admin action audit trail is complete and queryable.
  - Failure Policy: Block promotion and open a release blocker until remediation is verified.

### Workstream 14: Quality Engineering
- Objective: test depth, regression resistance, and release confidence.
- Step 14.01: Create immutable audit events for all critical state transitions.
  - Design Detail: Use row-level locking where arithmetic counters can race under concurrent requests.
  - Deliverable: Performance report including p95/p99 latency and cost implications.
  - Verification Gate: SLO-aligned latency and error metrics stay within pre-set launch envelope.
  - Failure Policy: Re-run migration/validation in staging and require signoff before retry.
- Step 14.02: Add transactional safeguards for concurrent access and retry conditions.
  - Design Detail: Prefer append-only records for accounting and moderation decisions.
  - Deliverable: Checked-in implementation and migration artifacts with review notes.
  - Verification Gate: Policy checks prove unauthorized actions are denied in all tested paths.
  - Failure Policy: Escalate to incident response if user-facing error budget is threatened.
- Step 14.03: Integrate telemetry spans and structured metrics for each critical path.
  - Design Detail: Apply remote-config schema validation before activation.
  - Deliverable: Operational runbook updates with owner, trigger, and mitigation steps.
  - Verification Gate: Replay and retry tests show no duplicate side effects.
  - Failure Policy: Suspend admin writes when audit integrity checks fail.
- Step 14.04: Run adversarial tests against common failure and abuse scenarios.
  - Design Detail: Treat upstream dependencies as unreliable and budget retries strictly.
  - Deliverable: Automated tests covering happy path and critical failure branches.
  - Verification Gate: Config rollback path executes successfully in staging rehearsal.
  - Failure Policy: Block promotion and open a release blocker until remediation is verified.
- Step 14.05: Build admin-safe controls with role checks and confirmation patterns.
  - Design Detail: Use row-level locking where arithmetic counters can race under concurrent requests.
  - Deliverable: Dashboard panels and alerts tied to SLO and policy thresholds.
  - Verification Gate: Admin action audit trail is complete and queryable.
  - Failure Policy: Rollback to last known good behavior via config or function version switch.
- Step 14.06: Implement rollback-safe migration and deployment strategy.
  - Design Detail: Prefer append-only records for accounting and moderation decisions.
  - Deliverable: Audit samples proving admin and config change traceability.
  - Verification Gate: All designated tests pass with no open severity-1 defects.
  - Failure Policy: Disable affected feature behind kill switch and notify operators.
- Step 14.07: Add user-facing UX states for loading, empty, partial, and error outcomes.
  - Design Detail: Apply remote-config schema validation before activation.
  - Deliverable: Performance report including p95/p99 latency and cost implications.
  - Verification Gate: SLO-aligned latency and error metrics stay within pre-set launch envelope.
  - Failure Policy: Re-run migration/validation in staging and require signoff before retry.
- Step 14.08: Benchmark performance and cost envelopes under realistic workload.
  - Design Detail: Treat upstream dependencies as unreliable and budget retries strictly.
  - Deliverable: Checked-in implementation and migration artifacts with review notes.
  - Verification Gate: Policy checks prove unauthorized actions are denied in all tested paths.
  - Failure Policy: Escalate to incident response if user-facing error budget is threatened.
- Step 14.09: Establish release gates with objective pass/fail evidence.
  - Design Detail: Use row-level locking where arithmetic counters can race under concurrent requests.
  - Deliverable: Operational runbook updates with owner, trigger, and mitigation steps.
  - Verification Gate: Replay and retry tests show no duplicate side effects.
  - Failure Policy: Suspend admin writes when audit integrity checks fail.
- Step 14.10: Freeze scope and bind decision ownership for the workstream objective.
  - Design Detail: Prefer append-only records for accounting and moderation decisions.
  - Deliverable: Automated tests covering happy path and critical failure branches.
  - Verification Gate: Config rollback path executes successfully in staging rehearsal.
  - Failure Policy: Block promotion and open a release blocker until remediation is verified.
- Step 14.11: Define canonical contracts and reject ambiguity at all boundaries.
  - Design Detail: Apply remote-config schema validation before activation.
  - Deliverable: Dashboard panels and alerts tied to SLO and policy thresholds.
  - Verification Gate: Admin action audit trail is complete and queryable.
  - Failure Policy: Rollback to last known good behavior via config or function version switch.
- Step 14.12: Implement deterministic policy evaluation with explicit precedence rules.
  - Design Detail: Treat upstream dependencies as unreliable and budget retries strictly.
  - Deliverable: Audit samples proving admin and config change traceability.
  - Verification Gate: All designated tests pass with no open severity-1 defects.
  - Failure Policy: Disable affected feature behind kill switch and notify operators.
- Step 14.13: Create immutable audit events for all critical state transitions.
  - Design Detail: Use row-level locking where arithmetic counters can race under concurrent requests.
  - Deliverable: Performance report including p95/p99 latency and cost implications.
  - Verification Gate: SLO-aligned latency and error metrics stay within pre-set launch envelope.
  - Failure Policy: Re-run migration/validation in staging and require signoff before retry.
- Step 14.14: Add transactional safeguards for concurrent access and retry conditions.
  - Design Detail: Prefer append-only records for accounting and moderation decisions.
  - Deliverable: Checked-in implementation and migration artifacts with review notes.
  - Verification Gate: Policy checks prove unauthorized actions are denied in all tested paths.
  - Failure Policy: Escalate to incident response if user-facing error budget is threatened.

## Rollout Strategy
- Stage 1: internal owner/admin validation with synthetic data.
- Stage 2: 1% user traffic with hard monitor on quota/accounting mismatches.
- Stage 3: 10% rollout for intake and hot-stories read-only surfaces.
- Stage 4: 50% rollout with admin-config write controls enabled.
- Stage 5: 100% rollout after one full weekly curation cycle passes quality gates.

## Open Product Decisions to Lock Before Build
1. Should cache-hit requests consume quota permanently? (default in this spec: yes)
2. Should Pro tier bypass 50/day hard cap or keep same cap with higher quality features?
3. Should voice-generation-on-cache-hit be Pro-only when enabled?
4. What is the moderation policy for sensitive subreddits in curation sources?
5. Should weekly picks be globally identical for all users or partly personalized?
6. Should admin tab remain in production build behind role gate or in separate owner build flavor?
7. Should title search use Reddit native API only or include approved external index providers?

## Final Summary
Part Two keeps the strengths of Part One while adding the exact controls and growth systems you asked for:
- hard 50/day cap
- voice choice with cache-aware override behavior
- weekly 5-pick hot stories via scheduler
- owner/admin control plane
- remote-config-first operations
- frictionless story capture
- broad user-first feature expansion
This spec is designed so your team can execute safely, fast, and with fewer deployment bottlenecks.
