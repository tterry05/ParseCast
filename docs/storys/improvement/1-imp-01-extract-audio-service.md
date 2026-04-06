# IMP-01: Extract AudioService from ParsecastService

## Metadata
- Stage: Improvement Phase
- Epic: Frontend Service Decomposition
- Priority: 1
- Story Type: Refactoring
- Status: Completed
- Depends On: none

## User Story
As a developer, I want to move audio-related logic from the monolithic `ParsecastService` into a dedicated `AudioService` to improve maintainability and reduce the surface area of our service modules.

## Scope
- Create `src/services/audio.service.ts`.
- Move the following methods from `parsecast.service.ts`:
  - `generateAudio`
  - `getHotStories`
  - `recordPlay`
  - `toggleEpisodeLike`
  - `getEpisodeById`
  - All related audio/episode types and helper functions.
- Update all callers (components, hooks, store) to use the new `audioService`.

## Acceptance Criteria
- [x] `AudioService` is created with a clean, well-defined interface.
- [x] Audio-related methods are removed from `ParsecastService`.
- [x] Application compiles and audio generation/playback/hot stories work as expected.
- [x] Unit tests for the moved methods are updated/added.

## Implementation Plan (Code-Level)
1. Create `src/services/audio.service.ts` and move the audio-domain surface from `parsecast.service.ts` into it:
   - `IAudioService`, `AudioService`, `audioService` singleton
   - `mapEpisodeRow` + `getSupportedVoices`
   - Audio-focused helper types/functions (Reddit fetch/canonicalization helpers, payload normalization/parsing helpers used by the moved methods).
2. Update `src/services/parsecast.service.ts` to keep non-audio domains intact:
   - Remove moved audio interfaces/helpers/class exports.
   - Keep profile/bootstrap/auth/library behavior unchanged.
   - Import `mapEpisodeRow` from the new audio service for library episode mapping to avoid behavior drift.
3. Update audio-related imports/exports only:
   - Add `audio.service.ts` re-export in `src/services/index.ts`.
   - Update direct `mapEpisodeRow` imports (e.g., downloads service) to the new file.
   - Leave non-audio callers/domains untouched.
4. Update tests for extraction compatibility:
   - Keep existing audio behavior assertions, but point audio imports to `src/services/audio.service.ts`.
   - Keep profile assertions importing from `parsecast.service.ts` to prove non-audio domains remain stable.
5. Verify with existing repo commands:
   - `npm run --silent typecheck`
   - `npx jest --runInBand --runTestsByPath test\src\services\parsecast.service.test.ts`
   - Additional affected targeted tests if imports or runtime wiring require it.
