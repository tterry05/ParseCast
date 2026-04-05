# IMP-01: Extract AudioService from ParsecastService

## Metadata
- Stage: Improvement Phase
- Epic: Frontend Service Decomposition
- Priority: 1
- Story Type: Refactoring
- Status: Pending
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
- [ ] `AudioService` is created with a clean, well-defined interface.
- [ ] Audio-related methods are removed from `ParsecastService`.
- [ ] Application compiles and audio generation/playback/hot stories work as expected.
- [ ] Unit tests for the moved methods are updated/added.
