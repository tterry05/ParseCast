# ThreadCast Repository Instructions

## Project Goal
Build a production-ready Expo React Native app that converts Reddit post URLs into AI-narrated podcast-style audio stories using a cache-first Supabase backend and Gemini audio generation.

## Required Technology Stack (Do Not Drift)
- Expo SDK 51+ with Expo Router.
- TypeScript strict mode across app and edge code.
- Zustand for state slices (`audioSlice`, `userSlice`).
- `expo-av` for playback (including background audio behavior).
- Supabase (Postgres + RLS + Edge Functions + Storage).
- Gemini API for single-call rewrite + audio generation (`responseModalities: ["AUDIO"]`).
- RevenueCat + AdMob for monetization.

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
- Verify strict TypeScript passes before finishing.
- Validate auth boundaries, RLS assumptions, and cache-hit behavior.
- Keep changes modular and localized to the relevant phase.

## Skills in This Repository
- Use `/threadcast-implementation` for feature implementation aligned to the product spec.
- Use `/frontend-design` when building or restyling web/mobile UI surfaces.
- Use `/supabase-update-workflow` for CLI-first Supabase migrations, edge function deployment, and generated type updates.
- Use `/mobile-mcp-workflow` for deterministic iOS/Android automation, mobile UI validation, and smoke checks using `@mobilenext/mobile-mcp`.
