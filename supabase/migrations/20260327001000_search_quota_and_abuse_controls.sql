-- Search quota + abuse controls for GR-09 and GR-12.

create table if not exists public.search_usage_counters (
  actor_type text not null check (actor_type in ('user', 'anonymous')),
  actor_key text not null,
  daily_count integer not null default 0 check (daily_count >= 0),
  daily_limit integer not null default 30 check (daily_limit > 0),
  last_reset_at timestamptz not null default ((date_trunc('day', now() at time zone 'utc')) at time zone 'utc'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (actor_type, actor_key)
);

create table if not exists public.search_usage_ledger (
  id uuid primary key default gen_random_uuid(),
  actor_type text not null check (actor_type in ('user', 'anonymous')),
  actor_key text not null,
  request_id text not null,
  query_hash text not null,
  subreddit text,
  sort_mode text not null check (sort_mode in ('best', 'hot')),
  allowed boolean not null,
  denial_reason text,
  used_today integer not null check (used_today >= 0),
  daily_limit integer not null check (daily_limit > 0),
  remaining integer not null check (remaining >= 0),
  created_at timestamptz not null default now(),
  unique (actor_type, actor_key, request_id)
);

create table if not exists public.search_request_events (
  id uuid primary key default gen_random_uuid(),
  actor_type text not null check (actor_type in ('user', 'anonymous')),
  actor_key text not null,
  request_id text not null,
  created_at timestamptz not null default now(),
  unique (actor_type, actor_key, request_id)
);

create table if not exists public.search_abuse_blocks (
  actor_type text not null check (actor_type in ('user', 'anonymous')),
  actor_key text not null,
  blocked_until timestamptz not null,
  reason text not null default 'search-abuse-cooldown',
  last_observed_count integer not null default 0 check (last_observed_count >= 0),
  window_seconds integer not null default 30 check (window_seconds > 0),
  threshold integer not null default 18 check (threshold > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (actor_type, actor_key)
);

create table if not exists public.search_abuse_events (
  id uuid primary key default gen_random_uuid(),
  actor_type text not null check (actor_type in ('user', 'anonymous')),
  actor_key text not null,
  request_id text,
  reason text not null,
  blocked_until timestamptz not null,
  observed_count integer not null check (observed_count >= 0),
  window_seconds integer not null check (window_seconds > 0),
  threshold integer not null check (threshold > 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_search_usage_ledger_actor_created
  on public.search_usage_ledger(actor_type, actor_key, created_at desc);

create index if not exists idx_search_usage_ledger_query_hash
  on public.search_usage_ledger(query_hash);

create index if not exists idx_search_request_events_actor_created
  on public.search_request_events(actor_type, actor_key, created_at desc);

create index if not exists idx_search_abuse_events_actor_created
  on public.search_abuse_events(actor_type, actor_key, created_at desc);

drop trigger if exists trg_search_usage_counters_updated_at on public.search_usage_counters;
create trigger trg_search_usage_counters_updated_at
before update on public.search_usage_counters
for each row execute function public.update_updated_at();

drop trigger if exists trg_search_abuse_blocks_updated_at on public.search_abuse_blocks;
create trigger trg_search_abuse_blocks_updated_at
before update on public.search_abuse_blocks
for each row execute function public.update_updated_at();

create or replace function public.resolve_search_daily_limit(
  p_plan_tier text
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_limit integer;
begin
  if p_plan_tier = 'pro' then
    select coalesce(
      (select (value #>> '{}')::integer from public.remote_config where key = 'search_daily_limit_pro'),
      0
    )
      into v_limit;
  else
    select coalesce(
      (select (value #>> '{}')::integer from public.remote_config where key = 'search_daily_limit_free'),
      30
    )
      into v_limit;
  end if;

  if v_limit <= 0 then
    return 2147483647;
  end if;

  return v_limit;
end;
$$;

create or replace function public.get_search_quota(
  p_actor_type text,
  p_actor_key text,
  p_plan_tier text default 'free'
)
returns table (
  used_today integer,
  daily_limit integer,
  remaining integer,
  reset_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_counter public.search_usage_counters%rowtype;
  v_day_start timestamptz := (date_trunc('day', now() at time zone 'utc')) at time zone 'utc';
  v_resolved_limit integer := public.resolve_search_daily_limit(p_plan_tier);
begin
  if p_actor_type not in ('user', 'anonymous') then
    raise exception 'actor_type must be user or anonymous';
  end if;

  if p_actor_key is null or btrim(p_actor_key) = '' then
    raise exception 'actor_key is required';
  end if;

  select *
    into v_counter
    from public.search_usage_counters
   where actor_type = p_actor_type
     and actor_key = p_actor_key
   for update;

  if not found then
    insert into public.search_usage_counters (actor_type, actor_key, daily_limit, last_reset_at)
    values (p_actor_type, p_actor_key, v_resolved_limit, v_day_start)
    returning * into v_counter;
  end if;

  if v_counter.last_reset_at < v_day_start then
    update public.search_usage_counters
       set daily_count = 0,
           daily_limit = v_resolved_limit,
           last_reset_at = v_day_start
     where actor_type = p_actor_type
       and actor_key = p_actor_key
     returning * into v_counter;
  elsif v_counter.daily_limit <> v_resolved_limit then
    update public.search_usage_counters
       set daily_limit = v_resolved_limit
     where actor_type = p_actor_type
       and actor_key = p_actor_key
     returning * into v_counter;
  end if;

  return query
  select
    v_counter.daily_count,
    v_counter.daily_limit,
    greatest(v_counter.daily_limit - v_counter.daily_count, 0),
    v_counter.last_reset_at + interval '1 day';
end;
$$;

create or replace function public.reserve_search_quota(
  p_actor_type text,
  p_actor_key text,
  p_plan_tier text,
  p_request_id text,
  p_query_hash text,
  p_subreddit text,
  p_sort_mode text
)
returns table (
  allowed boolean,
  used_today integer,
  daily_limit integer,
  remaining integer,
  reset_at timestamptz,
  denial_reason text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_counter public.search_usage_counters%rowtype;
  v_existing public.search_usage_ledger%rowtype;
  v_day_start timestamptz := (date_trunc('day', now() at time zone 'utc')) at time zone 'utc';
  v_resolved_limit integer := public.resolve_search_daily_limit(p_plan_tier);
  v_allowed boolean := true;
  v_denial_reason text := null;
begin
  if p_actor_type not in ('user', 'anonymous') then
    raise exception 'actor_type must be user or anonymous';
  end if;

  if p_actor_key is null or btrim(p_actor_key) = '' then
    raise exception 'actor_key is required';
  end if;

  if p_request_id is null or btrim(p_request_id) = '' then
    raise exception 'request_id is required';
  end if;

  if p_query_hash is null or btrim(p_query_hash) = '' then
    raise exception 'query_hash is required';
  end if;

  if p_sort_mode not in ('best', 'hot') then
    raise exception 'sort_mode must be best or hot';
  end if;

  select *
    into v_counter
    from public.search_usage_counters
   where actor_type = p_actor_type
     and actor_key = p_actor_key
   for update;

  if not found then
    insert into public.search_usage_counters (actor_type, actor_key, daily_limit, last_reset_at)
    values (p_actor_type, p_actor_key, v_resolved_limit, v_day_start)
    returning * into v_counter;
  end if;

  select *
    into v_existing
    from public.search_usage_ledger
   where actor_type = p_actor_type
     and actor_key = p_actor_key
     and request_id = p_request_id;

  if found then
    return query
    select
      v_existing.allowed,
      v_existing.used_today,
      v_existing.daily_limit,
      v_existing.remaining,
      v_counter.last_reset_at + interval '1 day',
      v_existing.denial_reason;
    return;
  end if;

  if v_counter.last_reset_at < v_day_start then
    update public.search_usage_counters
       set daily_count = 0,
           daily_limit = v_resolved_limit,
           last_reset_at = v_day_start
     where actor_type = p_actor_type
       and actor_key = p_actor_key
     returning * into v_counter;
  elsif v_counter.daily_limit <> v_resolved_limit then
    update public.search_usage_counters
       set daily_limit = v_resolved_limit
     where actor_type = p_actor_type
       and actor_key = p_actor_key
     returning * into v_counter;
  end if;

  if v_counter.daily_count >= v_counter.daily_limit then
    v_allowed := false;
    v_denial_reason := 'search-quota-reached';
  else
    update public.search_usage_counters
       set daily_count = daily_count + 1
     where actor_type = p_actor_type
       and actor_key = p_actor_key
     returning * into v_counter;
  end if;

  insert into public.search_usage_ledger (
    actor_type,
    actor_key,
    request_id,
    query_hash,
    subreddit,
    sort_mode,
    allowed,
    denial_reason,
    used_today,
    daily_limit,
    remaining
  )
  values (
    p_actor_type,
    p_actor_key,
    p_request_id,
    p_query_hash,
    nullif(btrim(p_subreddit), ''),
    p_sort_mode,
    v_allowed,
    v_denial_reason,
    v_counter.daily_count,
    v_counter.daily_limit,
    greatest(v_counter.daily_limit - v_counter.daily_count, 0)
  );

  return query
  select
    v_allowed,
    v_counter.daily_count,
    v_counter.daily_limit,
    greatest(v_counter.daily_limit - v_counter.daily_count, 0),
    v_counter.last_reset_at + interval '1 day',
    v_denial_reason;
end;
$$;

create or replace function public.check_search_abuse(
  p_actor_type text,
  p_actor_key text,
  p_request_id text
)
returns table (
  allowed boolean,
  blocked_until timestamptz,
  denial_reason text,
  observed_count integer,
  window_seconds integer,
  threshold integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_window_seconds integer := 30;
  v_threshold integer := 18;
  v_block_seconds integer := 120;
  v_blocked_until timestamptz;
  v_observed_count integer := 0;
  v_active_block public.search_abuse_blocks%rowtype;
  v_denial_reason text := 'search-abuse-cooldown';
begin
  if p_actor_type not in ('user', 'anonymous') then
    raise exception 'actor_type must be user or anonymous';
  end if;

  if p_actor_key is null or btrim(p_actor_key) = '' then
    raise exception 'actor_key is required';
  end if;

  if p_request_id is null or btrim(p_request_id) = '' then
    raise exception 'request_id is required';
  end if;

  select coalesce(
    (select (value #>> '{}')::integer from public.remote_config where key = 'search_abuse_window_seconds'),
    30
  )
    into v_window_seconds;

  select coalesce(
    (select (value #>> '{}')::integer from public.remote_config where key = 'search_abuse_threshold'),
    18
  )
    into v_threshold;

  select coalesce(
    (select (value #>> '{}')::integer from public.remote_config where key = 'search_abuse_block_seconds'),
    120
  )
    into v_block_seconds;

  v_window_seconds := greatest(v_window_seconds, 5);
  v_threshold := greatest(v_threshold, 5);
  v_block_seconds := greatest(v_block_seconds, 10);

  select *
    into v_active_block
    from public.search_abuse_blocks
   where actor_type = p_actor_type
     and actor_key = p_actor_key
   for update;

  if found and v_active_block.blocked_until > v_now then
    return query
    select
      false,
      v_active_block.blocked_until,
      v_active_block.reason,
      v_active_block.last_observed_count,
      v_active_block.window_seconds,
      v_active_block.threshold;
    return;
  end if;

  if found and v_active_block.blocked_until <= v_now then
    delete from public.search_abuse_blocks
     where actor_type = p_actor_type
       and actor_key = p_actor_key;
  end if;

  insert into public.search_request_events (actor_type, actor_key, request_id)
  values (p_actor_type, p_actor_key, p_request_id)
  on conflict (actor_type, actor_key, request_id) do nothing;

  select count(*)
    into v_observed_count
    from public.search_request_events
   where actor_type = p_actor_type
     and actor_key = p_actor_key
     and created_at >= (v_now - make_interval(secs => v_window_seconds));

  delete from public.search_request_events
   where actor_type = p_actor_type
     and actor_key = p_actor_key
     and created_at < (v_now - make_interval(secs => greatest(v_window_seconds * 6, 240)));

  if v_observed_count > v_threshold then
    v_blocked_until := v_now + make_interval(secs => v_block_seconds);

    insert into public.search_abuse_blocks (
      actor_type,
      actor_key,
      blocked_until,
      reason,
      last_observed_count,
      window_seconds,
      threshold
    )
    values (
      p_actor_type,
      p_actor_key,
      v_blocked_until,
      v_denial_reason,
      v_observed_count,
      v_window_seconds,
      v_threshold
    )
    on conflict (actor_type, actor_key) do update
      set blocked_until = excluded.blocked_until,
          reason = excluded.reason,
          last_observed_count = excluded.last_observed_count,
          window_seconds = excluded.window_seconds,
          threshold = excluded.threshold;

    insert into public.search_abuse_events (
      actor_type,
      actor_key,
      request_id,
      reason,
      blocked_until,
      observed_count,
      window_seconds,
      threshold
    )
    values (
      p_actor_type,
      p_actor_key,
      p_request_id,
      v_denial_reason,
      v_blocked_until,
      v_observed_count,
      v_window_seconds,
      v_threshold
    );

    return query
    select
      false,
      v_blocked_until,
      v_denial_reason,
      v_observed_count,
      v_window_seconds,
      v_threshold;
    return;
  end if;

  return query
  select
    true,
    null::timestamptz,
    null::text,
    v_observed_count,
    v_window_seconds,
    v_threshold;
end;
$$;

alter table public.search_usage_counters enable row level security;
alter table public.search_usage_ledger enable row level security;
alter table public.search_request_events enable row level security;
alter table public.search_abuse_blocks enable row level security;
alter table public.search_abuse_events enable row level security;

revoke all on public.search_usage_counters from anon, authenticated;
revoke all on public.search_usage_ledger from anon, authenticated;
revoke all on public.search_request_events from anon, authenticated;
revoke all on public.search_abuse_blocks from anon, authenticated;
revoke all on public.search_abuse_events from anon, authenticated;

grant all on public.search_usage_counters to service_role;
grant all on public.search_usage_ledger to service_role;
grant all on public.search_request_events to service_role;
grant all on public.search_abuse_blocks to service_role;
grant all on public.search_abuse_events to service_role;

revoke all on function public.resolve_search_daily_limit(text) from public, anon, authenticated;
revoke all on function public.get_search_quota(text, text, text) from public, anon, authenticated;
revoke all on function public.reserve_search_quota(text, text, text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.check_search_abuse(text, text, text) from public, anon, authenticated;

grant execute on function public.resolve_search_daily_limit(text) to service_role;
grant execute on function public.get_search_quota(text, text, text) to service_role;
grant execute on function public.reserve_search_quota(text, text, text, text, text, text, text) to service_role;
grant execute on function public.check_search_abuse(text, text, text) to service_role;

insert into public.remote_config (key, value, is_public, description)
values
  ('search_daily_limit_free', '30'::jsonb, true, 'Daily in-app search limit for free tier'),
  ('search_daily_limit_pro', '0'::jsonb, true, 'Daily in-app search limit for pro tier (0 = unlimited)'),
  ('search_results_limit', '20'::jsonb, true, 'Maximum number of story search results per request'),
  ('search_abuse_window_seconds', '30'::jsonb, false, 'Rolling abuse detection window for search requests'),
  ('search_abuse_threshold', '18'::jsonb, false, 'Max search requests allowed in abuse window before cooldown'),
  ('search_abuse_block_seconds', '120'::jsonb, false, 'Cooldown duration in seconds when abuse threshold is exceeded'),
  ('search_query_retry_max', '1'::jsonb, false, 'Bounded retry count for transient search query failures'),
  ('search_query_retry_delay_ms', '120'::jsonb, false, 'Delay between bounded search retries in milliseconds')
on conflict (key) do nothing;

insert into public.feature_flags (key, enabled, is_public, description)
values
  ('feature.gr_02.enabled', false, true, 'Gate for placing Hot Stories under the Home URL CTA'),
  ('feature.gr_08.enabled', false, true, 'Gate for removing the Home top-right initials icon'),
  ('feature.gr_09.enabled', false, true, 'Gate for in-app story search with subreddit and best/hot sorting'),
  ('feature.gr_12.enabled', false, true, 'Gate for search fair-use quota and abuse-protection controls')
on conflict (key) do nothing;
