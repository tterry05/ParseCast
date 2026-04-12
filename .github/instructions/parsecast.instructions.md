# ParseCast Mobile Agent Instructions

## Scope
- This repository is the Expo/React Native mobile app only.
- Treat the repository root as the scope boundary for this app and keep changes within app-owned files (`app/`, `src/`, `supabase/`, `test/`, and related root config).

## Technical Stack & Architecture
- **Framework:** Expo (React Native), React.
- **Routing:** Expo Router (File-based routing). Routes are located in the `app/` directory (e.g., `app/(tabs)`, `app/(modals)`).
- **State Management:** Zustand. Global state is divided into slices in `src/store/` (e.g., `audioSlice.ts`, `systemSlice.ts`, `userSlice.ts`).
- **Backend Services:** Supabase for database, authentication, and edge functions. Service calls are abstracted in `src/services/` (e.g., `supabase/`, `edge-function.service.ts`).
- **Monetization & Ads:** RevenueCat (`react-native-purchases`) for subscriptions/paywalls and Google Mobile Ads (`react-native-google-mobile-ads`).
- **Audio & Media:** `expo-audio` for playback, with audio logic managed in `src/services/audio.service.ts` and `src/store/audioSlice.ts`.

## Directory Structure
- `app/`: Expo Router screens and layouts.
- `src/components/`: Shared UI components and layout wrappers.
- `src/config/`: Runtime configuration and client feature toggles.
- `src/features/`: Domain-specific modular logic (e.g., `auth`, `player`, `generation`, `monetization`, `downloads`).
- `src/hooks/`: Reusable custom React hooks.
- `src/services/`: API integrations, Supabase clients, and core business logic.
- `src/store/`: Zustand state management slices.
- `src/theme/`: Design system tokens (colors, spacing, UI constants).
- `src/types/`: Global TypeScript interfaces and Supabase generated types.
- `src/utils/`: Helper functions (formatting, validation, logging).
- `supabase/`: Edge functions, database migrations, and testing scripts.
- `test/`: Jest configuration, test environments, and mocks.

## Implementation Rules
- Reuse existing service and store patterns before adding new abstractions. Follow the established Zustand slice pattern for global state.
- Prefer theme/ui tokens (`src/theme/*`) over hardcoded or ad-hoc style values.
- Keep type safety strict; avoid `any`, properly type API responses using `src/types/supabase.generated.ts`, and do not silently swallow errors.
- When changing entitlement, profile, or quota behavior, update both runtime logic and corresponding tests.
- For new features, encapsulate logic within a new or existing module in `src/features/` to maintain clean separation of concerns.

## Validation Commands
- Install deps: `npm install`
- Typecheck: `npm run typecheck`
- Unit tests: `npm test -- --runInBand --watchAll=false`
- Smoke test: `npm run test:smoke`

## PR Expectations
- Keep PRs story-scoped and small.
- Wait for GitHub Copilot PR review, address actionable comments, and push updates before merge.
