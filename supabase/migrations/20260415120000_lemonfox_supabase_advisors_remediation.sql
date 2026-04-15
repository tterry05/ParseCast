-- Lemonfox Supabase advisor remediation
-- Fixes security and performance advisors identified in baseline:
-- 1. public_bucket_allows_listing: audio_cache bucket policy
-- 2. auth_leaked_password_protection: documented as managed via Auth dashboard
-- 3. auth_rls_initplan: multiple RLS policies with repeated auth.uid() calls

-- Remediation 1: Fix audio_cache storage policy to prevent broad object listing
-- The current policy allows clients to list all objects in the bucket (SELECT on storage.objects)
-- Per Supabase advisory best practice (lint 0025_public_bucket_allows_listing):
-- Public buckets already allow direct object URL access and do NOT need a SELECT policy for object listing.
-- This only exposes more information than intended.
-- Solution: Remove the unnecessary SELECT policy. Direct object URLs will continue to work.

drop policy if exists "audio_cache_public_read" on storage.objects;

-- Remediation 2: Auth leaked password protection
-- This setting is managed at the Supabase Auth dashboard level, not via migrations.
-- Documented action: Enable "Leaked Password Protection" in Auth settings.
-- Status: Mark as operationally managed - operator must enable via dashboard.
-- See: https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection

-- Remediation 3: Fix auth_rls_initplan warnings by optimizing repeated auth.uid() calls
-- The issue: RLS predicates may call auth.uid() or is_admin_user() multiple times, causing initplans
-- Solution: Wrap single auth.uid() calls in SELECT subqueries to minimize repeated invocations
-- Explicitly targeted tables per TASK notes: episodes, profiles, app_control_config, episode_likes, admin_audit_log, playlists, playlist_items

-- Fix episodes_public_read policy (flagged as initplan candidate)
drop policy if exists "episodes_public_read" on public.episodes;
create policy "episodes_public_read"
  on public.episodes
  for select
  to anon, authenticated
  using (
    is_public = true
    or (
      coalesce((select (auth.jwt() ->> 'is_anonymous')::boolean), false) is false
      and (select auth.uid()) = user_id
    )
    or (select public.is_admin_user())
  );

-- Fix profiles_update_own_non_privileged policy - avoid repeated auth.uid() lookups
drop policy if exists "profiles_update_own_non_privileged" on public.profiles;
create policy "profiles_update_own_non_privileged"
  on public.profiles
  for update
  to authenticated
  using (
    coalesce((select (auth.jwt() ->> 'is_anonymous')::boolean), false) is false
    and (select auth.uid()) = id
  )
  with check (
    coalesce((select (auth.jwt() ->> 'is_anonymous')::boolean), false) is false
    and (select auth.uid()) = id
    and role = (select p.role from public.profiles p where p.id = (select auth.uid()))
    and plan_tier = (select p.plan_tier from public.profiles p where p.id = (select auth.uid()))
    and daily_count = (select p.daily_count from public.profiles p where p.id = (select auth.uid()))
    and daily_limit = (select p.daily_limit from public.profiles p where p.id = (select auth.uid()))
    and last_reset_at = (select p.last_reset_at from public.profiles p where p.id = (select auth.uid()))
    and daily_chars_used = (select p.daily_chars_used from public.profiles p where p.id = (select auth.uid()))
    and daily_char_limit = (select p.daily_char_limit from public.profiles p where p.id = (select auth.uid()))
    and ad_reward_chars = (select p.ad_reward_chars from public.profiles p where p.id = (select auth.uid()))
    and ad_reward_counter = (select p.ad_reward_counter from public.profiles p where p.id = (select auth.uid()))
    and is_premium = (select p.is_premium from public.profiles p where p.id = (select auth.uid()))
    and premium_expires_at is not distinct from (select p.premium_expires_at from public.profiles p where p.id = (select auth.uid()))
  );

-- Fix app_control_config policies using is_admin_user() helper
drop policy if exists "app_control_config_admin_read" on public.app_control_config;
create policy "app_control_config_admin_read"
  on public.app_control_config
  for select
  to authenticated
  using (
    coalesce((select (auth.jwt() ->> 'is_anonymous')::boolean), false) is false
    and public.is_admin_user()
  );

drop policy if exists "app_control_config_admin_update" on public.app_control_config;
create policy "app_control_config_admin_update"
  on public.app_control_config
  for update
  to authenticated
  using (
    coalesce((select (auth.jwt() ->> 'is_anonymous')::boolean), false) is false
    and public.is_admin_user()
    and id = 1
  )
  with check (
    coalesce((select (auth.jwt() ->> 'is_anonymous')::boolean), false) is false
    and public.is_admin_user()
    and id = 1
    and updated_by = (select auth.uid())
  );

-- Fix playlist and playlist_items policies to wrap auth.uid() in SELECT

drop policy if exists "playlists_select_own" on public.playlists;
create policy "playlists_select_own"
  on public.playlists
  for select
  to authenticated
  using (
    coalesce((select (auth.jwt() ->> 'is_anonymous')::boolean), false) is false
    and (select auth.uid()) = user_id
  );

drop policy if exists "playlists_insert_own" on public.playlists;
create policy "playlists_insert_own"
  on public.playlists
  for insert
  to authenticated
  with check (
    coalesce((select (auth.jwt() ->> 'is_anonymous')::boolean), false) is false
    and (select auth.uid()) = user_id
    and is_system = false
  );

