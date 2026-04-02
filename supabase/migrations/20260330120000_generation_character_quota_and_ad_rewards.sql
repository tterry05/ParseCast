-- Character-based generation quota + ad-reward top-ups.

alter table public.profiles
  add column if not exists daily_chars_used integer not null default 0 check (daily_chars_used >= 0),
  add column if not exists daily_char_limit integer not null default 20000 check (daily_char_limit > 0),
  add column if not exists ad_reward_chars integer not null default 0 check (ad_reward_chars >= 0),
  add column if not exists ad_reward_counter integer not null default 0 check (ad_reward_counter >= 0);

alter table public.anonymous_usage_counters
  add column if not exists daily_chars_used integer not null default 0 check (daily_chars_used >= 0),
  add column if not exists daily_char_limit integer not null default 20000 check (daily_char_limit > 0),
  add column if not exists ad_reward_chars integer not null default 0 check (ad_reward_chars >= 0),
  add column if not exists ad_reward_counter integer not null default 0 check (ad_reward_counter >= 0);

create table if not exists public.generation_character_usage_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  request_id text not null,
  reddit_url_hash text not null,
  input_chars integer not null check (input_chars >= 0),
  is_cache_hit boolean not null default false,
  counted_as_usage boolean not null default true,
  allowed boolean not null,
  chars_used_today integer not null check (chars_used_today >= 0),
  char_limit integer not null check (char_limit > 0),
  ad_reward_chars integer not null check (ad_reward_chars >= 0),
  total_budget integer not null check (total_budget >= 0),
  remaining integer not null check (remaining >= 0),
  denial_reason text,
  created_at timestamptz not null default now(),
  unique (user_id, request_id)
);

create table if not exists public.anonymous_character_usage_ledger (
  id uuid primary key default gen_random_uuid(),
  device_id text not null references public.anonymous_usage_counters(device_id) on delete cascade,
  request_id text not null,
  reddit_url_hash text not null,
  input_chars integer not null check (input_chars >= 0),
  is_cache_hit boolean not null default false,
  counted_as_usage boolean not null default true,
  allowed boolean not null,
  chars_used_today integer not null check (chars_used_today >= 0),
  char_limit integer not null check (char_limit > 0),
  ad_reward_chars integer not null check (ad_reward_chars >= 0),
  total_budget integer not null check (total_budget >= 0),
  remaining integer not null check (remaining >= 0),
  denial_reason text,
  created_at timestamptz not null default now(),
  unique (device_id, request_id)
);

create table if not exists public.ad_reward_events (
  id uuid primary key default gen_random_uuid(),
  request_id text not null,
  actor_type text not null check (actor_type in ('user', 'anonymous')),
  actor_key text not null,
  user_id uuid references public.profiles(id) on delete set null,
  anonymous_device_id text references public.anonymous_usage_counters(device_id) on delete set null,
  reward_chars integer not null check (reward_chars > 0),
  ad_network text,
  ad_unit_id text,
  placement text,
  created_at timestamptz not null default now(),
  unique (actor_type, actor_key, request_id)
);

create index if not exists idx_generation_character_usage_ledger_user_created
  on public.generation_character_usage_ledger(user_id, created_at desc);

create index if not exists idx_anonymous_character_usage_ledger_device_created
  on public.anonymous_character_usage_ledger(device_id, created_at desc);

create index if not exists idx_ad_reward_events_actor_created
  on public.ad_reward_events(actor_type, actor_key, created_at desc);

alter table public.generation_character_usage_ledger enable row level security;
alter table public.anonymous_character_usage_ledger enable row level security;
alter table public.ad_reward_events enable row level security;

revoke all on public.generation_character_usage_ledger from anon, authenticated;
revoke all on public.anonymous_character_usage_ledger from anon, authenticated;
revoke all on public.ad_reward_events from anon, authenticated;

grant all on public.generation_character_usage_ledger to service_role;
grant all on public.anonymous_character_usage_ledger to service_role;
grant all on public.ad_reward_events to service_role;

