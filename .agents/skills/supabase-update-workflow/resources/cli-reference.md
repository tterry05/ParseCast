# Supabase CLI Reference for This Repository

Use these commands from repo root.

## Link project

```bash
npx --yes supabase link --project-ref <PROJECT_REF>
```

## Create migration

```bash
npx --yes supabase migration new <migration_name>
```

## Check migration state

```bash
npx --yes supabase migration list
```

## Apply migrations

```bash
npx --yes supabase db push
```

## Lint database

```bash
npx --yes supabase db lint --linked --level warning --fail-on error
```

## Set/list secrets

```bash
npx --yes supabase secrets set GEMINI_API_KEY=<value> SUPABASE_SERVICE_ROLE_KEY=<value>
npx --yes supabase secrets list
```

## Deploy functions

All functions:

```bash
npm run supabase:deploy:functions
```

Single function:

```bash
npx --yes supabase functions deploy <function_name> --no-verify-jwt
```

## Generate TypeScript types

```bash
npx --yes supabase gen types typescript --linked --schema public --schema storage > src/types/supabase.generated.ts
```

## Verify app typing

```bash
npm run typecheck
```
