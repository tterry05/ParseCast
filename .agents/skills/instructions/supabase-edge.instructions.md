---
applyTo: "supabase/functions/**/*.ts,supabase/migrations/**/*.sql,src/services/**/*.ts"
---

# Supabase + Edge Function Instructions (ThreadCast)

- Never expose `SUPABASE_SERVICE_ROLE_KEY` or `GEMINI_API_KEY` in client-exposed files.
- Keep edge function flow deterministic:
  1) auth + free-tier quota check
  2) URL normalization + SHA-256 hash
  3) cache lookup in `episodes`
  4) Reddit JSON fetch + extraction
  5) Gemini multimodal audio generation
  6) storage upload to `audio_cache`
  7) DB insert
  8) typed response payload
- Preserve caching behavior: identical canonical URL must map to same hash and episode.
- Write SQL with explicit RLS intent and least-privilege access.
- Ensure all HTTP errors are explicit and actionable (401, 429, 500 paths, etc.).
