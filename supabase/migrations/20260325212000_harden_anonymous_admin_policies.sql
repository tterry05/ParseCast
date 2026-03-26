-- Harden RLS policies so anonymous authenticated sessions cannot satisfy
-- policies intended for permanent signed-in users.

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles
  for select
  to authenticated
  using (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and auth.uid() = id
  );

drop policy if exists "profiles_update_own_non_privileged" on public.profiles;
create policy "profiles_update_own_non_privileged"
  on public.profiles
  for update
  to authenticated
  using (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and auth.uid() = id
  )
  with check (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and auth.uid() = id
    and role = (select p.role from public.profiles p where p.id = auth.uid())
    and plan_tier = (select p.plan_tier from public.profiles p where p.id = auth.uid())
    and daily_count = (select p.daily_count from public.profiles p where p.id = auth.uid())
    and daily_limit = (select p.daily_limit from public.profiles p where p.id = auth.uid())
    and last_reset_at = (select p.last_reset_at from public.profiles p where p.id = auth.uid())
  );

drop policy if exists "user_library_select_own" on public.user_library;
create policy "user_library_select_own"
  on public.user_library
  for select
  to authenticated
  using (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and auth.uid() = user_id
  );

drop policy if exists "user_library_delete_own" on public.user_library;
create policy "user_library_delete_own"
  on public.user_library
  for delete
  to authenticated
  using (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and auth.uid() = user_id
  );

drop policy if exists "generation_events_select_own" on public.generation_events;
create policy "generation_events_select_own"
  on public.generation_events
  for select
  to authenticated
  using (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and auth.uid() = user_id
  );

drop policy if exists "generation_usage_ledger_select_own" on public.generation_usage_ledger;
create policy "generation_usage_ledger_select_own"
  on public.generation_usage_ledger
  for select
  to authenticated
  using (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and auth.uid() = user_id
  );

drop policy if exists "story_intake_select_own_or_admin" on public.story_intake_requests;
create policy "story_intake_select_own_or_admin"
  on public.story_intake_requests
  for select
  to authenticated
  using (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and (auth.uid() = user_id or public.is_admin_user())
  );

drop policy if exists "remote_config_select_public_or_admin_auth" on public.remote_config;
create policy "remote_config_select_public_or_admin_auth"
  on public.remote_config
  for select
  to authenticated
  using (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and (is_public = true or public.is_admin_user())
  );

drop policy if exists "remote_config_write_admin" on public.remote_config;
create policy "remote_config_write_admin"
  on public.remote_config
  for all
  to authenticated
  using (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and public.is_admin_user()
  )
  with check (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and public.is_admin_user()
  );

drop policy if exists "feature_flags_select_public_or_admin_auth" on public.feature_flags;
create policy "feature_flags_select_public_or_admin_auth"
  on public.feature_flags
  for select
  to authenticated
  using (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and (is_public = true or public.is_admin_user())
  );

drop policy if exists "feature_flags_write_admin" on public.feature_flags;
create policy "feature_flags_write_admin"
  on public.feature_flags
  for all
  to authenticated
  using (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and public.is_admin_user()
  )
  with check (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and public.is_admin_user()
  );

drop policy if exists "downloaded_episodes_select_own" on public.downloaded_episodes;
create policy "downloaded_episodes_select_own"
  on public.downloaded_episodes
  for select
  to authenticated
  using (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and auth.uid() = user_id
  );

drop policy if exists "downloaded_episodes_delete_own" on public.downloaded_episodes;
create policy "downloaded_episodes_delete_own"
  on public.downloaded_episodes
  for delete
  to authenticated
  using (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and auth.uid() = user_id
  );

drop policy if exists "playlists_select_own" on public.playlists;
create policy "playlists_select_own"
  on public.playlists
  for select
  to authenticated
  using (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and auth.uid() = user_id
  );

drop policy if exists "playlists_update_own" on public.playlists;
create policy "playlists_update_own"
  on public.playlists
  for update
  to authenticated
  using (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and auth.uid() = user_id
  )
  with check (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and auth.uid() = user_id
  );

drop policy if exists "playlists_delete_own" on public.playlists;
create policy "playlists_delete_own"
  on public.playlists
  for delete
  to authenticated
  using (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and auth.uid() = user_id
  );

drop policy if exists "playlist_items_select_own" on public.playlist_items;
create policy "playlist_items_select_own"
  on public.playlist_items
  for select
  to authenticated
  using (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and exists (
      select 1
      from public.playlists p
      where p.id = playlist_id and p.user_id = auth.uid()
    )
  );

drop policy if exists "playlist_items_delete_own" on public.playlist_items;
create policy "playlist_items_delete_own"
  on public.playlist_items
  for delete
  to authenticated
  using (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and exists (
      select 1
      from public.playlists p
      where p.id = playlist_id and p.user_id = auth.uid()
    )
  );

drop policy if exists "listening_sessions_select_own" on public.listening_sessions;
create policy "listening_sessions_select_own"
  on public.listening_sessions
  for select
  to authenticated
  using (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and auth.uid() = user_id
  );

drop policy if exists "curation_sources_admin_only" on public.curation_sources;
create policy "curation_sources_admin_only"
  on public.curation_sources
  for all
  to authenticated
  using (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and public.is_admin_user()
  )
  with check (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and public.is_admin_user()
  );

drop policy if exists "curation_runs_admin_only" on public.curation_runs;
create policy "curation_runs_admin_only"
  on public.curation_runs
  for all
  to authenticated
  using (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and public.is_admin_user()
  )
  with check (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and public.is_admin_user()
  );

drop policy if exists "curation_candidates_admin_only" on public.curation_candidates;
create policy "curation_candidates_admin_only"
  on public.curation_candidates
  for all
  to authenticated
  using (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and public.is_admin_user()
  )
  with check (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and public.is_admin_user()
  );

drop policy if exists "admin_allowlist_owner_only" on public.admin_allowlist;
create policy "admin_allowlist_owner_only"
  on public.admin_allowlist
  for all
  to authenticated
  using (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and public.is_owner_user()
  )
  with check (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and public.is_owner_user()
  );

drop policy if exists "admin_lockdown_owner_only" on public.admin_lockdown;
create policy "admin_lockdown_owner_only"
  on public.admin_lockdown
  for all
  to authenticated
  using (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and public.is_owner_user()
  )
  with check (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and public.is_owner_user()
  );

drop policy if exists "admin_audit_log_admin_read" on public.admin_audit_log;
create policy "admin_audit_log_admin_read"
  on public.admin_audit_log
  for select
  to authenticated
  using (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and public.is_admin_user()
  );

drop policy if exists "admin_audit_log_admin_insert" on public.admin_audit_log;
create policy "admin_audit_log_admin_insert"
  on public.admin_audit_log
  for insert
  to authenticated
  with check (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and public.is_admin_user()
  );
