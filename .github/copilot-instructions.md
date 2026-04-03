# ThreadCast Repository Instructions

## Project Goal
Build a production-ready Expo React Native app that converts Reddit post URLs into AI-narrated podcast-style audio stories using a cache-first Supabase backend and Gemini audio generation.

## Required Technology Stack (Do Not Drift)
- Expo SDK 55 with Expo Router.
- TypeScript strict mode across app and edge code.
- Zustand for state slices (`audioSlice`, `userSlice`).
- `expo-audio` for playback (including background audio behavior).
- Supabase (Postgres + RLS + Edge Functions + Storage).
- Gemini API for story rewrite + audio generation via edge functions.
- RevenueCat + AdMob for monetization.

## Build, Typecheck, and Test Commands
- Start dev server: `npm run start`
- TypeScript validation: `npm run --silent typecheck`
- Full test suite: `npm test -- --runInBand`
- Smoke test: `npm run --silent test:smoke`
- Single test file: `npx jest --runInBand --runTestsByPath test\src\<path-to-test>.test.ts`

## High-Level Architecture
- `app/**` (Expo Router routes) handles screen composition and navigation orchestration.
- `src/features/**` contains feature logic (bootstrap, generation, player, library, auth).
- `src/services/**` encapsulates API/Supabase/monetization/captcha integrations with typed boundaries.
- Global state is composed in `src/store/index.ts` from `createAudioSlice` + `createUserSlice`.
- Bootstrap flow (`src/features/bootstrap/hooks/useBootstrap.ts`) is the startup gate for session restore, captcha handling, user-facing startup errors, and client-config safety toggles.

## Non-Negotiable Engineering Rules
- No `any`; use explicit interfaces for API contracts, store slices, and function boundaries.
- Follow feature-sliced architecture from `spec.txt`.
- Do not introduce off-spec frameworks/libraries unless the user explicitly approves.
- Do not place server secrets in client code. Service role and Gemini keys stay server-side only.
- Preserve and enforce cache semantics: canonicalize URL -> SHA-256 hash -> reuse cached episode when present.

## Required Delivery Flow
Follow the phases in `spec.txt` sequentially. Do not skip pause gates.

1. Phase 1: scaffold app + structure + deps.
2. **Pause Point 1**: stop and request Supabase URL/anon key before Phase 2.
3. Phase 2: migrations + edge function pipeline.
4. **Pause Point 2**: stop and request execution of SQL + edge secrets.
5. Phase 3: auth + state + services.
6. Phase 4: UI/navigation/player/library/settings.
7. Phase 5: monetization/polish.
8. **Pause Point 3**: stop and request RevenueCat/AdMob IDs before final release checks.

## Backend Invariants
- `episodes.reddit_url_hash` is unique and drives cache hits.
- `episodes` is public-read, service-write.
- `user_library` access is strictly `auth.uid() = user_id`.
- Edge function execution order is fixed: auth/rate-limit -> hash -> cache -> Reddit fetch -> Gemini audio -> storage -> DB insert -> response.

## Validation Expectations
- Run only existing project scripts for lint/build/typecheck/test; do not invent tooling.
- Verify strict TypeScript passes before finishing (`npm run --silent typecheck`).
- Validate auth boundaries, RLS assumptions, and cache-hit behavior.
- Keep changes modular and localized to the relevant phase.

## Skills in This Repository
- Use `/threadcast-implementation` for feature implementation aligned to the product spec.
- Use `/catchup` to recover interrupted sessions and continue unresolved work deterministically.
- Use `/frontend-design` when building or restyling web/mobile UI surfaces.
- Use `/supabase-update-workflow` for CLI-first Supabase migrations, edge function deployment, and generated type updates.
- Use `/mobile-mcp-workflow` for deterministic iOS/Android automation, mobile UI validation, and smoke checks using `@mobilenext/mobile-mcp`.

## Session-Learned Execution Guardrails
Based on recurring ParseCast/PostCast session friction, follow these defaults in this repository.

1. **Confirm repo identity and scope before git changes**
   - Run `git remote get-url origin` and `git rev-parse --show-toplevel` before any remote/path update.
   - If values mix `PostCast` and `ParseCast`, pause and ask before changing remotes, repository names, or folder naming.
   - If a request is web-only/mobile-only (or cross-folder), restate scope and only edit inside the confirmed target repo/folder.
   - Before any commit/push, re-run `git rev-parse --show-toplevel` and confirm it matches the scoped repo (ParseCast vs ParseCastWeb).

2. **Run env matrix preflight for startup/build failures**
   - Before fixing `unable to initialize` or EAS env-related APK issues, verify:
     - local required keys: `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`
     - captcha-related key when enabled: `EXPO_PUBLIC_HCAPTCHA_SITE_KEY` (and `EXPO_PUBLIC_HCAPTCHA_BASE_URL` if used)
     - web/admin keys when working in ParseCastWeb: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_HCAPTCHA_SITE_KEY`
     - Supabase Auth captcha secret is configured server-side; site key alone is not sufficient
     - EAS profile env for the profile being built (`preview` or `production`)
   - If variables are missing or mapped to the wrong profile, report the exact mismatch before code edits.

3. **Use current test placement conventions**
   - Keep tests under `test/src/**` and mocks under `test/mocks/**`.
   - For focused debugging, run one file with `npx jest --runInBand --runTestsByPath test\src\<path-to-test>.test.ts`.
   - If test layout changes, update `jest.config.cjs`, `tsconfig.json`, and related npm scripts in the same change.

4. **Triage Fleet/log-heavy bug reports deterministically**
   - Prioritize the first actionable runtime error/stack frame; treat warnings/deprecations as secondary unless explicitly requested.
   - Respond in this order: root cause -> minimal patch -> targeted verification command.
   - Add regression checks for the exact path that failed (for example auth CTAs and voice preview stop behavior) before declaring complete.

5. **Guard auth CTA navigation regressions**
   - After touching home/library/account routing, verify `Sign in` and `Create account` CTAs resolve to `/(tabs)/account` from both Home and Library empty states.
   - Treat this as a blocking gate: verify CTA controls are visible/tappable (not hidden by tab config) before finalizing.
   - Include a quick verification note using app behavior or `navigation.tap` logs with expected target route.

6. **Checkpoint multi-objective prompts**
   - For prompts with multiple goals (`first`, `then`, `also`), create a numbered execution checklist before coding.
   - After each objective, report done/pending status plus validation results.
   - If the user replies with `continue`, resume from the next pending checklist item explicitly instead of restarting analysis.

7. **Keep audio stack aligned with current code**
   - Use `expo-audio` for playback/preview flows; do not reintroduce `expo-av` unless explicitly requested.
   - When changing preview behavior, confirm stop/play state cannot overlap multiple preview streams.

8. **Keep Copilot setup aligned with active repo patterns**
   - Prefer repository-local skills (`.github/skills/*`) for ParseCast-specific flows before generic skills.
   - Remove or disable local skills that do not map to active repo patterns (for example Expo API routes, Expo DOM, or Tailwind setup skills when those surfaces are not in use).
   - Keep skill docs in sync with `package.json` stack (Expo SDK, audio library, and test/typecheck commands).
