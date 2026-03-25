-- Premium Features Migration: Downloads, Playlists, Analytics, and Library Limits
-- This migration adds support for Pro tier features including offline downloads,
-- custom playlists, listening analytics, and enhanced user preferences.

-- ============================================================================
-- 1. Downloaded Episodes Tracking
-- ============================================================================
-- Tracks which episodes Pro users have downloaded for offline playback
create table if not exists public.downloaded_episodes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  episode_id uuid not null references public.episodes(id) on delete cascade,
  local_file_uri text not null,
  file_size_bytes bigint not null check (file_size_bytes > 0),
  downloaded_at timestamptz not null default now(),
  last_accessed_at timestamptz not null default now(),
  unique(user_id, episode_id)
);

create index if not exists idx_downloaded_episodes_user_id 
  on public.downloaded_episodes(user_id);
create index if not exists idx_downloaded_episodes_last_accessed 
  on public.downloaded_episodes(last_accessed_at);

comment on table public.downloaded_episodes is 'Pro users offline download tracking';
comment on column public.downloaded_episodes.local_file_uri is 'Local device file path or URI';
comment on column public.downloaded_episodes.last_accessed_at is 'For LRU cleanup policies';

-- ============================================================================
-- 2. Playlists (Pro Feature)
-- ============================================================================
-- Pro users can organize episodes into custom playlists/collections
create table if not exists public.playlists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (length(trim(name)) > 0 and length(name) <= 100),
  description text check (description is null or length(description) <= 500),
  is_system boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_playlists_user_id 
  on public.playlists(user_id);
create index if not exists idx_playlists_user_created 
  on public.playlists(user_id, created_at desc);

comment on table public.playlists is 'User-created playlists for organizing episodes';
comment on column public.playlists.is_system is 'True for auto-generated playlists like Favorites';

-- Playlist items with ordering
create table if not exists public.playlist_items (
  playlist_id uuid not null references public.playlists(id) on delete cascade,
  episode_id uuid not null references public.episodes(id) on delete cascade,
  position integer not null check (position >= 0),
  added_at timestamptz not null default now(),
  primary key (playlist_id, episode_id)
);

create index if not exists idx_playlist_items_playlist_position 
  on public.playlist_items(playlist_id, position);

comment on table public.playlist_items is 'Episodes within playlists with ordering';

-- ============================================================================
-- 3. Listening Analytics (Pro Feature)
-- ============================================================================
-- Track listening sessions for Pro users to show stats and insights
create table if not exists public.listening_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  episode_id uuid not null references public.episodes(id) on delete cascade,
  duration_seconds integer not null check (duration_seconds >= 0),
  completed boolean not null default false,
  listened_at timestamptz not null default now()
);

create index if not exists idx_listening_sessions_user_listened 
  on public.listening_sessions(user_id, listened_at desc);
create index if not exists idx_listening_sessions_episode 
  on public.listening_sessions(episode_id);

comment on table public.listening_sessions is 'Analytics for Pro users listening history and stats';

-- ============================================================================
-- 4. Extend Profiles for Premium Features
-- ============================================================================
-- Add columns to profiles table for premium user preferences and limits
alter table public.profiles add column if not exists library_item_count integer not null default 0 check (library_item_count >= 0);
alter table public.profiles add column if not exists total_downloads_bytes bigint not null default 0 check (total_downloads_bytes >= 0);
alter table public.profiles add column if not exists preferred_voice text;
alter table public.profiles add column if not exists preferred_playback_speed real default 1.0 check (preferred_playback_speed >= 0.5 and preferred_playback_speed <= 3.0);
alter table public.profiles add column if not exists preferred_audio_quality text default 'standard' check (preferred_audio_quality in ('standard', 'high', 'premium'));
alter table public.profiles add column if not exists download_quota_bytes bigint not null default 0 check (download_quota_bytes >= 0);

comment on column public.profiles.library_item_count is 'Cached count for enforcing free tier limits';
comment on column public.profiles.total_downloads_bytes is 'Total size of downloaded files for this user';
comment on column public.profiles.preferred_voice is 'User preferred voice ID for new generations';
comment on column public.profiles.preferred_playback_speed is 'Default playback speed (0.5x to 3.0x)';
comment on column public.profiles.preferred_audio_quality is 'Preferred audio quality level';
comment on column public.profiles.download_quota_bytes is 'Download storage quota in bytes (0 for free, configurable for pro)';

-- ============================================================================
-- 5. Triggers for Automated Counters
-- ============================================================================
-- Auto-update library_item_count on user_library changes
create or replace function public.update_library_count()
returns trigger
language plpgsql
security definer
as $$
begin
  if (TG_OP = 'INSERT') then
    update public.profiles
       set library_item_count = library_item_count + 1
     where id = NEW.user_id;
    return NEW;
  elsif (TG_OP = 'DELETE') then
    update public.profiles
       set library_item_count = greatest(library_item_count - 1, 0)
     where id = OLD.user_id;
    return OLD;
  end if;
  return null;
