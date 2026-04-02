-- GR-01 / GR-11 automation hardening for Hot Stories.
-- Adds scheduler-ready automation, explicit run state machine, and degraded-mode fallback state.

alter table public.curation_runs
  drop constraint if exists curation_runs_status_check;

alter table public.curation_runs
  add constraint curation_runs_status_check
  check (
    status in (
      'queued',
      'harvesting',
      'ranking',
      'publishing',
      'complete',
      'failed',
      'running',
      'completed',
      'cancelled'
    )
  );

alter table public.curation_runs
  add column if not exists trigger_source text not null default 'manual',
  add column if not exists retry_count integer not null default 0 check (retry_count >= 0),
  add column if not exists failure_category text;

alter table public.weekly_collections
  add column if not exists source_run_id uuid references public.curation_runs(id),
  add column if not exists publish_mode text not null default 'manual' check (publish_mode in ('automatic', 'degraded', 'manual')),
  add column if not exists generated_at timestamptz not null default now();

create table if not exists public.hot_story_refresh_state (
  id smallint primary key default 1 check (id = 1),
  mode text not null default 'automatic' check (mode in ('automatic', 'degraded')),
  reason_code text,
  reason_detail text,
  mode_updated_at timestamptz not null default now(),
  in_progress boolean not null default false,
  active_run_id uuid references public.curation_runs(id),
  lock_expires_at timestamptz,
  failure_streak integer not null default 0 check (failure_streak >= 0),
  success_streak integer not null default 0 check (success_streak >= 0),
  last_attempted_run_at timestamptz,
  last_successful_run_at timestamptz,
  fallback_collection_id uuid references public.weekly_collections(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.hot_story_refresh_state (id)
values (1)
on conflict (id) do nothing;

drop trigger if exists trg_hot_story_refresh_state_updated_at on public.hot_story_refresh_state;
create trigger trg_hot_story_refresh_state_updated_at
before update on public.hot_story_refresh_state
for each row execute function public.update_updated_at();

create table if not exists public.hot_story_refresh_transitions (
  id uuid primary key default gen_random_uuid(),
  run_id uuid references public.curation_runs(id),
  previous_mode text not null check (previous_mode in ('automatic', 'degraded')),
  next_mode text not null check (next_mode in ('automatic', 'degraded')),
  reason_code text,
  reason_detail text,
  created_at timestamptz not null default now()
);

create table if not exists public.hot_story_refresh_events (
  id uuid primary key default gen_random_uuid(),
  run_id uuid references public.curation_runs(id),
  event_name text not null check (
    event_name in (
      'hot_stories_run_started',
      'hot_stories_run_completed',
      'hot_stories_run_failed',
      'hot_stories_degraded_entered',
      'hot_stories_degraded_exited'
    )
  ),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_hot_story_refresh_events_created on public.hot_story_refresh_events(created_at desc);
create index if not exists idx_hot_story_refresh_transitions_created on public.hot_story_refresh_transitions(created_at desc);

alter table public.hot_story_refresh_state enable row level security;
alter table public.hot_story_refresh_transitions enable row level security;
alter table public.hot_story_refresh_events enable row level security;

revoke all on public.hot_story_refresh_state from anon, authenticated;
revoke all on public.hot_story_refresh_transitions from anon, authenticated;
revoke all on public.hot_story_refresh_events from anon, authenticated;

grant select on public.hot_story_refresh_state to anon, authenticated;
grant select on public.hot_story_refresh_transitions to authenticated;
grant select on public.hot_story_refresh_events to authenticated;

drop policy if exists "hot_story_refresh_state_public_read" on public.hot_story_refresh_state;
create policy "hot_story_refresh_state_public_read"
  on public.hot_story_refresh_state
  for select
  to anon, authenticated
  using (true);

drop policy if exists "hot_story_refresh_transitions_admin_read" on public.hot_story_refresh_transitions;
create policy "hot_story_refresh_transitions_admin_read"
  on public.hot_story_refresh_transitions
  for select
  to authenticated
  using (public.is_admin_user());

drop policy if exists "hot_story_refresh_events_admin_read" on public.hot_story_refresh_events;
create policy "hot_story_refresh_events_admin_read"
  on public.hot_story_refresh_events
  for select
  to authenticated
  using (public.is_admin_user());

drop view if exists public.weekly_hot_stories_current;

create view public.weekly_hot_stories_current as
select
  c.id as collection_id,
  c.week_start_date,
  c.published_at,
  c.generated_at,
  p.rank,
  p.reason,
  p.subreddit,
  coalesce(e.id::text, p.candidate_id::text) as item_id,
  coalesce(e.title, p.title) as title,
  e.reddit_url,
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

grant select on public.weekly_hot_stories_current to anon, authenticated;

alter view public.weekly_hot_stories_current
  set (security_invoker = true);

insert into public.remote_config (key, value, is_public, description)
values
  ('hot_stories_refresh_hours', '72'::jsonb, true, 'Automatic Hot Stories refresh cadence in hours'),
  ('hot_stories_stale_after_hours', '96'::jsonb, true, 'Feed age threshold where stale warning should be shown'),
  ('hot_stories_retry_max', '2'::jsonb, false, 'Bounded retry count for automated Hot Stories runs'),
  ('hot_stories_retry_base_seconds', '2'::jsonb, false, 'Base retry backoff in seconds for automated Hot Stories runs'),
  ('hot_stories_degraded_enter_failures', '2'::jsonb, false, 'Consecutive failed runs required to enter degraded mode'),
  ('hot_stories_degraded_exit_successes', '2'::jsonb, false, 'Consecutive successful runs required to exit degraded mode'),
  ('hot_stories_degraded_cooldown_hours', '6'::jsonb, false, 'Cooldown between automatic retries while degraded mode is active'),
  ('hot_stories_scheduler_lock_minutes', '20'::jsonb, false, 'Run lock TTL in minutes for automated Hot Stories runs'),
  ('hot_stories_max_sources', '50'::jsonb, false, 'Maximum active curation sources scanned per run'),
  ('hot_stories_max_posts_per_source', '10'::jsonb, false, 'Maximum episodes sampled per curation source'),
  ('hot_stories_candidate_pool_size', '250'::jsonb, false, 'Candidate pool size used during ranking'),
  ('hot_stories_subreddit_diversity_cap', '2'::jsonb, false, 'Maximum picks sourced from the same subreddit in a run'),
  ('hot_stories_min_candidate_count', '5'::jsonb, false, 'Minimum candidates required before publishing')
on conflict (key) do nothing;

insert into public.feature_flags (key, enabled, is_public, description)
values
  ('feature.gr_01.enabled', false, true, 'Gate for automated Hot Stories scheduler and publish pipeline'),
  ('feature.gr_10.enabled', false, true, 'Gate for Hot Stories auto-refetch behavior and refresh CTA removal'),
  ('feature.gr_11.enabled', false, true, 'Gate for Hot Stories degraded fallback behavior during provider instability')
on conflict (key) do nothing;

create or replace function public.hot_stories_refresh_run(
  p_trigger_source text default 'scheduler',
  p_force boolean default false,
  p_requested_by uuid default null,
  p_dry_run boolean default false
)
returns table (
  run_id uuid,
  status text,
  mode text,
  picks_published integer,
  skipped boolean,
  reason text,
  last_successful_run_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_refresh_hours integer := 72;
  v_retry_max integer := 2;
  v_retry_base_seconds integer := 2;
  v_degraded_enter_failures integer := 2;
  v_degraded_exit_successes integer := 2;
  v_degraded_cooldown_hours integer := 6;
  v_lock_minutes integer := 20;
  v_max_sources integer := 50;
  v_max_posts_per_source integer := 10;
  v_candidate_pool_size integer := 250;
  v_subreddit_diversity_cap integer := 2;
  v_min_candidate_count integer := 5;
  v_state public.hot_story_refresh_state%rowtype;
  v_run_id uuid;
  v_collection_id uuid;
  v_week_start_date date;
  v_candidate_count integer := 0;
  v_pick_count integer := 0;
  v_attempt integer := 0;
  v_last_error text := null;
  v_failure_category text := null;
  v_success boolean := false;
  v_mode_before text;
  v_mode_after text;
  v_success_streak integer;
  v_failure_streak integer;
  v_hot_enabled boolean := false;
  v_gr01_enabled boolean := false;
  v_gr11_enabled boolean := false;
begin
  if p_trigger_source not in ('scheduler', 'manual', 'on_demand', 'recovery') then
    p_trigger_source := 'manual';
  end if;

  insert into public.hot_story_refresh_state (id)
  values (1)
  on conflict (id) do nothing;

  select coalesce((select (value #>> '{}')::integer from public.remote_config where key = 'hot_stories_refresh_hours'), 72)
    into v_refresh_hours;
  select coalesce((select (value #>> '{}')::integer from public.remote_config where key = 'hot_stories_retry_max'), 2)
    into v_retry_max;
  select coalesce((select (value #>> '{}')::integer from public.remote_config where key = 'hot_stories_retry_base_seconds'), 2)
    into v_retry_base_seconds;
  select coalesce((select (value #>> '{}')::integer from public.remote_config where key = 'hot_stories_degraded_enter_failures'), 2)
    into v_degraded_enter_failures;
  select coalesce((select (value #>> '{}')::integer from public.remote_config where key = 'hot_stories_degraded_exit_successes'), 2)
    into v_degraded_exit_successes;
  select coalesce((select (value #>> '{}')::integer from public.remote_config where key = 'hot_stories_degraded_cooldown_hours'), 6)
    into v_degraded_cooldown_hours;
  select coalesce((select (value #>> '{}')::integer from public.remote_config where key = 'hot_stories_scheduler_lock_minutes'), 20)
    into v_lock_minutes;
  select coalesce((select (value #>> '{}')::integer from public.remote_config where key = 'hot_stories_max_sources'), 50)
    into v_max_sources;
  select coalesce((select (value #>> '{}')::integer from public.remote_config where key = 'hot_stories_max_posts_per_source'), 10)
    into v_max_posts_per_source;
  select coalesce((select (value #>> '{}')::integer from public.remote_config where key = 'hot_stories_candidate_pool_size'), 250)
    into v_candidate_pool_size;
  select coalesce((select (value #>> '{}')::integer from public.remote_config where key = 'hot_stories_subreddit_diversity_cap'), 2)
    into v_subreddit_diversity_cap;
  select coalesce((select (value #>> '{}')::integer from public.remote_config where key = 'hot_stories_min_candidate_count'), 5)
    into v_min_candidate_count;

  v_refresh_hours := least(greatest(v_refresh_hours, 6), 168);
  v_retry_max := least(greatest(v_retry_max, 0), 4);
  v_retry_base_seconds := least(greatest(v_retry_base_seconds, 1), 30);
  v_degraded_enter_failures := least(greatest(v_degraded_enter_failures, 1), 10);
  v_degraded_exit_successes := least(greatest(v_degraded_exit_successes, 1), 10);
  v_degraded_cooldown_hours := least(greatest(v_degraded_cooldown_hours, 1), 48);
  v_lock_minutes := least(greatest(v_lock_minutes, 5), 120);
  v_max_sources := least(greatest(v_max_sources, 1), 100);
  v_max_posts_per_source := least(greatest(v_max_posts_per_source, 1), 25);
  v_candidate_pool_size := least(greatest(v_candidate_pool_size, 25), 500);
  v_subreddit_diversity_cap := least(greatest(v_subreddit_diversity_cap, 1), 5);
  v_min_candidate_count := least(greatest(v_min_candidate_count, 5), 25);

  select coalesce((select enabled from public.feature_flags where key = 'hot_stories_enabled'), false)
    into v_hot_enabled;
  select coalesce((select enabled from public.feature_flags where key = 'feature.gr_01.enabled'), false)
    into v_gr01_enabled;
  select coalesce((select enabled from public.feature_flags where key = 'feature.gr_11.enabled'), false)
    into v_gr11_enabled;

  select *
  into v_state
  from public.hot_story_refresh_state
  where id = 1
  for update;

  if v_state.in_progress and coalesce(v_state.lock_expires_at, v_now + interval '1 minute') > v_now then
    return query
    select null::uuid, 'skipped'::text, v_state.mode, 0, true, 'run_in_progress'::text, v_state.last_successful_run_at;
    return;
  end if;

  if not p_force and (not v_hot_enabled or not v_gr01_enabled or not v_gr11_enabled) then
    return query
    select null::uuid, 'skipped'::text, v_state.mode, 0, true, 'feature_disabled'::text, v_state.last_successful_run_at;
    return;
  end if;

  if not p_force
     and p_trigger_source = 'scheduler'
     and v_state.mode = 'degraded'
     and v_state.last_attempted_run_at is not null
     and v_state.last_attempted_run_at + make_interval(hours => v_degraded_cooldown_hours) > v_now then
    return query
    select null::uuid, 'skipped'::text, v_state.mode, 0, true, 'degraded_cooldown'::text, v_state.last_successful_run_at;
    return;
  end if;

  if not p_force
     and p_trigger_source = 'scheduler'
     and v_state.last_successful_run_at is not null
     and v_state.last_successful_run_at + make_interval(hours => v_refresh_hours) > v_now then
    return query
    select null::uuid, 'skipped'::text, v_state.mode, 0, true, 'not_due'::text, v_state.last_successful_run_at;
    return;
  end if;

  insert into public.curation_runs (
    status,
    dry_run,
    started_at,
    triggered_by,
    trigger_source,
    diagnostics
  )
  values (
    'queued',
    p_dry_run,
    v_now,
    p_requested_by,
    p_trigger_source,
    jsonb_build_object(
      'triggerSource', p_trigger_source,
      'refreshHours', v_refresh_hours,
      'retryMax', v_retry_max,
      'startedAt', v_now
    )
  )
  returning id into v_run_id;

  update public.hot_story_refresh_state
  set
    in_progress = true,
    active_run_id = v_run_id,
    lock_expires_at = v_now + make_interval(mins => v_lock_minutes),
    last_attempted_run_at = v_now,
    updated_at = v_now
  where id = 1;

  insert into public.hot_story_refresh_events (run_id, event_name, payload)
  values (
    v_run_id,
    'hot_stories_run_started',
    jsonb_build_object(
      'triggerSource', p_trigger_source,
      'dryRun', p_dry_run,
      'mode', v_state.mode
    )
  );

  create temporary table if not exists pg_temp.hot_story_candidates (
    episode_id uuid not null,
    reddit_url_hash text not null,
    subreddit text not null,
    title text not null,
    reddit_url text not null,
    created_at timestamptz not null,
    cache_hit_count bigint not null,
    score numeric not null
  ) on commit drop;

  create temporary table if not exists pg_temp.hot_story_selected (
    rank smallint not null,
    episode_id uuid not null,
    title text not null,
    subreddit text not null,
    reason text not null
  ) on commit drop;

  for v_attempt in 0..v_retry_max loop
    begin
      v_failure_category := null;
      v_last_error := null;

      update public.curation_runs
      set
        status = 'harvesting',
        retry_count = v_attempt,
        diagnostics = coalesce(diagnostics, '{}'::jsonb) || jsonb_build_object(
          'state', 'harvesting',
          'attempt', v_attempt,
          'harvestedAt', now()
        )
      where id = v_run_id;

      truncate table pg_temp.hot_story_candidates;

      insert into pg_temp.hot_story_candidates (
        episode_id,
        reddit_url_hash,
        subreddit,
        title,
        reddit_url,
        created_at,
        cache_hit_count,
        score
      )
      with active_sources as (
        select
          source_type,
          case
            when source_type = 'subreddit' and source_value ilike 'r/%' then lower(source_value)
            when source_type = 'subreddit' then lower(concat('r/', source_value))
            else source_value
          end as normalized_value
        from public.curation_sources
        where is_active = true
        order by weight desc, created_at desc
        limit v_max_sources
      ),
      source_matches as (
        select
          s.source_type,
          s.normalized_value,
          e.id as episode_id,
          e.reddit_url_hash,
          e.subreddit,
          e.title,
          e.reddit_url,
          e.created_at,
          coalesce(e.cache_hit_count, 0) as cache_hit_count,
          row_number() over (
            partition by s.source_type, s.normalized_value
            order by coalesce(e.cache_hit_count, 0) desc, e.created_at desc
          ) as source_rank
        from active_sources s
        join public.episodes e
          on (
            (s.source_type = 'subreddit' and lower(e.subreddit) = s.normalized_value)
            or (s.source_type = 'query' and e.title ilike concat('%', s.normalized_value, '%'))
          )
      ),
      source_limited as (
        select
          episode_id,
          reddit_url_hash,
          subreddit,
          title,
          reddit_url,
          created_at,
          cache_hit_count
        from source_matches
        where source_rank <= v_max_posts_per_source
      ),
      fallback_matches as (
        select
          e.id as episode_id,
          e.reddit_url_hash,
          e.subreddit,
          e.title,
          e.reddit_url,
          e.created_at,
          coalesce(e.cache_hit_count, 0) as cache_hit_count,
          row_number() over (order by coalesce(e.cache_hit_count, 0) desc, e.created_at desc) as fallback_rank
        from public.episodes e
        where not exists (select 1 from active_sources)
      ),
      harvested as (
        select * from source_limited
        union all
        select
          episode_id,
          reddit_url_hash,
          subreddit,
          title,
          reddit_url,
          created_at,
          cache_hit_count
        from fallback_matches
        where fallback_rank <= v_candidate_pool_size
      ),
      deduped as (
        select
          h.*,
          row_number() over (
            partition by h.reddit_url_hash
            order by h.cache_hit_count desc, h.created_at desc, h.episode_id
          ) as hash_rank,
          row_number() over (
            partition by lower(h.subreddit)
            order by h.cache_hit_count desc, h.created_at desc, h.episode_id
          ) as subreddit_rank
        from harvested h
      )
      select
        d.episode_id,
        d.reddit_url_hash,
        d.subreddit,
        d.title,
        d.reddit_url,
        d.created_at,
        d.cache_hit_count,
        (
          least(d.cache_hit_count, 1000)::numeric
          + greatest(
            0::numeric,
            168::numeric - (extract(epoch from (v_now - d.created_at)) / 3600)::numeric
          ) * 0.5
        ) as score
      from deduped d
      where d.hash_rank = 1
        and d.subreddit_rank <= v_subreddit_diversity_cap
      order by score desc, d.created_at desc
      limit v_candidate_pool_size;

      select count(*) into v_candidate_count from pg_temp.hot_story_candidates;
      if v_candidate_count < v_min_candidate_count then
        v_failure_category := 'insufficient_candidates';
        raise exception 'insufficient_candidates';
      end if;

      update public.curation_runs
      set
        status = 'ranking',
        diagnostics = coalesce(diagnostics, '{}'::jsonb) || jsonb_build_object(
          'state', 'ranking',
          'attempt', v_attempt,
          'candidateCount', v_candidate_count
        )
      where id = v_run_id;

      truncate table pg_temp.hot_story_selected;

      insert into pg_temp.hot_story_selected (rank, episode_id, title, subreddit, reason)
      select
        row_number() over (order by c.score desc, c.created_at desc)::smallint as rank,
        c.episode_id,
        c.title,
        c.subreddit,
        format('Selected for strong engagement score %.2f and freshness.', c.score)
      from pg_temp.hot_story_candidates c
      order by c.score desc, c.created_at desc
      limit 5;

      get diagnostics v_pick_count = row_count;
      if v_pick_count < 5 then
        v_failure_category := 'insufficient_ranked_picks';
        raise exception 'insufficient_ranked_picks';
      end if;

      update public.curation_runs
      set
        status = 'publishing',
        diagnostics = coalesce(diagnostics, '{}'::jsonb) || jsonb_build_object(
          'state', 'publishing',
          'attempt', v_attempt,
          'pickCount', v_pick_count
        )
      where id = v_run_id;

      if not p_dry_run then
        v_week_start_date := date_trunc('week', timezone('utc', v_now))::date;

        insert into public.weekly_collections (
          week_start_date,
          status,
          published_at,
          created_by,
          source_run_id,
          publish_mode,
          generated_at
        )
        values (
          v_week_start_date,
          'published',
          v_now,
          p_requested_by,
          v_run_id,
          case when v_state.mode = 'degraded' then 'degraded' else 'automatic' end,
          v_now
        )
        on conflict (week_start_date)
        do update set
          status = excluded.status,
          published_at = excluded.published_at,
          source_run_id = excluded.source_run_id,
          publish_mode = excluded.publish_mode,
          generated_at = excluded.generated_at
        returning id into v_collection_id;

        delete from public.weekly_collection_picks
        where collection_id = v_collection_id;

        insert into public.weekly_collection_picks (
          collection_id,
          rank,
          episode_id,
          candidate_id,
          title,
          subreddit,
          reason
        )
        select
          v_collection_id,
          s.rank,
          s.episode_id,
          null,
          s.title,
          s.subreddit,
          s.reason
        from pg_temp.hot_story_selected s
        order by s.rank;
      else
        v_collection_id := v_state.fallback_collection_id;
      end if;

      v_success := true;
      exit;
    exception
      when others then
        v_last_error := left(sqlerrm, 500);
        if v_failure_category is null then
          v_failure_category := 'pipeline_error';
        end if;

        if v_attempt < v_retry_max then
          perform pg_sleep(v_retry_base_seconds * power(2::numeric, v_attempt));
        end if;
    end;
  end loop;

  if v_success then
    update public.curation_runs
    set
      status = 'complete',
      finished_at = now(),
      retry_count = v_attempt,
      failure_category = null,
      diagnostics = coalesce(diagnostics, '{}'::jsonb) || jsonb_build_object(
        'state', 'complete',
        'completedAt', now(),
        'candidateCount', v_candidate_count,
        'picksPublished', v_pick_count,
        'publicationPath', case when p_dry_run then 'dry-run' else 'automatic' end
      )
    where id = v_run_id;

    v_mode_before := v_state.mode;
    v_mode_after := v_state.mode;
    v_success_streak := 0;

    if v_state.mode = 'degraded' then
      v_success_streak := v_state.success_streak + 1;
      if v_success_streak >= v_degraded_exit_successes then
        v_mode_after := 'automatic';
        v_success_streak := 0;
      end if;
    end if;

    update public.hot_story_refresh_state
    set
      mode = v_mode_after,
      reason_code = case when v_mode_after = 'automatic' then null else reason_code end,
      reason_detail = case when v_mode_after = 'automatic' then null else reason_detail end,
      mode_updated_at = case when v_mode_after <> v_mode_before then now() else mode_updated_at end,
      failure_streak = 0,
      success_streak = v_success_streak,
      last_successful_run_at = now(),
      fallback_collection_id = coalesce(v_collection_id, fallback_collection_id),
      in_progress = false,
      active_run_id = null,
      lock_expires_at = null,
      updated_at = now()
    where id = 1
    returning * into v_state;

    insert into public.hot_story_refresh_events (run_id, event_name, payload)
    values (
      v_run_id,
      'hot_stories_run_completed',
      jsonb_build_object(
        'attempt', v_attempt,
        'candidateCount', v_candidate_count,
        'picksPublished', v_pick_count,
        'mode', v_state.mode,
        'dryRun', p_dry_run
      )
    );

    if v_mode_before <> v_mode_after then
      insert into public.hot_story_refresh_transitions (
        run_id,
        previous_mode,
        next_mode,
        reason_code,
        reason_detail
      )
      values (
        v_run_id,
        v_mode_before,
        v_mode_after,
        'recovered',
        'Automatic mode restored after sustained successful refreshes.'
      );

      insert into public.hot_story_refresh_events (run_id, event_name, payload)
      values (
        v_run_id,
        'hot_stories_degraded_exited',
        jsonb_build_object(
          'previousMode', v_mode_before,
          'nextMode', v_mode_after
        )
      );
    end if;

    return query
    select
      v_run_id,
      'complete'::text,
      v_state.mode,
      v_pick_count,
      false,
      case when p_dry_run then 'dry_run'::text else 'published'::text end,
      v_state.last_successful_run_at;
    return;
  end if;

  update public.curation_runs
  set
    status = 'failed',
    finished_at = now(),
    retry_count = v_retry_max,
    failure_category = coalesce(v_failure_category, 'run_failed'),
    diagnostics = coalesce(diagnostics, '{}'::jsonb) || jsonb_build_object(
      'state', 'failed',
      'failedAt', now(),
      'failureCategory', coalesce(v_failure_category, 'run_failed'),
      'failureMessage', coalesce(v_last_error, 'Hot stories run failed.')
    )
  where id = v_run_id;

  v_mode_before := v_state.mode;
  v_mode_after := v_state.mode;
  v_failure_streak := v_state.failure_streak + 1;

  if v_failure_streak >= v_degraded_enter_failures then
    v_mode_after := 'degraded';
  end if;

  update public.hot_story_refresh_state
  set
    mode = v_mode_after,
    reason_code = case when v_mode_after = 'degraded' then coalesce(v_failure_category, 'run_failed') else reason_code end,
    reason_detail = case when v_mode_after = 'degraded' then coalesce(v_last_error, 'Hot stories run failed.') else reason_detail end,
    mode_updated_at = case when v_mode_after <> v_mode_before then now() else mode_updated_at end,
    failure_streak = v_failure_streak,
    success_streak = 0,
    in_progress = false,
    active_run_id = null,
    lock_expires_at = null,
    updated_at = now()
  where id = 1
  returning * into v_state;

  insert into public.hot_story_refresh_events (run_id, event_name, payload)
  values (
    v_run_id,
    'hot_stories_run_failed',
    jsonb_build_object(
      'failureCategory', coalesce(v_failure_category, 'run_failed'),
      'failureMessage', coalesce(v_last_error, 'Hot stories run failed.'),
      'attempts', v_retry_max + 1,
      'mode', v_state.mode
    )
  );

  if v_mode_before <> v_mode_after then
    insert into public.hot_story_refresh_transitions (
      run_id,
      previous_mode,
      next_mode,
      reason_code,
      reason_detail
    )
    values (
      v_run_id,
      v_mode_before,
      v_mode_after,
      coalesce(v_failure_category, 'run_failed'),
      coalesce(v_last_error, 'Hot stories run failed.')
    );

    insert into public.hot_story_refresh_events (run_id, event_name, payload)
    values (
      v_run_id,
      'hot_stories_degraded_entered',
      jsonb_build_object(
        'previousMode', v_mode_before,
        'nextMode', v_mode_after,
        'failureStreak', v_failure_streak
      )
    );
  end if;

  return query
  select
    v_run_id,
    'failed'::text,
    v_state.mode,
    0,
    false,
    coalesce(v_failure_category, 'run_failed'),
    v_state.last_successful_run_at;
  return;
exception
  when others then
    update public.hot_story_refresh_state
    set
      in_progress = false,
      active_run_id = null,
      lock_expires_at = null,
      updated_at = now()
    where id = 1;
    raise;
end;
$$;

create or replace function public.hot_stories_scheduler_tick()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.hot_stories_refresh_run('scheduler', false, null, false);
end;
$$;

revoke all on function public.hot_stories_refresh_run(text, boolean, uuid, boolean) from public, anon, authenticated;
revoke all on function public.hot_stories_scheduler_tick() from public, anon, authenticated;

grant execute on function public.hot_stories_refresh_run(text, boolean, uuid, boolean) to service_role;
grant execute on function public.hot_stories_scheduler_tick() to service_role;

do $$
begin
  begin
    create extension if not exists pg_cron;
  exception
    when insufficient_privilege then
      null;
    when undefined_file then
      null;
  end;

  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin
      perform cron.schedule(
        'parsecast-hot-stories-hourly',
        '7 * * * *',
        'select public.hot_stories_scheduler_tick();'
      );
    exception
      when unique_violation then
        perform cron.unschedule((select jobid from cron.job where jobname = 'parsecast-hot-stories-hourly' limit 1));
        perform cron.schedule(
          'parsecast-hot-stories-hourly',
          '7 * * * *',
          'select public.hot_stories_scheduler_tick();'
        );
      when undefined_table then
        null;
      when undefined_function then
        null;
    end;
  end if;
end
$$;

