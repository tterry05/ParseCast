# IMP-06: Create GeminiService in Supabase \_shared

## Metadata

- Stage: Improvement Phase
- Epic: Backend Generation Engine Refactor
- Priority: 1
- Story Type: Refactoring
- Status: Completed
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

- [x] `_shared/gemini.ts` is created with a clean API.
- [x] Logic is successfully extracted and exported.
- [x] Multiple Gemini models (1.5 Flash, 2.0 Flash) are supported via config AKA read in from remote config table.

## Implementation Plan (Session)

1. **Create shared Gemini module**
   - Add `supabase/functions/_shared/gemini.ts`.
   - Move Gemini payload types, voice mapping constants, prompt builders, transcript/audio parsing, and Gemini HTTP call functions into this module.
   - Export a typed `GeminiService` API that accepts request context (models, voice config, generation mode, logger, fetch impl) and returns normalized audio payload + transcript.

2. **Keep audio normalization reusable**
   - Move PCM-to-WAV normalization helpers (`wrapPcm16AsWav` / mime parsing) into `_shared/gemini.ts` so Gemini responses are normalized consistently before storage.
   - Keep behavior parity (raw PCM from Gemini still becomes `audio/wav`).

3. **Refactor generate-audio to consume shared service**
   - Update `supabase/functions/generate-audio/index.ts` imports to use `_shared/gemini.ts`.
   - Remove duplicated in-file Gemini-specific functions/types/constants.
   - Replace existing Gemini generation call with the shared `GeminiService` entrypoint while preserving existing error mapping (`upstream-gemini-timeout` and problem responses), cache behavior, auth checks, and model resolution from remote config.

4. **Update and add tests**
   - Add focused unit tests at `test/src/supabase/functions/_shared/gemini.test.ts` for prompt safety markers, voice mapping, response parsing, and PCM normalization.
   - Update `test/src/supabase/functions/generate-audio.security.test.ts` assertions so security checks validate the new shared Gemini source where logic moved.

5. **Validate end-to-end behavior for changed backend surface**
   - Run targeted tests for new `_shared/gemini` and existing generate-audio security checks.
   - Run repository TypeScript validation and backend-relevant test scripts to ensure no regression.