end;
$$;

drop trigger if exists trg_user_library_count_insert on public.user_library;
create trigger trg_user_library_count_insert
  after insert on public.user_library
  for each row execute function public.update_library_count();

drop trigger if exists trg_user_library_count_delete on public.user_library;
create trigger trg_user_library_count_delete
  after delete on public.user_library
  for each row execute function public.update_library_count();

-- Auto-update total_downloads_bytes on downloaded_episodes changes
create or replace function public.update_download_size()
returns trigger
language plpgsql
security definer
as $$
begin
  if (TG_OP = 'INSERT') then
    update public.profiles
       set total_downloads_bytes = total_downloads_bytes + NEW.file_size_bytes
     where id = NEW.user_id;
    return NEW;
  elsif (TG_OP = 'DELETE') then
    update public.profiles
       set total_downloads_bytes = greatest(total_downloads_bytes - OLD.file_size_bytes, 0)
     where id = OLD.user_id;
    return OLD;
  end if;
  return null;
end;
$$;

drop trigger if exists trg_downloaded_episodes_size_insert on public.downloaded_episodes;
create trigger trg_downloaded_episodes_size_insert
  after insert on public.downloaded_episodes
  for each row execute function public.update_download_size();

drop trigger if exists trg_downloaded_episodes_size_delete on public.downloaded_episodes;
create trigger trg_downloaded_episodes_size_delete
  after delete on public.downloaded_episodes
  for each row execute function public.update_download_size();

-- Auto-update playlist updated_at timestamp
create or replace function public.update_playlist_timestamp()
returns trigger
language plpgsql
security definer
as $$
begin
  update public.playlists
     set updated_at = now()
   where id = NEW.playlist_id;
  return NEW;
end;
$$;

drop trigger if exists trg_playlist_items_update_timestamp on public.playlist_items;
create trigger trg_playlist_items_update_timestamp
  after insert or delete on public.playlist_items
  for each row execute function public.update_playlist_timestamp();

-- ============================================================================
-- 6. RLS Policies for Premium Tables
-- ============================================================================
-- Enable RLS on all new tables
alter table public.downloaded_episodes enable row level security;
alter table public.playlists enable row level security;
alter table public.playlist_items enable row level security;
alter table public.listening_sessions enable row level security;

-- Downloaded episodes: users can only manage their own downloads
drop policy if exists "downloaded_episodes_select_own" on public.downloaded_episodes;
create policy "downloaded_episodes_select_own"
  on public.downloaded_episodes
  for select
  using (auth.uid() = user_id);

drop policy if exists "downloaded_episodes_insert_own" on public.downloaded_episodes;
create policy "downloaded_episodes_insert_own"
  on public.downloaded_episodes
  for insert
  with check (auth.uid() = user_id);

drop policy if exists "downloaded_episodes_delete_own" on public.downloaded_episodes;
create policy "downloaded_episodes_delete_own"
  on public.downloaded_episodes
  for delete
  using (auth.uid() = user_id);

-- Playlists: users can only manage their own playlists
drop policy if exists "playlists_select_own" on public.playlists;
create policy "playlists_select_own"
  on public.playlists
  for select
  using (auth.uid() = user_id);

drop policy if exists "playlists_insert_own" on public.playlists;
create policy "playlists_insert_own"
  on public.playlists
  for insert
  with check (auth.uid() = user_id and is_system = false);

drop policy if exists "playlists_update_own" on public.playlists;
create policy "playlists_update_own"
  on public.playlists
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "playlists_delete_own" on public.playlists;
create policy "playlists_delete_own"
  on public.playlists
  for delete
  using (auth.uid() = user_id);

-- Playlist items: users can only manage items in their own playlists
drop policy if exists "playlist_items_select_own" on public.playlist_items;
create policy "playlist_items_select_own"
  on public.playlist_items
  for select
  using (
    exists (
      select 1 from public.playlists p
      where p.id = playlist_id and p.user_id = auth.uid()
    )
  );

drop policy if exists "playlist_items_insert_own" on public.playlist_items;
create policy "playlist_items_insert_own"
  on public.playlist_items
  for insert
  with check (
    exists (
      select 1 from public.playlists p
      where p.id = playlist_id and p.user_id = auth.uid()
    )
  );

drop policy if exists "playlist_items_delete_own" on public.playlist_items;
create policy "playlist_items_delete_own"
  on public.playlist_items
  for delete
  using (
    exists (
      select 1 from public.playlists p
      where p.id = playlist_id and p.user_id = auth.uid()
    )
  );

