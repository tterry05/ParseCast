# STILL TODO — Implementation plan

This file turns the free-form TODOs into a concrete, actionable implementation plan for coding agents. Each workstream below has: scope, explicit tasks (numbered), file hints, dependencies, verification steps and a "Definition of Done".

---

## How to use

- Implement tasks in order, mark task status in PR description.
- WHEN FINISHED A TASK, UPDATE THIS FILE TO REFLECT THE CHANGE (e.g., remove completed tasks, update status, add notes).
- Run these checks locally after changes: `npm run --silent typecheck`, `npm test -- --runInBand`, `npm run --silent test:smoke`.

---

## In-progress / high-priority workstreams

### 1) Monetization & entitlement migration (IN PROGRESS)

Scope: replace quota-RPC model with entitlement-first flow; ensure client + server types align.
Files to inspect/edit: `supabase/functions/generate-audio/index.ts`, `supabase/functions/check-entitlement/index.ts`, `supabase/functions/grant-rewarded-generation/index.ts`, `supabase/functions/record-play/index.ts`, `src/types/supabase.ts`, `src/services/parsecast.service.ts`, `test/src/services/parsecast.service.test.ts`.

Tasks:

1. Update `src/types/supabase.ts` (ProfileRow) and regenerate types if used.
2. Update test fixtures (`createProfileRow`) to include new fields (trial_generations_remaining, subscription_credits, credit_balance, is_premium, premium_expires_at, rewarded_grant_count).
3. Refactor `generate-audio` to call `check-entitlement` at entry and return ProblemDetails(402) on denial.
4. Implement/verify `check-entitlement`, `record-play`, `grant-rewarded-generation` edge functions (idempotency, SSV verification for rewarded grants).
5. Remove/guard old quota RPC calls (`reserve_generation*_quota`) and update downstream call sites.

Dependencies: DB migration already applied; coordinate changes with supabase project owner before deploy.
Verification: Typecheck + unit tests pass; edge functions compile; end-to-end smoke generating an episode for a free/premium/rewarded case.
Definition of Done: All checks green; `generate-audio` returns 402 denial shape for entitlement denial; client flows show paywall when appropriate.

---

### 2) Supabase audit & cleanup (IN PROGRESS)

Scope: remove placeholders/fallbacks, drop clearly orphaned DB objects, harden config.
Files: `src/services/supabase/client.ts`, migrations folder, `supabase/functions/*`.
Tasks:

1. Remove FALLBACK\_\* credentials and enforce runtime config guard that throws on missing envs.
2. Create migration scripts to drop confirmed-orphaned tables/RPCs (run only after code changes and review).
3. Remove checked-in `.env` (if present) and add `.env.example`.
   Verification: CI typecheck/tests; confirm no runtime missing-env failures.
   Definition of Done: No fallback usage; migrations reviewed in PR.

---

### 3) Hot-stories deployment & seeder (IN PROGRESS)

Scope: deploy updated `hot-stories-current` function and run seed smoke.
Files/commands: `supabase/functions/hot-stories-current/index.ts`, `scripts/seed-daily-episodes.ts`.
Tasks:

1. Deploy: `npx --yes supabase functions deploy hot-stories-current --no-verify-jwt`.
2. Run a local/seeder smoke and confirm episodes appear in `episodes` and in app library.
   Verification: Seeder completes without 404/model errors; generated audio appears in app.
   Definition of Done: Seeder success; hot-stories function deployed and verified.

---

### 4) Podcast Mode (PLANNED)

Scope: UI + backend support for multi-voice podcast-style episodes; gated by entitlement or one-ad watch.
Files: `app/(tabs)/create.tsx`, `src/features/generation/*`, `src/types/supabase.ts` (episode fields: generation_mode, podcast_host_voice_id, podcast_guest_voice_id), TTS invocation code.
Tasks:

