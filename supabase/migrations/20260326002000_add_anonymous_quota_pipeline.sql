-- Anonymous quota + event pipeline that does not depend on profiles rows.

create table if not exists public.anonymous_usage_counters (
  device_id text primary key check (device_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'),
  daily_count integer not null default 0 check (daily_count >= 0),
  daily_limit integer not null default 50 check (daily_limit > 0),
  last_reset_at timestamptz not null default ((date_trunc('day', now() at time zone 'utc')) at time zone 'utc'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.anonymous_generation_usage_ledger (
  id uuid primary key default gen_random_uuid(),
  device_id text not null references public.anonymous_usage_counters(device_id) on delete cascade,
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
  unique (device_id, request_id)
);

create table if not exists public.anonymous_generation_events (
  id uuid primary key default gen_random_uuid(),
  device_id text not null references public.anonymous_usage_counters(device_id) on delete cascade,
  request_id text,
  reddit_url_hash text not null,
  cache_result text not null check (cache_result in ('hit', 'miss')),
  http_status integer not null,
  latency_ms integer not null check (latency_ms >= 0),
  model_used text,
  created_at timestamptz not null default now()
);

create unique index if not exists uq_anonymous_generation_events_device_request
  on public.anonymous_generation_events(device_id, request_id)
  where request_id is not null;

create index if not exists idx_anonymous_generation_events_device_created
  on public.anonymous_generation_events(device_id, created_at desc);

create index if not exists idx_anonymous_generation_usage_device_created
  on public.anonymous_generation_usage_ledger(device_id, created_at desc);

create index if not exists idx_anonymous_generation_usage_hash
  on public.anonymous_generation_usage_ledger(reddit_url_hash);

drop trigger if exists trg_anonymous_usage_counters_updated_at on public.anonymous_usage_counters;
create trigger trg_anonymous_usage_counters_updated_at
before update on public.anonymous_usage_counters
for each row execute function public.update_updated_at();

create or replace function public.reserve_anonymous_generation_quota(
  p_device_id text,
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
  v_counter public.anonymous_usage_counters%rowtype;
  v_existing public.anonymous_generation_usage_ledger%rowtype;
  v_day_start timestamptz := (date_trunc('day', now() at time zone 'utc')) at time zone 'utc';
  v_config_daily_limit integer := 50;
  v_count_cache_hits boolean := true;
  v_count_request boolean := true;
  v_allowed boolean := true;
  v_reason text := null;
begin
  if p_device_id is null or btrim(p_device_id) = '' then
    raise exception 'device_id is required';
  end if;

  if p_device_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    raise exception 'device_id must be a valid UUID';
  end if;

  if p_request_id is null or btrim(p_request_id) = '' then
    raise exception 'request_id is required';
  end if;

  select coalesce((select (value #>> '{}')::integer from public.remote_config where key = 'hard_daily_limit'), 50)
    into v_config_daily_limit;
  select coalesce((select (value #>> '{}')::boolean from public.remote_config where key = 'count_cache_hit_as_usage'), true)
    into v_count_cache_hits;

  select *
    into v_counter
    from public.anonymous_usage_counters
   where device_id = p_device_id
   for update;

  if not found then
    insert into public.anonymous_usage_counters (device_id, daily_limit, last_reset_at)
    values (p_device_id, v_config_daily_limit, v_day_start);

    select *
      into v_counter
      from public.anonymous_usage_counters
     where device_id = p_device_id
     for update;
  end if;

  select *
    into v_existing
    from public.anonymous_generation_usage_ledger
   where device_id = p_device_id
     and request_id = p_request_id;

  if found then
    return query
    select
      v_existing.allowed,
      v_existing.used_today,
      v_existing.daily_limit,
      v_existing.remaining,
      v_counter.last_reset_at + interval '1 day',
      v_existing.denial_reason,
      v_existing.counted_as_usage;
    return;
  end if;

  if v_counter.last_reset_at < v_day_start then
    update public.anonymous_usage_counters
       set daily_count = 0,
           daily_limit = v_config_daily_limit,
           last_reset_at = v_day_start
     where device_id = p_device_id
     returning * into v_counter;
  elsif v_counter.daily_limit <> v_config_daily_limit then
    update public.anonymous_usage_counters
       set daily_limit = v_config_daily_limit
     where device_id = p_device_id
     returning * into v_counter;
  end if;

  v_count_request := case
    when p_is_cache_hit and not v_count_cache_hits then false
    else true
  end;

  if v_count_request and v_counter.daily_count >= v_counter.daily_limit then
    v_allowed := false;
    v_reason := 'quota-hard-cap-reached';
  elsif v_count_request then
    update public.anonymous_usage_counters
       set daily_count = daily_count + 1
     where device_id = p_device_id
     returning * into v_counter;
  end if;

  insert into public.anonymous_generation_usage_ledger (
    device_id,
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
    p_device_id,
    p_request_id,
    p_reddit_url_hash,
    p_is_cache_hit,
    v_count_request,
    v_allowed,
    v_counter.daily_count,
    v_counter.daily_limit,
    greatest(v_counter.daily_limit - v_counter.daily_count, 0),
    v_reason
  );

  return query
  select
    v_allowed,
    v_counter.daily_count,
    v_counter.daily_limit,
    greatest(v_counter.daily_limit - v_counter.daily_count, 0),
    v_counter.last_reset_at + interval '1 day',
    v_reason,
    v_count_request;
end;
$$;

create or replace function public.get_anonymous_generation_quota(
  p_device_id text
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
  v_counter public.anonymous_usage_counters%rowtype;
  v_day_start timestamptz := (date_trunc('day', now() at time zone 'utc')) at time zone 'utc';
  v_config_daily_limit integer := 50;
begin
  if p_device_id is null or btrim(p_device_id) = '' then
    raise exception 'device_id is required';
  end if;

  if p_device_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    raise exception 'device_id must be a valid UUID';
  end if;

  select coalesce((select (value #>> '{}')::integer from public.remote_config where key = 'hard_daily_limit'), 50)
    into v_config_daily_limit;

  select *
    into v_counter
    from public.anonymous_usage_counters
   where device_id = p_device_id
   for update;

  if not found then
    insert into public.anonymous_usage_counters (device_id, daily_limit, last_reset_at)
    values (p_device_id, v_config_daily_limit, v_day_start);

    select *
      into v_counter
      from public.anonymous_usage_counters
     where device_id = p_device_id
     for update;
  end if;

  if v_counter.last_reset_at < v_day_start then
    update public.anonymous_usage_counters
       set daily_count = 0,
           daily_limit = v_config_daily_limit,
           last_reset_at = v_day_start
     where device_id = p_device_id
     returning * into v_counter;
  elsif v_counter.daily_limit <> v_config_daily_limit then
    update public.anonymous_usage_counters
       set daily_limit = v_config_daily_limit
     where device_id = p_device_id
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

alter table public.anonymous_usage_counters enable row level security;
alter table public.anonymous_generation_usage_ledger enable row level security;
alter table public.anonymous_generation_events enable row level security;

revoke all on public.anonymous_usage_counters from anon, authenticated;
revoke all on public.anonymous_generation_usage_ledger from anon, authenticated;
revoke all on public.anonymous_generation_events from anon, authenticated;

grant all on public.anonymous_usage_counters to service_role;
grant all on public.anonymous_generation_usage_ledger to service_role;
grant all on public.anonymous_generation_events to service_role;

revoke all on function public.reserve_anonymous_generation_quota(text, text, text, boolean) from public, anon, authenticated;
revoke all on function public.get_anonymous_generation_quota(text) from public, anon, authenticated;

grant execute on function public.reserve_anonymous_generation_quota(text, text, text, boolean) to service_role;
grant execute on function public.get_anonymous_generation_quota(text) to service_role;