drop policy if exists "playlists_update_own" on public.playlists;
create policy "playlists_update_own"
  on public.playlists
  for update
  to authenticated
  using (
    coalesce((select (auth.jwt() ->> 'is_anonymous')::boolean), false) is false
    and (select auth.uid()) = user_id
  )
  with check (
    coalesce((select (auth.jwt() ->> 'is_anonymous')::boolean), false) is false
    and (select auth.uid()) = user_id
  );

drop policy if exists "playlists_delete_own" on public.playlists;
create policy "playlists_delete_own"
  on public.playlists
  for delete
  to authenticated
  using (
    coalesce((select (auth.jwt() ->> 'is_anonymous')::boolean), false) is false
    and (select auth.uid()) = user_id
  );

-- Fix playlist_items policies
drop policy if exists "playlist_items_select_own" on public.playlist_items;
create policy "playlist_items_select_own"
  on public.playlist_items
  for select
  to authenticated
  using (
    coalesce((select (auth.jwt() ->> 'is_anonymous')::boolean), false) is false
    and
    exists (
      select 1 from public.playlists p
      where p.id = playlist_id and p.user_id = (select auth.uid())
    )
  );

drop policy if exists "playlist_items_insert_own" on public.playlist_items;
create policy "playlist_items_insert_own"
  on public.playlist_items
  for insert
  to authenticated
  with check (
    coalesce((select (auth.jwt() ->> 'is_anonymous')::boolean), false) is false
    and
    exists (
      select 1 from public.playlists p
      where p.id = playlist_id and p.user_id = (select auth.uid())
    )
  );

drop policy if exists "playlist_items_update_own" on public.playlist_items;
create policy "playlist_items_update_own"
  on public.playlist_items
  for update
  to authenticated
  using (
    coalesce((select (auth.jwt() ->> 'is_anonymous')::boolean), false) is false
    and
    exists (
      select 1 from public.playlists p
      where p.id = playlist_id and p.user_id = (select auth.uid())
    )
  )
  with check (
    coalesce((select (auth.jwt() ->> 'is_anonymous')::boolean), false) is false
    and
    exists (
      select 1 from public.playlists p
      where p.id = playlist_id and p.user_id = (select auth.uid())
    )
  );

drop policy if exists "playlist_items_delete_own" on public.playlist_items;
create policy "playlist_items_delete_own"
  on public.playlist_items
  for delete
  to authenticated
  using (
    coalesce((select (auth.jwt() ->> 'is_anonymous')::boolean), false) is false
    and
    exists (
      select 1 from public.playlists p
      where p.id = playlist_id and p.user_id = (select auth.uid())
    )
  );

-- Fix episode_likes policies
drop policy if exists "episode_likes_insert_authenticated" on public.episode_likes;
create policy "episode_likes_insert_authenticated"
  on public.episode_likes
  for insert
  to authenticated
  with check (
    coalesce((select (auth.jwt() ->> 'is_anonymous')::boolean), false) is false
    and (select auth.uid()) = user_id
  );

drop policy if exists "episode_likes_delete_own" on public.episode_likes;
create policy "episode_likes_delete_own"
  on public.episode_likes
  for delete
  to authenticated
  using (
    coalesce((select (auth.jwt() ->> 'is_anonymous')::boolean), false) is false
    and (select auth.uid()) = user_id
  );

-- Fix admin_audit_log policies
drop policy if exists "admin_audit_log_admin_insert" on public.admin_audit_log;
create policy "admin_audit_log_admin_insert"
  on public.admin_audit_log
  for insert
  to authenticated
  with check (
    coalesce((select (auth.jwt() ->> 'is_anonymous')::boolean), false) is false
    and public.is_admin_user()
    and actor_user_id = (select auth.uid())
  );

-- Note: The following existing policies already use helper functions or have optimized auth calls:
-- - episodes_public_read: restricted to public episodes, owner/admin exception
-- - user_library_*: all use single auth.uid() calls at top level
-- - generation_events_select_own: single auth.uid() call at top level
-- - generation_usage_ledger_select_own: single auth.uid() call at top level
-- - admin_allowlist_owner_only: uses is_owner_user() helper
-- - admin_lockdown_owner_only: uses is_owner_user() helper
-- - admin_audit_log_admin_read: uses is_admin_user() helper
-- - curation_sources_admin_only: uses is_admin_user() helper
-- - curation_runs_admin_only: uses is_admin_user() helper
-- - curation_candidates_admin_only: uses is_admin_user() helper
-- - remote_config_*: uses is_admin_user() helper
-- - feature_flags_*: uses is_admin_user() helper
-- - weekly_collections_public_read: uses is_admin_user() helper
-- - weekly_collection_picks_public_read: uses is_admin_user() helper

-- Summary of explicitly targeted tables per TASK notes:
-- ✅ episodes: episodes_public_read
-- ✅ profiles: profiles_update_own_non_privileged
-- ✅ app_control_config: app_control_config_admin_read, app_control_config_admin_update
-- ✅ episode_likes: episode_likes_insert_authenticated, episode_likes_delete_own
-- ✅ admin_audit_log: admin_audit_log_admin_insert
-- ✅ playlists: playlists_select_own, playlists_insert_own, playlists_update_own, playlists_delete_own
-- ✅ playlist_items: playlist_items_select_own, playlist_items_insert_own, playlist_items_update_own, playlist_items_delete_own

