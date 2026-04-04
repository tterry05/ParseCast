# Agent 3 Plan: Generation Backend & Truncation Bugs

This plan addresses backend issues related to AI generation, truncation, and matching edge functions.

## Tasks:
1. **Function Not Found Error:** 
   - File: `src/services/parsecast.service.ts`, `scripts/seed-daily-episodes.ts`, and `supabase/functions/`
   - Action: Fix the "requested function was not found" error when generating audio. Verify the edge function names being invoked match what is actually deployed/available.
2. **Point of View (POV) Bug:** 
   - File: The text processing Edge Function (e.g., `supabase/functions/generate-audio` or similar) and `scripts/seed-daily-episodes.ts`
   - Action: Update the AI prompt for text transformation so that the transcription strictly preserves the first-person POV of the original Reddit post (e.g., it must say "I like dogs", not "they like dogs").
3. **Truncation Issue (Word/Token limits):** 
   - File: Edge function handling LLM summarization/processing and TTS, plus `scripts/seed-daily-episodes.ts`
   - Action: Fix the token limit/truncation bug. Long posts (e.g., 3600 words) currently result in only ~1155 output tokens and 250s of audio. Ensure chunking or max token settings allow the full post to be processed and spoken.
