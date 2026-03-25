-- ThreadCast baseline + Part Two schema and policy model
create extension if not exists pgcrypto;

-- Core user profile and quota state
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'user' check (role in ('user', 'admin', 'owner')),
  plan_tier text not null default 'free' check (plan_tier in ('free', 'pro')),
  daily_count integer not null default 0 check (daily_count >= 0),
  daily_limit integer not null default 50 check (daily_limit > 0),
  last_reset_at timestamptz not null default ((date_trunc('day', now() at time zone 'utc')) at time zone 'utc'),
  ads_impression_count integer not null default 0 check (ads_impression_count >= 0),
  interstitial_counter integer not null default 0 check (interstitial_counter >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Cached generated episodes. Hash uniqueness is the cache key invariant.
create table if not exists public.episodes (
  id uuid primary key default gen_random_uuid(),
  reddit_url text not null,
  reddit_url_hash text not null unique,
  subreddit text not null,
  title text not null,
  source_post_id text,
  source_author text,
  audio_url text not null,
  audio_mime_type text not null default 'audio/wav',
  duration_seconds integer,
  voice_id text not null default 'Puck',
  generation_model text not null,
  generation_prompt_version text not null default 'v1',
  content_fingerprint text,
  cache_hit_count bigint not null default 0,
  created_at timestamptz not null default now()
);

-- User saved library
create table if not exists public.user_library (
  user_id uuid not null references public.profiles(id) on delete cascade,
  episode_id uuid not null references public.episodes(id) on delete cascade,
  saved_at timestamptz not null default now(),
  primary key (user_id, episode_id)
);

-- Immutable generation request outcomes for observability
create table if not exists public.generation_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  request_id text,
  reddit_url_hash text not null,
  cache_result text not null check (cache_result in ('hit', 'miss')),
  http_status integer not null,
  latency_ms integer not null check (latency_ms >= 0),
  model_used text,
  created_at timestamptz not null default now()
);

create unique index if not exists uq_generation_events_user_request
  on public.generation_events(user_id, request_id)
  where request_id is not null;

-- Immutable per-attempt quota ledger (accepted and denied)
create table if not exists public.generation_usage_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  request_id text not null,
  reddit_url_hash text not null,
  is_cache_hit boolean not null default false,
  counted_as_usage boolean not null default true,
  allowed boolean not null,
  used_today integer not null check (used_today >= 0),
  daily_limit integer not null check (daily_limit > 0),
  remaining integer not null check (remaining >= 0),
  denial_reason text,
  created_at timestamptz not null default now(),
  unique (user_id, request_id)
);

