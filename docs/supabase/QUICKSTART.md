# Supabase Update Quickstart

Use this when you need to ship schema, function, and generated type updates safely.

## Prerequisites

- Supabase CLI installed (or use `npx --yes supabase ...`)
- Project linked to the correct Supabase project
- Access to required secrets (`GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`)

## 1) Confirm you are in the project root

```bash
pwd
```

You should see the repository root containing `supabase/`.

## 2) Link the repository to the target project

```bash
npx --yes supabase link --project-ref <PROJECT_REF>
```

## 3) Create a new migration (if needed)

```bash
npx --yes supabase migration new <descriptive_name>
```

Add SQL to the generated file in `supabase/migrations/`.

## 4) Apply migrations to remote

```bash
npx --yes supabase db push
```

## 5) Run database lint checks

```bash
npx --yes supabase db lint --linked --level warning --fail-on error
```

## 6) Set or update required edge secrets

```bash
npx --yes supabase secrets set GEMINI_API_KEY=<value> SUPABASE_SERVICE_ROLE_KEY=<value>
```

## 7) Deploy edge functions

Preferred (repo script):

```bash
npm run supabase:deploy:functions
```

This script deploys with `--no-verify-jwt` because JWT validation is enforced inside each function (`requireAuthContext`) and gateway-level JWT verification currently rejects anonymous auth tokens for this project.

Or deploy one function:

```bash
npx --yes supabase functions deploy generate-audio --no-verify-jwt
```

## 8) Regenerate Supabase types

```bash
npx --yes supabase gen types typescript --linked --schema public --schema storage > src/types/supabase.generated.ts
```

## 9) Validate app typing

```bash
npm run typecheck
```

## 10) Commit

Commit all related artifacts together:

- `supabase/migrations/*.sql`
- `supabase/functions/**/index.ts` (if changed)
- `src/types/supabase.generated.ts`

## Release checklist

- `supabase db push` succeeded
- `supabase db lint` has no errors
- function deployment succeeded
- `src/types/supabase.generated.ts` regenerated
- `npm run typecheck` passes
