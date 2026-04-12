-- Audit follow-up: RLS hardening and index health improvements.
-- Addresses Supabase advisor findings for missing FK indexes, redundant/unused indexes,
-- and per-row auth policy evaluation patterns on admin tables.

begin;

-- ---------------------------------------------------------------------------
-- Missing foreign-key indexes
-- ---------------------------------------------------------------------------

create index if not exists idx_ad_reward_events_anonymous_device_id
  on public.ad_reward_events(anonymous_device_id);

create index if not exists idx_ad_reward_events_user_id
  on public.ad_reward_events(user_id);

create index if not exists idx_app_control_config_updated_by
  on public.app_control_config(updated_by);

create index if not exists idx_generation_jobs_anonymous_device_id
  on public.generation_jobs(anonymous_device_id);

create index if not exists idx_generation_jobs_episode_id
  on public.generation_jobs(episode_id);

create index if not exists idx_generation_jobs_user_id
  on public.generation_jobs(user_id);

create index if not exists idx_playback_ad_events_user_id
  on public.playback_ad_events(user_id);

-- ---------------------------------------------------------------------------
-- Replace stale/unused indexes with query-aligned alternatives
-- ---------------------------------------------------------------------------

drop index if exists public.idx_playlists_user_id;
drop index if exists public.idx_downloaded_episodes_last_accessed;
drop index if exists public.idx_profiles_last_reset_at;
drop index if exists public.idx_user_quotas_last_reset_at;
drop index if exists public.idx_reported_issues_status_created;
drop index if exists public.idx_reported_issues_reporter_created;

create index if not exists idx_downloaded_episodes_user_downloaded_at
  on public.downloaded_episodes(user_id, downloaded_at desc);

create index if not exists idx_reported_issues_created_at_desc
  on public.reported_issues(created_at desc);

-- ---------------------------------------------------------------------------
-- RLS hardening / policy performance cleanup
-- ---------------------------------------------------------------------------

revoke all on table public.episode_likes from anon;
grant select, insert, delete on table public.episode_likes to authenticated;

drop policy if exists "episode_likes_select_public" on public.episode_likes;
create policy "episode_likes_select_public"
  on public.episode_likes
  for select
  to authenticated
  using (
    coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) is false
    and (select auth.uid()) = user_id
  );

drop policy if exists "app_control_config_admin_read" on public.app_control_config;
create policy "app_control_config_admin_read"
  on public.app_control_config
  for select
  to authenticated
  using (
    coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) is false
    and (select public.is_admin_user())
  );

drop policy if exists "app_control_config_admin_update" on public.app_control_config;
create policy "app_control_config_admin_update"
  on public.app_control_config
  for update
  to authenticated
  using (
    coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) is false
    and (select public.is_admin_user())
    and id = 1
  )
  with check (
    coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) is false
    and (select public.is_admin_user())
    and id = 1
    and updated_by = (select auth.uid())
  );

drop policy if exists "admin_audit_log_admin_insert" on public.admin_audit_log;
create policy "admin_audit_log_admin_insert"
  on public.admin_audit_log
  for insert
  to authenticated
  with check (
    coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) is false
    and (select public.is_admin_user())
    and actor_user_id = (select auth.uid())
  );

commit;
