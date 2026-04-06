-- IMP-10 / IMP-11
-- Split high-churn quota state out of profiles into user_quotas and harden RLS.

create table if not exists public.user_quotas (
  user_id uuid primary key references auth.users(id) on delete cascade,
  daily_chars_used integer not null default 0 check (daily_chars_used >= 0),
  daily_char_limit integer not null default 20000 check (daily_char_limit > 0),
  ad_reward_chars integer not null default 0 check (ad_reward_chars >= 0),
  ad_reward_counter integer not null default 0 check (ad_reward_counter >= 0),
  last_reset_at timestamptz not null default ((date_trunc('day', now() at time zone 'utc')) at time zone 'utc'),
  trial_generations_remaining integer not null default 3 check (trial_generations_remaining >= 0),
  subscription_credits integer not null default 0 check (subscription_credits >= 0),
  credit_balance integer not null default 0 check (credit_balance >= 0),
  rewarded_grant_count integer not null default 0 check (rewarded_grant_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_user_quotas_last_reset_at on public.user_quotas(last_reset_at);

create or replace function public.touch_user_quotas_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_user_quotas_touch_updated_at on public.user_quotas;
create trigger trg_user_quotas_touch_updated_at
before update on public.user_quotas
for each row execute function public.touch_user_quotas_updated_at();

insert into public.user_quotas (
  user_id,
  daily_chars_used,
  daily_char_limit,
  ad_reward_chars,
  ad_reward_counter,
  last_reset_at,
  trial_generations_remaining,
  subscription_credits,
  credit_balance,
  rewarded_grant_count
)
select
  p.id,
  coalesce((to_jsonb(p) ->> 'daily_chars_used')::integer, (to_jsonb(p) ->> 'daily_count')::integer, 0),
  coalesce((to_jsonb(p) ->> 'daily_char_limit')::integer, public._configured_generation_char_limit(coalesce(p.plan_tier, 'free'))),
  coalesce((to_jsonb(p) ->> 'ad_reward_chars')::integer, 0),
  coalesce((to_jsonb(p) ->> 'ad_reward_counter')::integer, 0),
  coalesce(
    (to_jsonb(p) ->> 'last_reset_at')::timestamptz,
    (date_trunc('day', now() at time zone 'utc')) at time zone 'utc'
  ),
  coalesce((to_jsonb(p) ->> 'trial_generations_remaining')::integer, 3),
  coalesce((to_jsonb(p) ->> 'subscription_credits')::integer, 0),
  coalesce((to_jsonb(p) ->> 'credit_balance')::integer, 0),
  coalesce((to_jsonb(p) ->> 'rewarded_grant_count')::integer, 0)
from public.profiles p
on conflict (user_id) do nothing;

create or replace function public.ensure_user_quota_row(
  p_user_id uuid
)
returns public.user_quotas
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_day_start timestamptz := (date_trunc('day', now() at time zone 'utc')) at time zone 'utc';
  v_plan_tier text := 'free';
  v_trial_generations integer := 3;
  v_subscription_credits integer := 0;
  v_credit_balance integer := 0;
  v_rewarded_grant_count integer := 0;
  v_quota public.user_quotas%rowtype;
begin
  if p_user_id is null then
    raise exception 'user_id is required';
  end if;

  select coalesce(p.plan_tier, 'free')
    into v_plan_tier
    from public.profiles p
   where p.id = p_user_id
   limit 1;

  select
    coalesce((to_jsonb(p) ->> 'trial_generations_remaining')::integer, 3),
    coalesce((to_jsonb(p) ->> 'subscription_credits')::integer, 0),
    coalesce((to_jsonb(p) ->> 'credit_balance')::integer, 0),
    coalesce((to_jsonb(p) ->> 'rewarded_grant_count')::integer, 0)
    into
      v_trial_generations,
      v_subscription_credits,
      v_credit_balance,
      v_rewarded_grant_count
    from public.profiles p
   where p.id = p_user_id
   limit 1;

  insert into public.user_quotas (
    user_id,
    daily_chars_used,
    daily_char_limit,
    ad_reward_chars,
    ad_reward_counter,
    last_reset_at,
    trial_generations_remaining,
    subscription_credits,
    credit_balance,
    rewarded_grant_count
  )
  values (
    p_user_id,
    0,
    public._configured_generation_char_limit(v_plan_tier),
    0,
    0,
    v_day_start,
    v_trial_generations,
    v_subscription_credits,
    v_credit_balance,
    v_rewarded_grant_count
  )
  on conflict (user_id) do nothing;

  select *
    into v_quota
    from public.user_quotas
   where user_id = p_user_id;

  if not found then
    raise exception 'user_quotas row could not be created for user %', p_user_id;
  end if;

  return v_quota;
end;
$$;

create or replace function public.sync_user_quota_on_profile_insert()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  perform public.ensure_user_quota_row(new.id);
  return new;
end;
$$;

drop trigger if exists trg_profiles_sync_user_quota_insert on public.profiles;
create trigger trg_profiles_sync_user_quota_insert
after insert on public.profiles
for each row execute function public.sync_user_quota_on_profile_insert();

alter table public.user_quotas enable row level security;
revoke all on public.user_quotas from anon, authenticated;
grant select on public.user_quotas to authenticated;
grant all on public.user_quotas to service_role;

drop policy if exists "user_quotas_select_own" on public.user_quotas;
create policy "user_quotas_select_own"
  on public.user_quotas
  for select
  to authenticated
  using (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and (select auth.uid()) = user_id
  );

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
  v_quota public.user_quotas%rowtype;
  v_day_start timestamptz := (date_trunc('day', now() at time zone 'utc')) at time zone 'utc';
  v_plan_tier text := 'free';
  v_char_limit integer;
  v_total_budget integer;
begin
  if p_user_id is null then
    raise exception 'user_id is required';
  end if;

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

  v_char_limit := greatest(v_quota.daily_char_limit, 0);
  v_total_budget := v_char_limit + greatest(v_quota.ad_reward_chars, 0);

  return query
  select
    v_quota.daily_chars_used,
    v_char_limit,
    v_quota.ad_reward_chars,
    v_total_budget,
    greatest(v_total_budget - v_quota.daily_chars_used, 0),
    v_quota.last_reset_at + interval '1 day';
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

revoke all on function public.ensure_user_quota_row(uuid) from public, anon, authenticated;
grant execute on function public.ensure_user_quota_row(uuid) to service_role;

revoke all on function public.get_generation_char_quota(uuid) from public, anon, authenticated;
grant execute on function public.get_generation_char_quota(uuid) to service_role;

revoke all on function public.reward_generation_char_quota(text, uuid, text, text, integer, text, text, text) from public, anon, authenticated;
grant execute on function public.reward_generation_char_quota(text, uuid, text, text, integer, text, text, text) to service_role;