create or replace function public._configured_generation_char_limit(p_plan_tier text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_free_limit integer := 20000;
  v_pro_limit integer := 2147483647;
begin
  select coalesce((select (value #>> '{}')::integer from public.remote_config where key = 'free_daily_char_limit'), 20000)
    into v_free_limit;
  select coalesce((select (value #>> '{}')::integer from public.remote_config where key = 'pro_daily_char_limit'), 2147483647)
    into v_pro_limit;

  if p_plan_tier = 'pro' then
    return greatest(v_pro_limit, 1);
  end if;

  return greatest(v_free_limit, 1);
end;
$$;

create or replace function public.reserve_generation_char_quota(
  p_user_id uuid,
  p_request_id text,
  p_reddit_url_hash text,
  p_input_chars integer,
  p_is_cache_hit boolean
)
returns table (
  allowed boolean,
  chars_used_today integer,
  char_limit integer,
  ad_reward_chars integer,
  total_budget integer,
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
  v_existing public.generation_character_usage_ledger%rowtype;
  v_day_start timestamptz := (date_trunc('day', now() at time zone 'utc')) at time zone 'utc';
  v_count_cache_hits boolean := true;
  v_admin_rate_limit_exempt boolean := false;
  v_is_admin_or_owner boolean := false;
  v_count_request boolean := true;
  v_char_cost integer := greatest(coalesce(p_input_chars, 0), 0);
  v_allowed boolean := true;
  v_reason text := null;
  v_plan_tier text := 'free';
  v_char_limit integer := 20000;
  v_total_budget integer := 0;
  v_remaining integer := 0;
begin
  if p_request_id is null or btrim(p_request_id) = '' then
    raise exception 'request_id is required';
  end if;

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
    v_char_limit := public._configured_generation_char_limit('free');
    insert into public.profiles (id, daily_limit, daily_char_limit, last_reset_at)
    values (p_user_id, 50, v_char_limit, v_day_start);

    select *
      into v_profile
      from public.profiles
     where id = p_user_id
     for update;
  end if;

  select *
    into v_existing
    from public.generation_character_usage_ledger
   where user_id = p_user_id
     and request_id = p_request_id;

  if found then
    return query
    select
      v_existing.allowed,
      v_existing.chars_used_today,
      v_existing.char_limit,
      v_existing.ad_reward_chars,
      v_existing.total_budget,
      v_existing.remaining,
      v_profile.last_reset_at + interval '1 day',
      v_existing.denial_reason,
      v_existing.counted_as_usage;
    return;
  end if;

  if v_profile.last_reset_at < v_day_start then
    update public.profiles
       set daily_count = 0,
           daily_chars_used = 0,
           ad_reward_chars = 0,
           daily_char_limit = public._configured_generation_char_limit(coalesce(plan_tier, 'free')),
           last_reset_at = v_day_start
     where id = p_user_id
     returning * into v_profile;
  else
    update public.profiles
       set daily_char_limit = public._configured_generation_char_limit(coalesce(plan_tier, 'free'))
     where id = p_user_id
     returning * into v_profile;
  end if;

  v_plan_tier := coalesce(v_profile.plan_tier, 'free');
  v_char_limit := coalesce(v_profile.daily_char_limit, public._configured_generation_char_limit(v_plan_tier));
  v_is_admin_or_owner := v_profile.role in ('admin', 'owner');
  v_count_request := case
    when v_is_admin_or_owner and v_admin_rate_limit_exempt then false
    when p_is_cache_hit and not v_count_cache_hits then false
    else true
  end;

  v_total_budget := greatest(v_char_limit, 0) + greatest(v_profile.ad_reward_chars, 0);

  if v_count_request and (v_profile.daily_chars_used + v_char_cost) > v_total_budget then
    v_allowed := false;
    v_reason := 'quota-char-budget-reached';
  elsif v_count_request then
    update public.profiles
       set daily_chars_used = daily_chars_used + v_char_cost,
           daily_count = daily_count + 1
     where id = p_user_id
     returning * into v_profile;

    v_char_limit := coalesce(v_profile.daily_char_limit, v_char_limit);
    v_total_budget := greatest(v_char_limit, 0) + greatest(v_profile.ad_reward_chars, 0);
  end if;

  v_remaining := greatest(v_total_budget - v_profile.daily_chars_used, 0);

  insert into public.generation_character_usage_ledger (
    user_id,
    request_id,
    reddit_url_hash,
    input_chars,
    is_cache_hit,
    counted_as_usage,
    allowed,
    chars_used_today,
    char_limit,
    ad_reward_chars,
    total_budget,
    remaining,
    denial_reason
  )
  values (
    p_user_id,
    p_request_id,
    p_reddit_url_hash,
    v_char_cost,
    p_is_cache_hit,
    v_count_request,
    v_allowed,
    v_profile.daily_chars_used,
    v_char_limit,
    v_profile.ad_reward_chars,
    v_total_budget,
    v_remaining,
    v_reason
  );

  return query
  select
    v_allowed,
    v_profile.daily_chars_used,
    v_char_limit,
    v_profile.ad_reward_chars,
    v_total_budget,
    v_remaining,
    v_profile.last_reset_at + interval '1 day',
    v_reason,
    v_count_request;
end;
$$;

create or replace function public.reserve_anonymous_generation_char_quota(
  p_device_id text,
  p_request_id text,
  p_reddit_url_hash text,
  p_input_chars integer,
  p_is_cache_hit boolean
)
returns table (
  allowed boolean,
  chars_used_today integer,
  char_limit integer,
  ad_reward_chars integer,
  total_budget integer,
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
  v_existing public.anonymous_character_usage_ledger%rowtype;
  v_day_start timestamptz := (date_trunc('day', now() at time zone 'utc')) at time zone 'utc';
  v_count_cache_hits boolean := true;
  v_count_request boolean := true;
  v_char_cost integer := greatest(coalesce(p_input_chars, 0), 0);
  v_allowed boolean := true;
  v_reason text := null;
  v_char_limit integer := 20000;
  v_total_budget integer := 0;
  v_remaining integer := 0;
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

  select coalesce((select (value #>> '{}')::boolean from public.remote_config where key = 'count_cache_hit_as_usage'), true)
    into v_count_cache_hits;

  select *
    into v_counter
    from public.anonymous_usage_counters
   where device_id = p_device_id
   for update;

  if not found then
    v_char_limit := public._configured_generation_char_limit('free');
    insert into public.anonymous_usage_counters (device_id, daily_limit, daily_char_limit, last_reset_at)
    values (p_device_id, 50, v_char_limit, v_day_start);

    select *
      into v_counter
      from public.anonymous_usage_counters
     where device_id = p_device_id
     for update;
  end if;

  select *
    into v_existing
    from public.anonymous_character_usage_ledger
   where device_id = p_device_id
     and request_id = p_request_id;

  if found then
    return query
    select
      v_existing.allowed,
      v_existing.chars_used_today,
      v_existing.char_limit,
      v_existing.ad_reward_chars,
      v_existing.total_budget,
      v_existing.remaining,
      v_counter.last_reset_at + interval '1 day',
      v_existing.denial_reason,
      v_existing.counted_as_usage;
    return;
  end if;

  if v_counter.last_reset_at < v_day_start then
    update public.anonymous_usage_counters
       set daily_count = 0,
           daily_chars_used = 0,
           ad_reward_chars = 0,
           daily_char_limit = public._configured_generation_char_limit('free'),
           last_reset_at = v_day_start
     where device_id = p_device_id
     returning * into v_counter;
  else
    update public.anonymous_usage_counters
       set daily_char_limit = public._configured_generation_char_limit('free')
     where device_id = p_device_id
     returning * into v_counter;
  end if;

  v_char_limit := coalesce(v_counter.daily_char_limit, public._configured_generation_char_limit('free'));

  v_count_request := case
    when p_is_cache_hit and not v_count_cache_hits then false
    else true
  end;

  v_total_budget := greatest(v_char_limit, 0) + greatest(v_counter.ad_reward_chars, 0);

  if v_count_request and (v_counter.daily_chars_used + v_char_cost) > v_total_budget then
    v_allowed := false;
    v_reason := 'quota-char-budget-reached';
  elsif v_count_request then
    update public.anonymous_usage_counters
       set daily_chars_used = daily_chars_used + v_char_cost,
           daily_count = daily_count + 1
     where device_id = p_device_id
     returning * into v_counter;

    v_char_limit := coalesce(v_counter.daily_char_limit, v_char_limit);
    v_total_budget := greatest(v_char_limit, 0) + greatest(v_counter.ad_reward_chars, 0);
  end if;

  v_remaining := greatest(v_total_budget - v_counter.daily_chars_used, 0);

  insert into public.anonymous_character_usage_ledger (
    device_id,
    request_id,
    reddit_url_hash,
    input_chars,
    is_cache_hit,
    counted_as_usage,
    allowed,
    chars_used_today,
    char_limit,
    ad_reward_chars,
    total_budget,
    remaining,
    denial_reason
  )
  values (
    p_device_id,
    p_request_id,
    p_reddit_url_hash,
    v_char_cost,
    p_is_cache_hit,
    v_count_request,
    v_allowed,
    v_counter.daily_chars_used,
    v_char_limit,
    v_counter.ad_reward_chars,
    v_total_budget,
    v_remaining,
    v_reason
  );

  return query
  select
    v_allowed,
    v_counter.daily_chars_used,
    v_char_limit,
    v_counter.ad_reward_chars,
    v_total_budget,
    v_remaining,
    v_counter.last_reset_at + interval '1 day',
    v_reason,
    v_count_request;
end;
$$;

create or replace function public.get_anonymous_generation_char_quota(
  p_device_id text
)
returns table (
  chars_used_today integer,
  char_limit integer,
  ad_reward_chars integer,
  total_budget integer,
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
  v_char_limit integer := public._configured_generation_char_limit('free');
  v_total_budget integer := 0;
begin
  if p_device_id is null or btrim(p_device_id) = '' then
    raise exception 'device_id is required';
  end if;

  if p_device_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    raise exception 'device_id must be a valid UUID';
  end if;

  select *
    into v_counter
    from public.anonymous_usage_counters
   where device_id = p_device_id
   for update;

  if not found then
    insert into public.anonymous_usage_counters (device_id, daily_limit, daily_char_limit, last_reset_at)
    values (p_device_id, 50, v_char_limit, v_day_start);

    select *
      into v_counter
      from public.anonymous_usage_counters
     where device_id = p_device_id
     for update;
  end if;

  if v_counter.last_reset_at < v_day_start then
    update public.anonymous_usage_counters
       set daily_count = 0,
           daily_chars_used = 0,
           ad_reward_chars = 0,
           daily_char_limit = public._configured_generation_char_limit('free'),
           last_reset_at = v_day_start
     where device_id = p_device_id
     returning * into v_counter;
  else
    update public.anonymous_usage_counters
       set daily_char_limit = public._configured_generation_char_limit('free')
     where device_id = p_device_id
     returning * into v_counter;
  end if;

  v_total_budget := greatest(v_counter.daily_char_limit, 0) + greatest(v_counter.ad_reward_chars, 0);

  return query
  select
    v_counter.daily_chars_used,
    v_counter.daily_char_limit,
    v_counter.ad_reward_chars,
    v_total_budget,
    greatest(v_total_budget - v_counter.daily_chars_used, 0),
    v_counter.last_reset_at + interval '1 day';
end;
$$;

create or replace function public.reward_generation_char_quota(
  p_actor_type text,
  p_user_id uuid,
  p_device_id text,
  p_request_id text,
  p_reward_chars integer,
  p_ad_network text default null,
  p_ad_unit_id text default null,
  p_placement text default null
)
returns table (
  chars_used_today integer,
  char_limit integer,
  ad_reward_chars integer,
  total_budget integer,
  remaining integer,
  reset_at timestamptz,
  reward_applied boolean
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_day_start timestamptz := (date_trunc('day', now() at time zone 'utc')) at time zone 'utc';
  v_reward integer := greatest(coalesce(p_reward_chars, 0), 0);
  v_profile public.profiles%rowtype;
  v_counter public.anonymous_usage_counters%rowtype;
  v_actor_key text;
  v_inserted_event public.ad_reward_events%rowtype;
  v_char_limit integer;
  v_total_budget integer;
begin
  if p_request_id is null or btrim(p_request_id) = '' then
    raise exception 'request_id is required';
  end if;

  if v_reward <= 0 then
    raise exception 'reward_chars must be positive';
  end if;

  if p_actor_type not in ('user', 'anonymous') then
    raise exception 'actor_type must be user or anonymous';
  end if;

  if p_actor_type = 'user' then
    if p_user_id is null then
      raise exception 'user_id is required for user actor';
    end if;
    v_actor_key := p_user_id::text;
  else
    if p_device_id is null or btrim(p_device_id) = '' then
      raise exception 'device_id is required for anonymous actor';
    end if;
    if p_device_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
      raise exception 'device_id must be a valid UUID';
    end if;
    v_actor_key := lower(btrim(p_device_id));
  end if;

  insert into public.ad_reward_events (
    request_id,
    actor_type,
    actor_key,
    user_id,
    anonymous_device_id,
    reward_chars,
    ad_network,
    ad_unit_id,
    placement
  )
  values (
    p_request_id,
    p_actor_type,
    v_actor_key,
    p_user_id,
    p_device_id,
    v_reward,
    p_ad_network,
    p_ad_unit_id,
    p_placement
  )
  on conflict (actor_type, actor_key, request_id)
  do nothing
  returning * into v_inserted_event;

  if p_actor_type = 'user' then
    select *
      into v_profile
      from public.profiles
     where id = p_user_id
     for update;

    if not found then
      insert into public.profiles (id, daily_limit, daily_char_limit, last_reset_at)
      values (p_user_id, 50, public._configured_generation_char_limit('free'), v_day_start);

      select *
        into v_profile
        from public.profiles
       where id = p_user_id
       for update;
    end if;

    if v_profile.last_reset_at < v_day_start then
      update public.profiles
         set daily_count = 0,
             daily_chars_used = 0,
             ad_reward_chars = 0,
             daily_char_limit = public._configured_generation_char_limit(coalesce(plan_tier, 'free')),
             last_reset_at = v_day_start
       where id = p_user_id
       returning * into v_profile;
    else
      update public.profiles
         set daily_char_limit = public._configured_generation_char_limit(coalesce(plan_tier, 'free'))
       where id = p_user_id
       returning * into v_profile;
    end if;

    if v_inserted_event.id is not null then
      update public.profiles
         set ad_reward_chars = ad_reward_chars + v_reward,
             ad_reward_counter = ad_reward_counter + 1
       where id = p_user_id
       returning * into v_profile;
    end if;

    v_char_limit := greatest(v_profile.daily_char_limit, 0);
    v_total_budget := v_char_limit + greatest(v_profile.ad_reward_chars, 0);

    return query
    select
      v_profile.daily_chars_used,
      v_char_limit,
      v_profile.ad_reward_chars,
      v_total_budget,
      greatest(v_total_budget - v_profile.daily_chars_used, 0),
      v_profile.last_reset_at + interval '1 day',
      v_inserted_event.id is not null;

    return;
  end if;

  select *
    into v_counter
    from public.anonymous_usage_counters
   where device_id = p_device_id
   for update;

  if not found then
    insert into public.anonymous_usage_counters (device_id, daily_limit, daily_char_limit, last_reset_at)
    values (p_device_id, 50, public._configured_generation_char_limit('free'), v_day_start);

    select *
      into v_counter
      from public.anonymous_usage_counters
     where device_id = p_device_id
     for update;
  end if;

  if v_counter.last_reset_at < v_day_start then
    update public.anonymous_usage_counters
       set daily_count = 0,
           daily_chars_used = 0,
           ad_reward_chars = 0,
           daily_char_limit = public._configured_generation_char_limit('free'),
           last_reset_at = v_day_start
     where device_id = p_device_id
     returning * into v_counter;
  else
    update public.anonymous_usage_counters
       set daily_char_limit = public._configured_generation_char_limit('free')
     where device_id = p_device_id
     returning * into v_counter;
  end if;

  if v_inserted_event.id is not null then
    update public.anonymous_usage_counters
       set ad_reward_chars = ad_reward_chars + v_reward,
           ad_reward_counter = ad_reward_counter + 1
     where device_id = p_device_id
     returning * into v_counter;
  end if;

  v_char_limit := greatest(v_counter.daily_char_limit, 0);
  v_total_budget := v_char_limit + greatest(v_counter.ad_reward_chars, 0);

  return query
  select
    v_counter.daily_chars_used,
    v_char_limit,
    v_counter.ad_reward_chars,
    v_total_budget,
    greatest(v_total_budget - v_counter.daily_chars_used, 0),
    v_counter.last_reset_at + interval '1 day',
    v_inserted_event.id is not null;
end;
$$;

create or replace function public.get_generation_char_quota(
  p_user_id uuid
)
returns table (
  chars_used_today integer,
  char_limit integer,
  ad_reward_chars integer,
  total_budget integer,
  remaining integer,
  reset_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile public.profiles%rowtype;
  v_day_start timestamptz := (date_trunc('day', now() at time zone 'utc')) at time zone 'utc';
  v_char_limit integer;
  v_total_budget integer;
begin
  select *
    into v_profile
    from public.profiles
   where id = p_user_id
   for update;

  if not found then
    insert into public.profiles (id, daily_limit, daily_char_limit, last_reset_at)
    values (p_user_id, 50, public._configured_generation_char_limit('free'), v_day_start);

    select *
      into v_profile
      from public.profiles
     where id = p_user_id
     for update;
  end if;

  if v_profile.last_reset_at < v_day_start then
    update public.profiles
       set daily_count = 0,
           daily_chars_used = 0,
           ad_reward_chars = 0,
           daily_char_limit = public._configured_generation_char_limit(coalesce(plan_tier, 'free')),
           last_reset_at = v_day_start
     where id = p_user_id
     returning * into v_profile;
  else
    update public.profiles
       set daily_char_limit = public._configured_generation_char_limit(coalesce(plan_tier, 'free'))
     where id = p_user_id
     returning * into v_profile;
  end if;

  v_char_limit := greatest(v_profile.daily_char_limit, 0);
  v_total_budget := v_char_limit + greatest(v_profile.ad_reward_chars, 0);

  return query
  select
    v_profile.daily_chars_used,
    v_char_limit,
    v_profile.ad_reward_chars,
    v_total_budget,
    greatest(v_total_budget - v_profile.daily_chars_used, 0),
    v_profile.last_reset_at + interval '1 day';
end;
$$;

revoke all on function public._configured_generation_char_limit(text) from public, anon, authenticated;
revoke all on function public.reserve_generation_char_quota(uuid, text, text, integer, boolean) from public, anon, authenticated;
revoke all on function public.reserve_anonymous_generation_char_quota(text, text, text, integer, boolean) from public, anon, authenticated;
revoke all on function public.get_anonymous_generation_char_quota(text) from public, anon, authenticated;
revoke all on function public.get_generation_char_quota(uuid) from public, anon, authenticated;
revoke all on function public.reward_generation_char_quota(text, uuid, text, text, integer, text, text, text) from public, anon, authenticated;

grant execute on function public._configured_generation_char_limit(text) to service_role;
grant execute on function public.reserve_generation_char_quota(uuid, text, text, integer, boolean) to service_role;
grant execute on function public.reserve_anonymous_generation_char_quota(text, text, text, integer, boolean) to service_role;
grant execute on function public.get_anonymous_generation_char_quota(text) to service_role;
grant execute on function public.get_generation_char_quota(uuid) to service_role;
grant execute on function public.reward_generation_char_quota(text, uuid, text, text, integer, text, text, text) to service_role;

insert into public.remote_config (key, value, is_public, description)
values
  ('free_daily_char_limit', '20000'::jsonb, true, 'Base daily generation character budget for free users'),
  ('pro_daily_char_limit', '2147483647'::jsonb, true, 'Daily generation character budget for pro users'),
  ('free_post_char_cap', '20000'::jsonb, true, 'Maximum accepted input characters for free generation requests'),
  ('pro_post_char_cap', '2147483647'::jsonb, true, 'Maximum accepted input characters for pro generation requests'),
  ('ad_reward_char_increment', '5000'::jsonb, true, 'Characters added per rewarded ad completion'),
  ('count_cache_hit_as_usage', 'false'::jsonb, true, 'Whether cache hits should consume quota budget')
on conflict (key) do nothing;
