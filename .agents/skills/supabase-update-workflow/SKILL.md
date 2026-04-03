---
name: supabase-update-workflow
description: Safely update Supabase in this repo using CLI-first steps for migrations, edge function deployment, and generated types.
license: Internal repository skill
---

# Supabase Update Workflow Skill

Use this skill when work touches Supabase migrations, edge functions, or generated Supabase types.

## Primary Objective

Apply Supabase changes with a safe and repeatable sequence:

1. author/apply migrations
2. lint database
3. deploy edge functions
4. regenerate `src/types/supabase.generated.ts`
5. run project typecheck

## Files in Scope

- `supabase/migrations/**/*.sql`
- `supabase/functions/**/*.ts`
- `src/types/supabase.generated.ts`

## Required Command Flow

Run from repository root in this order:

1. Link project (if not linked)
   - `npx --yes supabase link --project-ref <PROJECT_REF>`
2. Apply migrations
   - `npx --yes supabase db push`
3. Lint
   - `npx --yes supabase db lint --linked --level warning --fail-on error`
4. Deploy functions
   - `npm run supabase:deploy:functions` (includes `--no-verify-jwt`)
5. Regenerate types
   - `npx --yes supabase gen types typescript --linked --schema public --schema storage > src/types/supabase.generated.ts`
6. Validate app typings
   - `npm run typecheck`

## Safety Rules

- Never expose `SUPABASE_SERVICE_ROLE_KEY` or `GEMINI_API_KEY` in client code.
- Keep migrations forward-only.
- Keep SQL object references schema-qualified.
- Use explicit `search_path` for security-definer functions.
- Prefer `security_invoker` for public-facing views.

## Secrets Handling

When secrets are needed, set them via CLI:

- `npx --yes supabase secrets set GEMINI_API_KEY=<value> SUPABASE_SERVICE_ROLE_KEY=<value>`

Do not commit secrets to repository files.

## Common Fix Patterns

- Security definer view lint:
  - `alter view public.<view_name> set (security_invoker = true);`
- Mutable function search_path lint:
  - `alter function public.<signature> set search_path = public;`

## References

- `docs/supabase/QUICKSTART.md`
- `docs/supabase/WORKFLOW.md`
