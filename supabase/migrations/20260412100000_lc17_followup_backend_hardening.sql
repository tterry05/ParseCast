-- LC17 backend follow-ups:
-- - FU-01: clarify generation_jobs/generation_events RLS scope (edge-managed, service-role only)
-- - FU-02: remove legacy anonymous quota count fields
-- - FU-04: harden rewarded_ad_grants to service-role only table access
-- - FU-05: tighten reported_issues auth semantics for anonymous vs authenticated reporters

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
    insert into public.anonymous_usage_counters (device_id, daily_char_limit, last_reset_at)
    values (p_device_id, v_char_limit, v_day_start);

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
       set daily_chars_used = 0,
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
       set daily_chars_used = daily_chars_used + v_char_cost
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
    insert into public.anonymous_usage_counters (device_id, daily_char_limit, last_reset_at)
    values (p_device_id, v_char_limit, v_day_start);

    select *
      into v_counter
      from public.anonymous_usage_counters
     where device_id = p_device_id
     for update;
  end if;

  if v_counter.last_reset_at < v_day_start then
    update public.anonymous_usage_counters
       set daily_chars_used = 0,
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
  v_quota public.user_quotas%rowtype;
  v_counter public.anonymous_usage_counters%rowtype;
  v_actor_key text;
  v_inserted_event public.ad_reward_events%rowtype;
  v_char_limit integer;
  v_total_budget integer;
  v_plan_tier text := 'free';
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
    perform public.ensure_user_quota_row(p_user_id);

    select coalesce(p.plan_tier, 'free')
      into v_plan_tier
      from public.profiles p
     where p.id = p_user_id
     limit 1;

    select *
      into v_quota
      from public.user_quotas
     where user_id = p_user_id
     for update;

    if v_quota.last_reset_at < v_day_start then
      update public.user_quotas
         set daily_chars_used = 0,
             ad_reward_chars = 0,
             ad_reward_counter = 0,
             daily_char_limit = public._configured_generation_char_limit(v_plan_tier),
             last_reset_at = v_day_start
       where user_id = p_user_id
       returning * into v_quota;
    else
      update public.user_quotas
         set daily_char_limit = public._configured_generation_char_limit(v_plan_tier)
       where user_id = p_user_id
       returning * into v_quota;
    end if;

    if v_inserted_event.id is not null then
      update public.user_quotas
         set ad_reward_chars = ad_reward_chars + v_reward,
             ad_reward_counter = ad_reward_counter + 1
       where user_id = p_user_id
       returning * into v_quota;
    end if;

    v_char_limit := greatest(v_quota.daily_char_limit, 0);
    v_total_budget := v_char_limit + greatest(v_quota.ad_reward_chars, 0);

    return query
    select
      v_quota.daily_chars_used,
      v_char_limit,
      v_quota.ad_reward_chars,
      v_total_budget,
      greatest(v_total_budget - v_quota.daily_chars_used, 0),
      v_quota.last_reset_at + interval '1 day',
      v_inserted_event.id is not null;

    return;
  end if;

  select *
    into v_counter
    from public.anonymous_usage_counters
   where device_id = p_device_id
   for update;

  if not found then
    insert into public.anonymous_usage_counters (device_id, daily_char_limit, last_reset_at)
    values (p_device_id, public._configured_generation_char_limit('free'), v_day_start);

    select *
      into v_counter
      from public.anonymous_usage_counters
     where device_id = p_device_id
     for update;
  end if;

  if v_counter.last_reset_at < v_day_start then
    update public.anonymous_usage_counters
       set daily_chars_used = 0,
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

alter table public.anonymous_usage_counters
  drop column if exists daily_count,
  drop column if exists daily_limit;

revoke all on table public.generation_jobs from anon, authenticated;
grant all on table public.generation_jobs to service_role;
alter table public.generation_jobs enable row level security;

drop policy if exists "generation_jobs_select_own" on public.generation_jobs;
drop policy if exists "generation_jobs_insert_own" on public.generation_jobs;
drop policy if exists "generation_jobs_service_role_only" on public.generation_jobs;
create policy "generation_jobs_service_role_only"
  on public.generation_jobs
  for all
  to service_role
  using (true)
  with check (true);

revoke all on table public.generation_events from anon, authenticated;
grant all on table public.generation_events to service_role;
alter table public.generation_events enable row level security;

drop policy if exists "generation_events_select_own" on public.generation_events;
drop policy if exists "generation_events_service_role_only" on public.generation_events;
create policy "generation_events_service_role_only"
  on public.generation_events
  for all
  to service_role
  using (true)
  with check (true);

revoke all on table public.rewarded_ad_grants from anon, authenticated;
grant all on table public.rewarded_ad_grants to service_role;
alter table public.rewarded_ad_grants enable row level security;

drop policy if exists "rewarded_grants_self_read" on public.rewarded_ad_grants;
drop policy if exists "rewarded_ad_grants_service_role_only" on public.rewarded_ad_grants;
create policy "rewarded_ad_grants_service_role_only"
  on public.rewarded_ad_grants
  for all
  to service_role
  using (true)
  with check (true);

alter table if exists public.reported_issues enable row level security;
grant usage on schema public to anon, authenticated;
grant insert on table public.reported_issues to anon, authenticated;

drop policy if exists "reported_issues_insert_app" on public.reported_issues;
create policy "reported_issues_insert_app"
  on public.reported_issues
  for insert
  to anon, authenticated
  with check (
    status = 'open'
    and (
      (
        reporter_is_anonymous = true
        and reporter_user_id is null
        and (
          (select auth.uid()) is null
          or coalesce((select (auth.jwt() ->> 'is_anonymous')::boolean), false) is true
        )
      )
      or (
        reporter_is_anonymous = false
        and (select auth.uid()) is not null
        and reporter_user_id = (select auth.uid())
        and coalesce((select (auth.jwt() ->> 'is_anonymous')::boolean), false) is false
        and anonymous_device_id is null
      )
    )
  );

revoke all on function public.reserve_anonymous_generation_char_quota(text, text, text, integer, boolean) from public, anon, authenticated;
revoke all on function public.get_anonymous_generation_char_quota(text) from public, anon, authenticated;
revoke all on function public.reward_generation_char_quota(text, uuid, text, text, integer, text, text, text) from public, anon, authenticated;

grant execute on function public.reserve_anonymous_generation_char_quota(text, text, text, integer, boolean) to service_role;
grant execute on function public.get_anonymous_generation_char_quota(text) to service_role;
grant execute on function public.reward_generation_char_quota(text, uuid, text, text, integer, text, text, text) to service_role;
