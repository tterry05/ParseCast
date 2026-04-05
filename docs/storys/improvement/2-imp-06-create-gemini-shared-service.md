# IMP-06: Create GeminiService in Supabase \_shared

## Metadata

- Stage: Improvement Phase
- Epic: Backend Generation Engine Refactor
- Priority: 1
- Story Type: Refactoring
- Status: Pending
- Depends On: none

## User Story

As a backend developer, I want to centralize all Gemini AI interaction logic into a shared module to prevent code duplication and improve testability.

## Scope

- Create `supabase/functions/_shared/gemini.ts`.
- Extract Gemini-specific logic from `generate-audio/index.ts`:
  - `callGeminiTranscript`
  - `callGeminiAudio`
  - Prompt builders (`buildGeminiNarrationTranscriptPrompt`, etc.)
  - Voice mapping (`VOICE_ID_TO_GEMINI_VOICE`)
  - Response parsing and error handling.
- Ensure the service is configurable via environment variables (API Key, model IDs).

## Acceptance Criteria

- [ ] `_shared/gemini.ts` is created with a clean API.
- [ ] Logic is successfully extracted and exported.
- [ ] Multiple Gemini models (1.5 Flash, 2.0 Flash) are supported via config AKA read in from remote config table.
