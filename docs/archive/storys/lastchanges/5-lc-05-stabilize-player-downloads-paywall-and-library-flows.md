# LC-05: Implement same-voice cache-hit refund and library auto-add

## Metadata

- Stage: LastChanges Phase
- Epic: Generation Cache UX and Credits
- Priority: 3
- Story Type: Feature
- Status: Done
- Depends On: LC-04

## User Story

As a listener, I want cache-hit generations to automatically refund consumed credit and add the episode to my library so that duplicate requests feel instant and fair.

## Scope

When generation is requested and a cached episode already exists for the same canonical Reddit URL hash and same voice, return a cache-hit response that includes refund messaging, ensure entitlement credit is refunded if consumed, and add the episode to the requesting user library idempotently. Update mobile flows to show clear user feedback and refresh library/create state accordingly.

## Intended Files

- `supabase/functions/generate-audio/handler.ts`
- `supabase/functions/_shared/entitlement-refund.ts`
- `src/services/parsecast.service.ts`
- `src/features/generation/hooks/useGenerateAudio.ts`
- `src/services/library.service.ts`
- `app/(tabs)/create.tsx`
- `app/(tabs)/library.tsx`
  _(Limit context to these files if possible)_

## Validation Checkpoint

- [x] Cache-hit generation with matching voice returns explicit refund + library-add result payload.
- [x] Library screen reflects auto-added episode without manual refresh.
- [x] `npx jest --runInBand --runTestsByPath test\src\supabase\functions\generate-audio.security.test.ts`
- [x] `npx jest --runInBand --runTestsByPath test\src\features\generation\useGenerateAudio.test.ts`

## Implementation Plan (prepared before edits)

1. Review all intended LC-05 surfaces and confirm which were already implemented by the stalled worker versus what remained incomplete.
2. Keep backend cache-hit refund + idempotent library-add logic intact, then finish missing mobile UX wiring for cache-hit detail feedback and create/library state refresh.
3. Update tests and response typing surfaces so cache-hit metadata (`detail`, `cacheHit.refund`, `cacheHit.libraryAdd`) is validated end-to-end.
4. Run checkpoint tests (plus targeted create flow regression) and verify strict typecheck before marking LC-05 complete.

## Implementation Notes

- Reviewed intended files first:
  - `supabase/functions/generate-audio/handler.ts`
  - `supabase/functions/_shared/entitlement-refund.ts`
  - `src/features/generation/hooks/useGenerateAudio.ts`
  - `src/services/library.service.ts`
  - `app/(tabs)/create.tsx`
  - `app/(tabs)/library.tsx`
- `src/services/parsecast.service.ts` is not present in this repository; the active response contract surface is `src/types/api.ts` with `audioService.submitGenerationJob(...)`.
- Verified backend LC-05 cache-hit behavior was already present and complete:
  - cache-hit responses include structured `cacheHit.detail`, `cacheHit.refund`, and `cacheHit.libraryAdd`.
  - entitlement refunds are resolved via `_shared/entitlement-refund.ts`.
  - user-library auto-add is idempotent via `upsert` on `(user_id, episode_id)`.
- Completed missing mobile UX/state handling in `app/(tabs)/create.tsx`:
  - cache-hit flow now triggers `refreshLibrary()` after receiving cache reuse.
  - cache reuse notice now renders backend-provided detail plus explicit refund/library result messages.
  - "View Library" now clears cache-reuse notice state before navigation.
- Verified existing `library.tsx` focus refresh behavior already satisfies no-manual-refresh requirement (episodes/playlists/downloads reload on focus).

## Validation Evidence

- `npx jest --runInBand --runTestsByPath test\src\supabase\functions\generate-audio.security.test.ts` ✅
- `npx jest --runInBand --runTestsByPath test\src\features\generation\useGenerateAudio.test.ts` ✅
- `npx jest --runInBand --runTestsByPath test\src\app\create-mode-switching.test.tsx` ✅
- `npm run --silent typecheck` ✅