-- Remote configuration and feature flags
create table if not exists public.remote_config (
  key text primary key,
  value jsonb not null,
  is_public boolean not null default false,
  description text,
  changed_by uuid references public.profiles(id),
  version integer not null default 1 check (version > 0),
  effective_at timestamptz not null default now(),
  rollback_to integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.feature_flags (
  key text primary key,
  enabled boolean not null default false,
  is_public boolean not null default false,
  description text,
  changed_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Curation and weekly picks
create table if not exists public.curation_sources (
  id uuid primary key default gen_random_uuid(),
  source_type text not null check (source_type in ('subreddit', 'query')),
  source_value text not null,
  is_active boolean not null default true,
  weight numeric(6,3) not null default 1.000,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source_type, source_value)
);

create table if not exists public.curation_runs (
  id uuid primary key default gen_random_uuid(),
  status text not null check (status in ('running', 'completed', 'failed', 'cancelled')),
  dry_run boolean not null default false,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  triggered_by uuid references public.profiles(id),
  diagnostics jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.curation_candidates (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.curation_runs(id) on delete cascade,
  reddit_url text not null,
  reddit_url_hash text not null,
  source_post_id text,
  subreddit text,
  title text not null,
  score numeric(10,4),
  selected boolean not null default false,
  reason text,
  created_at timestamptz not null default now(),
  unique (run_id, reddit_url_hash)
);

create table if not exists public.weekly_collections (
  id uuid primary key default gen_random_uuid(),
  week_start_date date not null unique,
  status text not null check (status in ('draft', 'published')),
  published_at timestamptz,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.weekly_collection_picks (
  collection_id uuid not null references public.weekly_collections(id) on delete cascade,
  rank smallint not null check (rank between 1 and 5),
  episode_id uuid references public.episodes(id),
  candidate_id uuid references public.curation_candidates(id),
  title text not null,
  subreddit text not null,
  reason text not null,
  created_at timestamptz not null default now(),
  primary key (collection_id, rank)
);

-- Frictionless intake requests
create table if not exists public.story_intake_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  input_text text not null,
  input_type text not null check (input_type in ('url', 'title', 'query', 'share', 'clipboard', 'surprise')),
  status text not null default 'pending' check (status in ('pending', 'resolved', 'generated', 'failed')),
  resolved_reddit_url text,
  resolved_reddit_url_hash text,
  resolution_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Admin authorization and audit controls
create table if not exists public.admin_allowlist (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  role text not null check (role in ('admin', 'owner')),
  is_active boolean not null default true,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists uq_admin_allowlist_single_owner
  on public.admin_allowlist(role)
  where role = 'owner' and is_active = true;

create table if not exists public.admin_lockdown (
  id smallint primary key default 1 check (id = 1),
  is_enabled boolean not null default false,
  reason text,
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now()
);

insert into public.admin_lockdown (id, is_enabled, reason)
values (1, false, null)
on conflict (id) do nothing;

create table if not exists public.admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid not null references public.profiles(id) on delete restrict,
  action text not null,
  target text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create unique index if not exists uq_admin_audit_owner_bootstrap
  on public.admin_audit_log((details ->> 'grantRequestId'))
  where action = 'owner-bootstrap-grant' and (details ? 'grantRequestId');

-- Utility function for updated_at tracking
create or replace function public.update_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
before update on public.profiles
for each row execute function public.update_updated_at();

drop trigger if exists trg_remote_config_updated_at on public.remote_config;
create trigger trg_remote_config_updated_at
before update on public.remote_config
for each row execute function public.update_updated_at();

drop trigger if exists trg_feature_flags_updated_at on public.feature_flags;
create trigger trg_feature_flags_updated_at
before update on public.feature_flags
for each row execute function public.update_updated_at();

drop trigger if exists trg_curation_sources_updated_at on public.curation_sources;
create trigger trg_curation_sources_updated_at
before update on public.curation_sources
for each row execute function public.update_updated_at();

drop trigger if exists trg_weekly_collections_updated_at on public.weekly_collections;
create trigger trg_weekly_collections_updated_at
before update on public.weekly_collections
for each row execute function public.update_updated_at();

drop trigger if exists trg_story_intake_requests_updated_at on public.story_intake_requests;
create trigger trg_story_intake_requests_updated_at
before update on public.story_intake_requests
for each row execute function public.update_updated_at();

drop trigger if exists trg_admin_allowlist_updated_at on public.admin_allowlist;
create trigger trg_admin_allowlist_updated_at
before update on public.admin_allowlist
for each row execute function public.update_updated_at();

drop trigger if exists trg_admin_lockdown_updated_at on public.admin_lockdown;
create trigger trg_admin_lockdown_updated_at
before update on public.admin_lockdown
for each row execute function public.update_updated_at();

-- Role helpers used by RLS
create or replace function public.is_admin_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    left join public.admin_allowlist a
      on a.user_id = p.id and a.is_active
    where p.id = auth.uid()
      and (
        p.role in ('admin', 'owner')
        or a.role in ('admin', 'owner')
      )
  );
$$;

create or replace function public.is_owner_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    left join public.admin_allowlist a
      on a.user_id = p.id and a.is_active
    where p.id = auth.uid()
      and (
        p.role = 'owner'
        or a.role = 'owner'
      )
  );
$$;

-- Atomic quota reservation with idempotency
create or replace function public.reserve_generation_quota(
  p_user_id uuid,
  p_request_id text,
  p_reddit_url_hash text,
  p_is_cache_hit boolean
)
returns table (
  allowed boolean,
  used_today integer,
  daily_limit integer,
  remaining integer,
  reset_at timestamptz,
  denial_reason text,
  counted_as_usage boolean
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile public.profiles%rowtype;
  v_existing public.generation_usage_ledger%rowtype;
  v_day_start timestamptz := (date_trunc('day', now() at time zone 'utc')) at time zone 'utc';
  v_config_daily_limit integer := 50;
  v_count_cache_hits boolean := true;
  v_admin_rate_limit_exempt boolean := false;
  v_is_admin_or_owner boolean := false;
  v_count_request boolean := true;
  v_allowed boolean := true;
  v_reason text := null;
begin
  if p_request_id is null or btrim(p_request_id) = '' then
    raise exception 'request_id is required';
  end if;

  select coalesce((select (value #>> '{}')::integer from public.remote_config where key = 'hard_daily_limit'), 50)
    into v_config_daily_limit;
  select coalesce((select (value #>> '{}')::boolean from public.remote_config where key = 'count_cache_hit_as_usage'), true)
    into v_count_cache_hits;
  select coalesce((select (value #>> '{}')::boolean from public.remote_config where key = 'admin_rate_limit_exempt'), false)
    into v_admin_rate_limit_exempt;

  select *
    into v_profile
    from public.profiles
   where id = p_user_id
   for update;

  if not found then
    insert into public.profiles (id, daily_limit, last_reset_at)
    values (p_user_id, v_config_daily_limit, v_day_start);

    select *
      into v_profile
      from public.profiles
     where id = p_user_id
     for update;
  end if;

  select *
    into v_existing
    from public.generation_usage_ledger
   where user_id = p_user_id
     and request_id = p_request_id;

  if found then
    return query
    select
      v_existing.allowed,
      v_existing.used_today,
      v_existing.daily_limit,
      v_existing.remaining,
      v_profile.last_reset_at + interval '1 day',
      v_existing.denial_reason,
      v_existing.counted_as_usage;
    return;
  end if;

  if v_profile.last_reset_at < v_day_start then
    update public.profiles
       set daily_count = 0,
           daily_limit = v_config_daily_limit,
           last_reset_at = v_day_start
     where id = p_user_id
     returning * into v_profile;
  elsif v_profile.daily_limit <> v_config_daily_limit then
    update public.profiles
       set daily_limit = v_config_daily_limit
     where id = p_user_id
     returning * into v_profile;
  end if;

  v_is_admin_or_owner := v_profile.role in ('admin', 'owner');
  v_count_request := case
    when v_is_admin_or_owner and v_admin_rate_limit_exempt then false
    when p_is_cache_hit and not v_count_cache_hits then false
    else true
  end;

  if v_count_request and v_profile.daily_count >= v_profile.daily_limit then
    v_allowed := false;
    v_reason := 'quota-hard-cap-reached';
  elsif v_count_request then
    update public.profiles
       set daily_count = daily_count + 1
     where id = p_user_id
     returning * into v_profile;
  end if;

  insert into public.generation_usage_ledger (
    user_id,
    request_id,
    reddit_url_hash,
    is_cache_hit,
    counted_as_usage,
    allowed,
    used_today,
    daily_limit,
    remaining,
    denial_reason
  )
  values (
    p_user_id,
    p_request_id,
    p_reddit_url_hash,
    p_is_cache_hit,
    v_count_request,
    v_allowed,
    v_profile.daily_count,
    v_profile.daily_limit,
    greatest(v_profile.daily_limit - v_profile.daily_count, 0),
    v_reason
  );

  return query
  select
    v_allowed,
    v_profile.daily_count,
    v_profile.daily_limit,
    greatest(v_profile.daily_limit - v_profile.daily_count, 0),
    v_profile.last_reset_at + interval '1 day',
    v_reason,
    v_count_request;
end;
$$;

-- Published weekly picks view used by hot-stories endpoint/client
create or replace view public.weekly_hot_stories_current as
select
  c.week_start_date,
  p.rank,
  p.reason,
  p.subreddit,
  coalesce(e.id::text, p.candidate_id::text) as item_id,
  coalesce(e.title, p.title) as title,
  e.audio_url,
  e.duration_seconds,
  e.voice_id
from public.weekly_collections c
join public.weekly_collection_picks p on p.collection_id = c.id
left join public.episodes e on e.id = p.episode_id
where c.status = 'published'
  and c.week_start_date = (
    select max(c2.week_start_date)
    from public.weekly_collections c2
    where c2.status = 'published'
  )
order by p.rank asc;

-- Indexes
create index if not exists idx_profiles_role on public.profiles(role);
create index if not exists idx_profiles_last_reset_at on public.profiles(last_reset_at);
create index if not exists idx_episodes_hash on public.episodes(reddit_url_hash);
create index if not exists idx_episodes_created_at on public.episodes(created_at desc);
create index if not exists idx_library_user_saved on public.user_library(user_id, saved_at desc);
create index if not exists idx_generation_events_user_created on public.generation_events(user_id, created_at desc);
create index if not exists idx_generation_usage_user_created on public.generation_usage_ledger(user_id, created_at desc);
create index if not exists idx_generation_usage_hash on public.generation_usage_ledger(reddit_url_hash);
create index if not exists idx_remote_config_public on public.remote_config(is_public, key);
create index if not exists idx_feature_flags_public on public.feature_flags(is_public, key);
create index if not exists idx_story_intake_user_created on public.story_intake_requests(user_id, created_at desc);
create index if not exists idx_story_intake_hash on public.story_intake_requests(resolved_reddit_url_hash);
create index if not exists idx_curation_sources_active on public.curation_sources(is_active);
create index if not exists idx_curation_candidates_run_score on public.curation_candidates(run_id, score desc nulls last);
create index if not exists idx_weekly_collections_status_week on public.weekly_collections(status, week_start_date desc);

-- RLS baseline
alter table public.profiles enable row level security;
alter table public.episodes enable row level security;
alter table public.user_library enable row level security;
alter table public.generation_events enable row level security;
alter table public.generation_usage_ledger enable row level security;
alter table public.remote_config enable row level security;
alter table public.feature_flags enable row level security;
alter table public.curation_sources enable row level security;
alter table public.curation_runs enable row level security;
alter table public.curation_candidates enable row level security;
alter table public.weekly_collections enable row level security;
alter table public.weekly_collection_picks enable row level security;
alter table public.story_intake_requests enable row level security;
alter table public.admin_allowlist enable row level security;
alter table public.admin_lockdown enable row level security;
alter table public.admin_audit_log enable row level security;

revoke all on public.profiles from anon, authenticated;
revoke all on public.episodes from anon, authenticated;
revoke all on public.user_library from anon, authenticated;
revoke all on public.generation_events from anon, authenticated;
revoke all on public.generation_usage_ledger from anon, authenticated;
revoke all on public.remote_config from anon, authenticated;
revoke all on public.feature_flags from anon, authenticated;
revoke all on public.curation_sources from anon, authenticated;
revoke all on public.curation_runs from anon, authenticated;
revoke all on public.curation_candidates from anon, authenticated;
revoke all on public.weekly_collections from anon, authenticated;
revoke all on public.weekly_collection_picks from anon, authenticated;
revoke all on public.story_intake_requests from anon, authenticated;
revoke all on public.admin_allowlist from anon, authenticated;
revoke all on public.admin_lockdown from anon, authenticated;
revoke all on public.admin_audit_log from anon, authenticated;

grant select on public.episodes to anon, authenticated;
grant select on public.weekly_hot_stories_current to anon, authenticated;
grant select on public.weekly_collections to anon, authenticated;
grant select on public.weekly_collection_picks to anon, authenticated;
grant select, insert on public.profiles to authenticated;
grant select, insert, update, delete on public.user_library to authenticated;
grant select on public.generation_events to authenticated;
grant select on public.generation_usage_ledger to authenticated;
grant select on public.remote_config to anon, authenticated;
grant select on public.feature_flags to anon, authenticated;
grant select, insert on public.story_intake_requests to authenticated;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles
  for select
  to authenticated
  using (auth.uid() = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles
  for insert
  to authenticated
  with check (auth.uid() = id);

drop policy if exists "profiles_update_own_non_privileged" on public.profiles;
create policy "profiles_update_own_non_privileged"
  on public.profiles
  for update
  to authenticated
  using (auth.uid() = id)
  with check (
    auth.uid() = id
    and role = (select p.role from public.profiles p where p.id = auth.uid())
    and plan_tier = (select p.plan_tier from public.profiles p where p.id = auth.uid())
    and daily_count = (select p.daily_count from public.profiles p where p.id = auth.uid())
    and daily_limit = (select p.daily_limit from public.profiles p where p.id = auth.uid())
    and last_reset_at = (select p.last_reset_at from public.profiles p where p.id = auth.uid())
  );

drop policy if exists "episodes_public_read" on public.episodes;
create policy "episodes_public_read"
  on public.episodes
  for select
  to anon, authenticated
  using (true);

drop policy if exists "user_library_select_own" on public.user_library;
create policy "user_library_select_own"
  on public.user_library
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "user_library_insert_own" on public.user_library;
create policy "user_library_insert_own"
  on public.user_library
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "user_library_delete_own" on public.user_library;
create policy "user_library_delete_own"
  on public.user_library
  for delete
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "generation_events_select_own" on public.generation_events;
create policy "generation_events_select_own"
  on public.generation_events
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "generation_usage_ledger_select_own" on public.generation_usage_ledger;
create policy "generation_usage_ledger_select_own"
  on public.generation_usage_ledger
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "story_intake_select_own_or_admin" on public.story_intake_requests;
create policy "story_intake_select_own_or_admin"
  on public.story_intake_requests
  for select
  to authenticated
  using (auth.uid() = user_id or public.is_admin_user());

drop policy if exists "story_intake_insert_own" on public.story_intake_requests;
create policy "story_intake_insert_own"
  on public.story_intake_requests
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "remote_config_select_public_or_admin_anon" on public.remote_config;
create policy "remote_config_select_public_or_admin_anon"
  on public.remote_config
  for select
  to anon
  using (is_public = true);

drop policy if exists "remote_config_select_public_or_admin_auth" on public.remote_config;
create policy "remote_config_select_public_or_admin_auth"
  on public.remote_config
  for select
  to authenticated
  using (is_public = true or public.is_admin_user());

drop policy if exists "remote_config_write_admin" on public.remote_config;
create policy "remote_config_write_admin"
  on public.remote_config
  for all
  to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

drop policy if exists "feature_flags_select_public_or_admin_anon" on public.feature_flags;
create policy "feature_flags_select_public_or_admin_anon"
  on public.feature_flags
  for select
  to anon
  using (is_public = true);

drop policy if exists "feature_flags_select_public_or_admin_auth" on public.feature_flags;
create policy "feature_flags_select_public_or_admin_auth"
  on public.feature_flags
  for select
  to authenticated
  using (is_public = true or public.is_admin_user());

drop policy if exists "feature_flags_write_admin" on public.feature_flags;
create policy "feature_flags_write_admin"
  on public.feature_flags
  for all
  to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

drop policy if exists "weekly_collections_public_read" on public.weekly_collections;
create policy "weekly_collections_public_read"
  on public.weekly_collections
  for select
  to anon, authenticated
  using (status = 'published' or public.is_admin_user());

drop policy if exists "weekly_collection_picks_public_read" on public.weekly_collection_picks;
create policy "weekly_collection_picks_public_read"
  on public.weekly_collection_picks
  for select
  to anon, authenticated
  using (
    exists (
      select 1
      from public.weekly_collections c
      where c.id = weekly_collection_picks.collection_id
        and (c.status = 'published' or public.is_admin_user())
    )
  );

drop policy if exists "curation_sources_admin_only" on public.curation_sources;
create policy "curation_sources_admin_only"
  on public.curation_sources
  for all
  to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

drop policy if exists "curation_runs_admin_only" on public.curation_runs;
create policy "curation_runs_admin_only"
  on public.curation_runs
  for all
  to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

drop policy if exists "curation_candidates_admin_only" on public.curation_candidates;
create policy "curation_candidates_admin_only"
  on public.curation_candidates
  for all
  to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());

drop policy if exists "admin_allowlist_owner_only" on public.admin_allowlist;
create policy "admin_allowlist_owner_only"
  on public.admin_allowlist
  for all
  to authenticated
  using (public.is_owner_user())
  with check (public.is_owner_user());

drop policy if exists "admin_lockdown_owner_only" on public.admin_lockdown;
create policy "admin_lockdown_owner_only"
  on public.admin_lockdown
  for all
  to authenticated
  using (public.is_owner_user())
  with check (public.is_owner_user());

drop policy if exists "admin_audit_log_admin_read" on public.admin_audit_log;
create policy "admin_audit_log_admin_read"
  on public.admin_audit_log
  for select
  to authenticated
  using (public.is_admin_user());

drop policy if exists "admin_audit_log_admin_insert" on public.admin_audit_log;
create policy "admin_audit_log_admin_insert"
  on public.admin_audit_log
  for insert
  to authenticated
  with check (public.is_admin_user());

-- Storage bucket + object policies
insert into storage.buckets (id, name, public)
values ('audio_cache', 'audio_cache', true)
on conflict (id) do nothing;

drop policy if exists "audio_cache_public_read" on storage.objects;
create policy "audio_cache_public_read"
  on storage.objects
  for select
  to anon, authenticated
  using (bucket_id = 'audio_cache');

drop policy if exists "audio_cache_service_write" on storage.objects;
create policy "audio_cache_service_write"
  on storage.objects
  for all
  to service_role
  using (bucket_id = 'audio_cache')
  with check (bucket_id = 'audio_cache');

revoke insert, update, delete on storage.objects from anon, authenticated;

-- Default remote config baseline
insert into public.remote_config (key, value, is_public, description)
values
  ('hard_daily_limit', '50'::jsonb, true, 'Hard max generation attempts per UTC day'),
  ('count_cache_hit_as_usage', 'true'::jsonb, true, 'Whether cache hits count against daily quota'),
  ('admin_rate_limit_exempt', 'false'::jsonb, false, 'Allow admin/owner quota exemption'),
  ('cache_precedence_mode', '"return_cached_any_voice"'::jsonb, true, 'Cache policy mode'),
  ('voice_generation_allowed_on_cache_hit', 'false'::jsonb, true, 'Allow new voice generation on cache hit'),
  ('voice_generation_pro_only', 'false'::jsonb, true, 'Restrict optional voice regeneration to pro'),
  ('max_voice_variants_per_story', '1'::jsonb, true, 'Maximum voice variants when variant generation is enabled'),
  ('default_voice_id', '"Puck"'::jsonb, true, 'Default Gemini voice'),
  ('premium_voice_allowlist', '["Sage","Aoede","Charon","Kore"]'::jsonb, true, 'Voices gated to pro users'),
  ('interstitial_frequency', '3'::jsonb, true, 'Show interstitial every N generations for free plan')
on conflict (key) do nothing;

insert into public.feature_flags (key, enabled, is_public, description)
values
  ('admin_tab_enabled', true, true, 'Enable admin tab rendering for admin users'),
  ('hot_stories_enabled', true, true, 'Enable weekly hot stories tab'),
  ('story_intake_search_enabled', true, true, 'Enable title/query intake mode')
on conflict (key) do nothing;
