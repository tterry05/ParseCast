-- Follow-up monetization pivot:
-- - Premium subscriptions receive monthly generation allotments.
-- - Trial generations are bound to device identity.

alter table public.profiles
  add column if not exists subscription_credits integer not null default 0 check (subscription_credits >= 0);

create table if not exists public.device_trials (
  device_id text primary key,
  user_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_device_trials_user_id on public.device_trials(user_id);

alter table public.device_trials enable row level security;
revoke all on public.device_trials from anon, authenticated;
grant all on public.device_trials to service_role;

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
    and subscription_credits = (select p.subscription_credits from public.profiles p where p.id = (select auth.uid()))
    and is_premium = (select p.is_premium from public.profiles p where p.id = (select auth.uid()))
    and premium_expires_at is not distinct from (select p.premium_expires_at from public.profiles p where p.id = (select auth.uid()))
  );
