# ParseCast Mobile Agent Instructions

## Scope
- This repository is the Expo/React Native mobile app only.
- Treat the repository root as the scope boundary for this app and keep changes within app-owned files (`app/`, `src/`, `supabase/`, `test/`, and related root config).

## Architecture anchors
- Expo Router routes live in `app/`.
- Shared business logic and services live in `src/`.
- Supabase SQL/functions live in `supabase/`.
- Tests live in `test/src/` and should mirror changed behavior.

## Implementation rules
- Reuse existing service and store patterns (`src/services/*`, `src/store/*`) before adding new abstractions.
- Prefer theme/ui tokens from shared UI modules over ad-hoc style values.
- Keep type safety strict; avoid `any` and broad error swallowing.
- When changing entitlement, profile, or quota behavior, update both runtime logic and tests together.

## Validation commands
- Install deps: `npm install`
- Typecheck: `npm run typecheck`
- Unit tests: `npm test -- --runInBand --watchAll=false`
- Smoke test: `npm run test:smoke`

## PR expectations
- Keep PRs story-scoped and small.
- Wait for GitHub Copilot PR review, address actionable comments, and push updates before merge.