-- Listening sessions: users can only see their own analytics
drop policy if exists "listening_sessions_select_own" on public.listening_sessions;
create policy "listening_sessions_select_own"
  on public.listening_sessions
  for select
  using (auth.uid() = user_id);

drop policy if exists "listening_sessions_insert_own" on public.listening_sessions;
create policy "listening_sessions_insert_own"
  on public.listening_sessions
  for insert
  with check (auth.uid() = user_id);

-- ============================================================================
-- 7. Helper Functions for Premium Features
-- ============================================================================

-- Check if user can add to library (enforces free tier limit)
create or replace function public.can_add_to_library(p_user_id uuid)
returns boolean
language plpgsql
security definer
as $$
declare
  v_plan_tier text;
  v_current_count integer;
  v_max_items integer;
begin
  select plan_tier, library_item_count
    into v_plan_tier, v_current_count
    from public.profiles
   where id = p_user_id;
  
  if not found then
    return false;
  end if;
  
  -- Pro users have unlimited library
  if v_plan_tier = 'pro' then
    return true;
  end if;
  
  -- Free users limited to 10 items (configurable via remote_config)
  select coalesce(
    (select (value #>> '{}')::integer from public.remote_config where key = 'free_library_max_items'),
    10
  ) into v_max_items;
  
  return v_current_count < v_max_items;
end;
$$;

comment on function public.can_add_to_library is 'Check if user can add more items to library based on plan tier';

-- Check if user can download (Pro only)
create or replace function public.can_download_episode(p_user_id uuid, p_file_size_bytes bigint)
returns boolean
language plpgsql
security definer
as $$
declare
  v_plan_tier text;
  v_current_bytes bigint;
  v_quota_bytes bigint;
begin
  select plan_tier, total_downloads_bytes, download_quota_bytes
    into v_plan_tier, v_current_bytes, v_quota_bytes
    from public.profiles
   where id = p_user_id;
  
  if not found then
    return false;
  end if;
  
  -- Only Pro users can download
  if v_plan_tier <> 'pro' then
    return false;
  end if;
  
  -- Check quota (0 means unlimited, otherwise enforce limit)
  if v_quota_bytes = 0 then
    return true;
  end if;
  
  return (v_current_bytes + p_file_size_bytes) <= v_quota_bytes;
end;
$$;

comment on function public.can_download_episode is 'Check if Pro user can download episode within storage quota';

-- Get user listening stats (Pro only)
create or replace function public.get_listening_stats(p_user_id uuid, p_days integer default 30)
returns table (
  total_episodes integer,
  total_minutes integer,
  completed_episodes integer,
  avg_duration_minutes real
)
language plpgsql
security definer
as $$
begin
  return query
  select
    count(distinct episode_id)::integer as total_episodes,
    (sum(duration_seconds) / 60)::integer as total_minutes,
    count(distinct case when completed then episode_id end)::integer as completed_episodes,
    (avg(duration_seconds) / 60)::real as avg_duration_minutes
  from public.listening_sessions
  where user_id = p_user_id
    and listened_at >= now() - (p_days || ' days')::interval;
end;
$$;

comment on function public.get_listening_stats is 'Get Pro user listening analytics for specified time period';

-- ============================================================================
-- 8. Add Premium Configuration to remote_config
-- ============================================================================
insert into public.remote_config (key, value, is_public, description)
values
  ('free_library_max_items', '10'::jsonb, true, 'Maximum library items for free tier users'),
  ('pro_library_max_items', '-1'::jsonb, true, 'Maximum library items for pro users (-1 = unlimited)'),
  ('free_max_content_chars', '10000'::jsonb, true, 'Maximum post content length for free tier'),
  ('pro_max_content_chars', '50000'::jsonb, true, 'Maximum post content length for pro tier'),
  ('pro_download_quota_gb', '5'::jsonb, true, 'Download storage quota for pro users in GB'),
  ('available_voices_free', '["Puck"]'::jsonb, true, 'Voice IDs available to free tier users'),
  ('available_voices_pro', '["Puck", "Charon", "Kore", "Fenrir", "Aoede"]'::jsonb, true, 'Voice IDs available to pro tier users'),
  ('enable_downloads', 'true'::jsonb, true, 'Global feature flag for downloads'),
  ('enable_playlists', 'true'::jsonb, true, 'Global feature flag for playlists'),
  ('enable_analytics', 'true'::jsonb, true, 'Global feature flag for listening analytics'),
  ('playback_speed_options', '[0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0, 2.5, 3.0]'::jsonb, true, 'Available playback speed multipliers')
on conflict (key) do nothing;
