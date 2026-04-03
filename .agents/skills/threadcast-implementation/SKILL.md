---
name: threadcast-implementation
description: Implement ThreadCast using the repository product spec. Use this for Expo React Native scaffolding, Supabase schema and edge functions, Gemini audio pipeline integration, caching logic, and phase-gated delivery with required human pause points.
license: Internal repository skill
---

# ThreadCast Implementation Skill

Use this skill when asked to build or extend ThreadCast features described in `spec.txt`.

## Primary Objective
Deliver production-grade, strict-TypeScript implementation of ThreadCast: Reddit URL in -> cache-aware Supabase pipeline -> Gemini-generated narrated audio -> mobile playback and library UX.

## Required Stack
- Expo SDK 55, Expo Router, TypeScript strict mode
- Zustand
- `expo-audio`
- Supabase (`@supabase/supabase-js`, Postgres, Storage, Edge Functions)
- Gemini API (single-call rewrite + audio output)
- RevenueCat + AdMob

Do not substitute this stack without explicit user approval.

## Implementation Algorithm
1. Read `spec.txt` and map requested work to the nearest phase.
2. Keep architecture aligned with:
   - `app/` (router pages/layout)
   - `src/components`, `src/features`, `src/store`, `src/services`, `src/types`, `src/utils`
   - `supabase/migrations`, `supabase/functions/generate-audio`
3. Enforce strict types and explicit interfaces across:
   - Edge request/response payloads
   - Supabase row shapes
   - Zustand slices and actions
   - API service boundaries
4. Preserve cache-first semantics:
   - Normalize Reddit URL
   - SHA-256 hash
   - check `episodes.reddit_url_hash`
   - return cached audio when present
5. Keep secrets server-only:
   - Client: `EXPO_PUBLIC_*` only
   - Edge env: `GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`

## Edge Function Contract (generate-audio)
Request:
```json
{ "redditUrl": "https://www.reddit.com/r/...", "voiceId": "Puck" }
```

Execution order:
1. Verify JWT and free-tier usage constraints.
2. Canonicalize URL and hash.
3. Cache lookup in `episodes`.
4. Fetch Reddit `.json`.
5. Call Gemini with `responseModalities: ["AUDIO"]` and selected voice.
6. Upload decoded audio to `audio_cache/{hash}.{ext}`.
7. Insert episode record.
8. Return typed success payload.

## Pause-Point Protocol (Mandatory)
Stop and request human input at these gates:
- **Pause Point 1:** after initialization; request Supabase URL + anon key.
- **Pause Point 2:** after writing SQL/edge logic; request SQL execution confirmation + edge secrets configuration.
- **Pause Point 3:** after app architecture completion; request RevenueCat/AdMob IDs for final configuration.

Never invent or hardcode secrets to continue.

## MCP and Tooling Guidance
Before coding, review `resources/mcp-preflight.md` for recommended MCP tools and order of use.

## Quality Bar
- No `any`.
- Explicit error surfaces for auth, quota, Reddit fetch, Gemini generation, and storage failures.
- Respect RLS assumptions and least-privilege operations.
- Validate with existing repo scripts only (lint/typecheck/test/build where available).