1. Add Podcast Mode UI (create screen): mark as premium and show gating copy.
2. Add generation flow param `generation_mode='podcast'` and host/guest voice options.
3. Use Gemini multi-speaker TTS path (edge function) and store episode fields on success.
4. Implement background creation / user notification on completion (queue/GenerationJobRow).
   Verification: Manual E2E on dev client; generation job persists and episode playable.

---

### 5) Admin migration → ParseCastWeb (IN PROGRESS)

Scope: remove admin surfaced in mobile app; port admin capabilities to ParseCastWeb with role gating.
Tasks:

1. Inventory admin features in mobile app (list components and endpoints used).
2. Implement Next.js admin pages under ParseCastWeb with server-side role check (owner/admin).
3. Remove admin UI from mobile app (safe replacement with pro-like behavior).
   Verification: Admin pages accessible on web only; mobile app no longer shows admin controls.

---

### 6) UI fixes & cleanup (PARALLELizable)

Scope: small-to-medium UI bugs listed in original file; group into related subtasks.
Files (likely): `app/(tabs)/now-playing.tsx` (or player), `app/(tabs)/create.tsx`, `app/(tabs)/index.tsx`, `app/(tabs)/hot-stories.tsx`, global stores under `src/store/`.

Grouped tasks (assign per branch):
A. Now playing state and controls

1. Fix: Now-playing tab returning should rehydrate current player state (do not open fresh episode instance). Check player store selector and navigation push.
2. Remove two bottom-right no-op buttons; remove three-dot menu; remove share buttons.
3. Fix: skip-15s flicker (avoid player reset during seek).

B. Create screen

1. Mark Podcast Mode premium and disallow for non-entitled users (disabled + CTA to watch ad or buy).
2. Remove: search stories and recently saved from create page.
3. Fix anon user quota display: show `3 lifetime generations` for anonymous / new users.

C. Hot stories caching & filtering

1. Implement client-side cache for hot stories (TTL 30 minutes).
2. Move search stories above hot stories and require explicit "Search" button.

D. Sign-in UX

1. Replace stack traces with friendly error message in UI and ensure logs capture stack only on debug.

E. Like feature

1. Add `episode_likes` table or endpoint; implement toggle and add server-side filters to support "most liked" / "trending" windows.

Verification: UI walkthrough checklist + targeted unit tests for components. Done when visual issues fixed and regression tests added.

---

### 7) Tests & CI overhaul (IN PROGRESS)

Scope: prune outdated tests, add tests for new features and regressions; aim: coverage targets in critical areas.
Tasks:

1. Audit `test/` to mark/remove tests that no longer match current behavior.
2. Update fixtures (ProfileRow, EpisodeRow) where schema changed.
3. Add unit tests for: mapProfileRow, generate-audio client flows (happy/denied 402), now-playing state, create screen gated flows, podcast generation flow, hot-stories caching behavior.
4. Add integration/smoke tests: seed run, hot-stories function, edge function compile checks.
5. Update CI scripts to run `npm run --silent typecheck` before tests and include `npm run --silent test:smoke` in pre-merge validation.

Verification: `npm run --silent typecheck` passes; `npm test -- --runInBand` green; maintain target coverage for critical areas (75-90%).

---

## Workstream dependency matrix (short)

- A (Monetization core) must complete Types & Edge refactor before client paywall UI merges.
- B (Supabase cleanup) can run in parallel but migrations must be gated by release window.
- C (Hot-stories deploy) independent; needs supabase deploy access.
- D (Podcast mode) depends on generation job + TTS support (some infra work in A may be reused).
- UI fixes and Tests can largely run in parallel but tests require updated types/fixtures from A.

## Definition of Done (per stream)

- Code builds: `npm run --silent typecheck` — no errors.
- Unit tests: all target tests pass and coverage targets met for that stream.
- Manual verification steps documented in PR description.
- No secrets added to repo; `.env` removed from VCS.

---
