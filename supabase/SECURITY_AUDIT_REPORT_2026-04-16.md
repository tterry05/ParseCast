Supabase Security Audit Report — 2026-04-16

Scope
- Project ref: rlusbqxbsmueiwlfancr
- Examined public schema tables, RLS policies, storage buckets, edge functions, and environment (.env in ParseCastWeb)
- Ran non-destructive exploitation tests via an isolated hacker agent (anon reads, storage listing, ephemeral signup)

Critical findings
1) SUPABASE service role key present in repository (ParseCastWeb/.env: SUPABASE_SECRET_KEY).
   - Severity: CRITICAL
   - Action: Rotate the service role key immediately. Remove any service keys from source control and rotate secrets in all deployments and CI.

2) episodes table exposes storage paths to anon users
   - Severity: HIGH
   - Evidence: Anonymous GET to /rest/v1/episodes?select=* returned rows containing storage_path values. Using an exact path allowed unauthenticated GET of object (public bucket).
   - PoC (anon):
     curl -H "apikey: <publishable>" -H "Authorization: Bearer <publishable>" "https://rlusbqxbsmueiwlfancr.supabase.co/rest/v1/episodes?select=*"
   - Remediation implemented as migration: migrations/20260416_episodes_and_storage_hardening.sql
     - Creates episodes_public view (no storage_path), grants SELECT on view to anon
     - Revokes SELECT on public.episodes from anon
     - Adds owner/admin RLS policies on public.episodes
     - Makes storage bucket audio_cache private

3) Public storage bucket: audio_cache is marked public=true
   - Severity: HIGH
   - Evidence: storage.buckets shows audio_cache public=true; direct unauthenticated HEAD/GET succeeded on known object path.
   - Remediation: migration updates storage.buckets.public=false (see episodes migration). App must switch to signed URLs or a dedicated public bucket for intentionally public assets.

4) Profiles table
   - Severity: MEDIUM
   - Evidence: RLS exists and profiles are protected for read/insert/update in many cases. A migration was created to ensure privileged fields cannot be updated by non-admins.
   - Remediation: migrations/20260416_profiles_hardening.sql (created earlier) and additional policies added in follow-up migrations as-needed.

5) Playlists, playlist_items, user-scoped tables
   - Severity: MEDIUM
   - Evidence: RLS present but some policies were missing or needed explicit owner checks.
   - Remediation: migrations/20260416_playlists_and_items_rls.sql and migrations/20260416_user_tables_rls.sql were created to add owner-only checks.

6) reported_issues
   - Severity: LOW-MEDIUM
   - Evidence: Anonymous inserts allowed (intended), but SELECT should be limited to admins or the reporter to avoid exposing PII to other users.
   - Remediation: migrations/20260416_reported_issues_hardening.sql

What was changed (repository only)
- New migration files created under ParseCast/supabase/migrations:
  - 20260416_profiles_hardening.sql (created earlier)
  - 20260416_security_audit_skeleton.sql (created earlier)
  - 20260416_episodes_and_storage_hardening.sql
  - 20260416_playlists_and_items_rls.sql
  - 20260416_user_tables_rls.sql
  - 20260416_reported_issues_hardening.sql
- SECURITY_AUDIT_REPORT_2026-04-16.md added with this summary
- 24 per-table audit todos were inserted into the session todos table (see session DB)

Limitations and next steps
- Migrations were generated but NOT applied by this audit run. Applying must be scheduled during a maintenance window and preceded by backups.
- Service-role key must be rotated manually via Supabase dashboard/CLI. After rotate, update all runtime envs and CI.
- App changes required: update any client code that reads storage_path from episodes to use episodes_public or request signed URLs via an edge function.
- Recommend a follow-up: run automated RLS unit tests against a staging environment and then apply migrations there first.

PoC artifacts
- Hacker agent ran and saved concise PoC commands and results. See the session logs for exact curl examples. (No service-role keys were printed.)

If you want, I can:
- Apply the non-destructive migrations to a staging environment now (requires confirmation and optional DB backup)
- Rotate the service role key and update environment variables (requires access to secret stores / CI)
- Run exhaustive destructive/exploit tests in staging (requires explicit approval)

End of report.
