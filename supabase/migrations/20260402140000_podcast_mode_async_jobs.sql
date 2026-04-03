-- Podcast Mode + async generation jobs
-- Adds podcast metadata columns, async job queue table, and ad event compatibility.

alter table public.episodes
  add column if not exists generation_mode text not null default 'narration',
  add column if not exists podcast_host_voice_id text,
  add column if not exists podcast_guest_voice_id text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'episodes_generation_mode_check'
  ) then
    alter table public.episodes
      add constraint episodes_generation_mode_check
      check (generation_mode in ('narration', 'podcast'));
  end if;
end;
$$;

create table if not exists public.generation_jobs (
  id uuid primary key default gen_random_uuid(),
  actor_type text not null default 'user',
  actor_key text not null,
  user_id uuid references public.profiles(id) on delete cascade,
  anonymous_device_id text references public.anonymous_usage_counters(device_id) on delete set null,
  request_id text not null,
  canonical_url text not null,
  reddit_url_hash text not null,
  requested_voice_id text not null,
  generation_mode text not null default 'narration',
  podcast_host_voice_id text,
  podcast_guest_voice_id text,
  trigger_source text not null default 'home',
  status text not null default 'queued',
  episode_id uuid references public.episodes(id) on delete set null,
  error_message text,
  retryable boolean not null default true,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint generation_jobs_actor_type_check check (actor_type in ('user', 'anonymous')),
  constraint generation_jobs_actor_identity_check check (
    (actor_type = 'user' and user_id is not null and anonymous_device_id is null)
    or (actor_type = 'anonymous' and user_id is null and anonymous_device_id is not null)
  ),
  constraint generation_jobs_generation_mode_check check (generation_mode in ('narration', 'podcast')),
  constraint generation_jobs_trigger_source_check check (trigger_source in ('home', 'search')),
  constraint generation_jobs_status_check check (status in ('queued', 'running', 'succeeded', 'failed'))
);

create unique index if not exists uq_generation_jobs_actor_request
  on public.generation_jobs(actor_type, actor_key, request_id);

create index if not exists idx_generation_jobs_actor_created
  on public.generation_jobs(actor_type, actor_key, created_at desc);

create index if not exists idx_generation_jobs_status_created
  on public.generation_jobs(status, created_at asc);

create index if not exists idx_generation_jobs_actor_status_created
  on public.generation_jobs(actor_type, actor_key, status, created_at desc);

create index if not exists idx_generation_jobs_hash_created
  on public.generation_jobs(reddit_url_hash, created_at desc);

alter table public.generation_jobs enable row level security;
revoke all on public.generation_jobs from anon, authenticated;
grant select, insert on public.generation_jobs to authenticated, anon;
grant all on public.generation_jobs to service_role;

drop policy if exists "generation_jobs_select_own" on public.generation_jobs;
create policy "generation_jobs_select_own"
  on public.generation_jobs
  for select
  to authenticated, anon
  using (
    (
      (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
      and actor_type = 'user'
      and (select auth.uid()) = user_id
    )
    or (
      (select (auth.jwt() ->> 'is_anonymous')::boolean) is true
      and actor_type = 'anonymous'
      and actor_key = lower(coalesce((select auth.jwt() ->> 'anonymous_device_id'), ''))
    )
  );

drop policy if exists "generation_jobs_insert_own" on public.generation_jobs;
create policy "generation_jobs_insert_own"
  on public.generation_jobs
  for insert
  to authenticated, anon
  with check (
    (
      (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
      and actor_type = 'user'
      and (select auth.uid()) = user_id
      and actor_key = (select auth.uid())::text
      and anonymous_device_id is null
    )
    or (
      (select (auth.jwt() ->> 'is_anonymous')::boolean) is true
      and actor_type = 'anonymous'
      and user_id is null
      and anonymous_device_id is not null
      and actor_key = lower(coalesce((select auth.jwt() ->> 'anonymous_device_id'), ''))
      and anonymous_device_id = lower(coalesce((select auth.jwt() ->> 'anonymous_device_id'), ''))
    )
  );

drop trigger if exists trg_generation_jobs_updated_at on public.generation_jobs;
create trigger trg_generation_jobs_updated_at
before update on public.generation_jobs
for each row execute function public.update_updated_at();

alter table public.playback_ad_events
  alter column episode_id drop not null;

do $$
begin
  alter table public.playback_ad_events
    drop constraint if exists playback_ad_events_event_name_check;
exception
  when undefined_object then
    null;
end;
$$;

alter table public.playback_ad_events
  add constraint playback_ad_events_event_name_check
  check (
    event_name in (
      'preroll_requested',
      'preroll_played',
      'preroll_failed',
      'content_playback_started',
      'generation_reward_ad_requested',
      'generation_reward_ad_loaded',
      'generation_reward_ad_failed',
      'generation_reward_ad_completed'
    )
  );
