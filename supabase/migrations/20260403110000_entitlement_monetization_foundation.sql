-- Entitlement-first monetization foundation for docs/monitize-spec.

-- 1) Profiles entitlement columns.
alter table public.profiles
  add column if not exists trial_generations_remaining integer not null default 3 check (trial_generations_remaining >= 0),
  add column if not exists credit_balance integer not null default 0 check (credit_balance >= 0),
  add column if not exists is_premium boolean not null default false,
  add column if not exists premium_expires_at timestamptz;

-- 2) Generation events extension for entitlement analytics.
alter table public.generation_events
  add column if not exists episode_id uuid references public.episodes(id) on delete set null,
  add column if not exists generation_type text,
  add column if not exists is_podcast_mode boolean not null default false,
  add column if not exists credits_consumed integer not null default 0 check (credits_consumed >= 0),
  add column if not exists estimated_cost_usd numeric(8,4);

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'generation_events_generation_type_check'
  ) then
    alter table public.generation_events
      add constraint generation_events_generation_type_check
      check (
        generation_type is null
        or generation_type in ('trial', 'premium', 'credit', 'rewarded_ad')
      );
  end if;
end;
$$;

create index if not exists idx_generation_events_episode_id_created
  on public.generation_events(episode_id, created_at desc);

create index if not exists idx_generation_events_generation_type_created
  on public.generation_events(generation_type, created_at desc);

-- 3) Public episode engagement counters and owner linkage.
alter table public.episodes
  add column if not exists user_id uuid references public.profiles(id) on delete set null,
  add column if not exists play_count integer not null default 0 check (play_count >= 0),
  add column if not exists like_count integer not null default 0 check (like_count >= 0),
  add column if not exists is_public boolean not null default true;

alter table public.episodes
  alter column is_public set default true;

create index if not exists idx_episodes_user_id
  on public.episodes(user_id);

create index if not exists idx_episodes_public_play_count_created
  on public.episodes(is_public, play_count desc, created_at desc);

-- 4) Rewarded generation grants (kept separate from purchased credits).
create table if not exists public.rewarded_ad_grants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  ad_impression_id text not null unique,
  granted_at timestamptz not null default now(),
  consumed boolean not null default false
);

create index if not exists idx_rewarded_ad_grants_user_consumed_granted
  on public.rewarded_ad_grants(user_id, consumed, granted_at asc);

alter table public.rewarded_ad_grants enable row level security;
revoke all on public.rewarded_ad_grants from anon, authenticated;
grant select on public.rewarded_ad_grants to authenticated;
grant all on public.rewarded_ad_grants to service_role;

drop policy if exists "rewarded_grants_self_read" on public.rewarded_ad_grants;
create policy "rewarded_grants_self_read"
  on public.rewarded_ad_grants
  for select
  to authenticated
  using (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and (select auth.uid()) = user_id
  );

-- 5) Align profile policy so users can self-update entitlement fields.
drop policy if exists "profiles_update_own_non_privileged" on public.profiles;
create policy "profiles_update_own_non_privileged"
  on public.profiles
  for update
  to authenticated
  using (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and (select auth.uid()) = id
  )
  with check (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and (select auth.uid()) = id
    and role = (select p.role from public.profiles p where p.id = (select auth.uid()))
    and plan_tier = (select p.plan_tier from public.profiles p where p.id = (select auth.uid()))
    and daily_count = (select p.daily_count from public.profiles p where p.id = (select auth.uid()))
    and daily_limit = (select p.daily_limit from public.profiles p where p.id = (select auth.uid()))
    and last_reset_at = (select p.last_reset_at from public.profiles p where p.id = (select auth.uid()))
    and daily_chars_used = (select p.daily_chars_used from public.profiles p where p.id = (select auth.uid()))
    and daily_char_limit = (select p.daily_char_limit from public.profiles p where p.id = (select auth.uid()))
    and ad_reward_chars = (select p.ad_reward_chars from public.profiles p where p.id = (select auth.uid()))
    and ad_reward_counter = (select p.ad_reward_counter from public.profiles p where p.id = (select auth.uid()))
    and trial_generations_remaining = (select p.trial_generations_remaining from public.profiles p where p.id = (select auth.uid()))
    and credit_balance = (select p.credit_balance from public.profiles p where p.id = (select auth.uid()))
    and is_premium = (select p.is_premium from public.profiles p where p.id = (select auth.uid()))
    and premium_expires_at is not distinct from (select p.premium_expires_at from public.profiles p where p.id = (select auth.uid()))
  );

-- 6) Restrict public read to only public episodes (or own rows).
drop policy if exists "episodes_public_read" on public.episodes;
create policy "episodes_public_read"
  on public.episodes
  for select
  to anon, authenticated
  using (
    is_public = true
    or (
      (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
      and (select auth.uid()) = user_id
    )
    or (select public.is_admin_user())
  );
