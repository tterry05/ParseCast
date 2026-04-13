# Supabase Update Workflow (Migrations, Functions, and Types)

This guide defines the standard ParseCast workflow for updating Supabase schema and edge runtime safely.

## Scope

Use this workflow when changes touch one or more of:

- `supabase/migrations/*.sql`
- `supabase/functions/**`
- `src/types/supabase.generated.ts`

## Repository conventions

- Keep migrations forward-only and additive where possible.
- Prefer one migration per logical change set.
- Keep edge function contracts typed and explicit.
- Never place `SUPABASE_SERVICE_ROLE_KEY` or `GEMINI_API_KEY` in client code.

## Step 1: Inspect current state

Review existing migrations and functions before changing anything:

```bash
ls supabase/migrations
ls supabase/functions
```

## Step 2: Create and author migration

Create a timestamped migration:

```bash
npx --yes supabase migration new <change_name>
```

Author SQL in the new file with these rules:

- schema-qualified objects (`public.table_name`)
- explicit grants and RLS intent
- deterministic function behavior (explicit `search_path` where applicable)

## Step 3: Apply migration to linked project

```bash
npx --yes supabase db push
```

If migration order diverged, inspect first:

```bash
npx --yes supabase migration list
```

## Step 4: Lint database

Use lint to catch security/perf issues:

```bash
npx --yes supabase db lint --linked --level warning --fail-on error
```

Address any ERROR-level finding before proceeding.

## Step 5: Update secrets for edge functions (if needed)

Set secrets server-side only:

```bash
npx --yes supabase secrets set GEMINI_API_KEY=<value> SUPABASE_SERVICE_ROLE_KEY=<value>
```

Verify secret names:

```bash
npx --yes supabase secrets list
```

## Step 6: Deploy edge functions

Deploy all project functions using the repo script:

```bash
npm run supabase:deploy:functions
```

The repo deploy script applies `--no-verify-jwt` to each function deploy. This is intentional: auth is validated by shared function middleware (`requireAuthContext`) and prevents gateway-level anonymous JWT rejections.

Or deploy only targeted functions:

```bash
npx --yes supabase functions deploy <function_name> --no-verify-jwt
```

## Step 7: Regenerate and verify types

Regenerate types from linked project:

```bash
npx --yes supabase gen types typescript --linked --schema public --schema storage > src/types/supabase.generated.ts
```

Then run:

```bash
npm run typecheck
```

## Step 8: Sanity checks before PR

- Migration SQL contains only intended changes.
- Function deploy output has no failures.
- Generated file does not include accidental prompt text.
- Typecheck reflects expected baseline.
- If model controls changed, verify `app_control_config` includes `gemini_text_model` and `gemini_tts_model`.

## Common command bundle

Run this sequence from repo root:

```bash
npx --yes supabase db push && npx --yes supabase db lint --linked --level warning --fail-on error && npm run supabase:deploy:functions && npx --yes supabase gen types typescript --linked --schema public --schema storage > src/types/supabase.generated.ts && npm run typecheck
```

## Troubleshooting

### Lint reports `security_definer_view`

Use:

```sql
alter view public.<view_name> set (security_invoker = true);
```

### Lint reports `function_search_path_mutable`

Use:

```sql
alter function public.<function_signature> set search_path = public;
```

### Generated types include unexpected text

Ensure commands are run with `npx --yes supabase ...` so no interactive install prompt text is piped into `src/types/supabase.generated.ts`.

## Deterministic non-config data wipe

When test automation needs a clean data state without dropping schema objects, run:

```bash
npm run supabase:wipe:non-config-data -- --dry-run
npm run supabase:wipe:non-config-data -- --confirm
```

This workflow uses SQL functions in migrations to:

- preserve `public.app_control_config` (runtime defaults)
- null `app_control_config.updated_by` before removing rows from `public.profiles`
- clear all other non-extension `public` tables in one transactional TRUNCATE pass
- verify that post-wipe row counts are zero for non-config tables

The wipe transaction is committed server-side inside the SQL function. The Node
script runs post-wipe assertions after that commit to surface anomalies, but it
does not roll back an already applied wipe.

## Deterministic audio storage wipe

When test automation needs a clean media baseline, wipe only generated audio
objects in the active audio bucket:

```bash
npm run supabase:wipe:audio-storage-bucket -- --dry-run
npm run supabase:wipe:audio-storage-bucket -- --confirm
```

This workflow uses `scripts/wipe-audio-storage-bucket.ts` to:

- resolve the Supabase URL from `EXPO_PUBLIC_SUPABASE_URL`, `SUPABASE_URL`, or
  `SUPABASE_PROJECT_URL`
- resolve the active bucket from `app_control_config.storage_bucket`,
  `AUDIO_WIPE_STORAGE_BUCKET`, or `--bucket`
- target generated prefixes (`hot` by default, `AUDIO_WIPE_PREFIXES`, plus
  prefixes inferred from `episodes.storage_path`)
- delete only generated audio files (`.mp3`, `.wav`, `.ogg`) in controlled
  batches
- verify no audio objects remain in the target prefixes
- verify non-audio objects present before the wipe were not removed
- run a post-wipe upload/download probe so new audio object writes still work

Optional scope overrides:

```bash
npm run supabase:wipe:audio-storage-bucket -- --dry-run --bucket audio_cache --prefix hot
```

After the wipe, run one fresh generation and playback cycle in the app to
confirm end-to-end behavior against newly generated audio.
