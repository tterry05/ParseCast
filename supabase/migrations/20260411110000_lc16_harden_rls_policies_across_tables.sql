-- LC-16: Harden RLS policies across production tables.
-- Lock service-managed tables to service_role and remove permissive legacy grants.

revoke all on table public.ad_reward_events from anon, authenticated;
revoke all on table public.anonymous_character_usage_ledger from anon, authenticated;
revoke all on table public.anonymous_generation_events from anon, authenticated;
revoke all on table public.anonymous_usage_counters from anon, authenticated;
revoke all on table public.app_control_config from anon, authenticated;
revoke all on table public.device_trials from anon, authenticated;
revoke all on table public.edge_idempotency_markers from anon, authenticated;
revoke all on table public.generation_character_usage_ledger from anon, authenticated;
revoke all on table public.playback_ad_events from anon, authenticated;

grant all on table public.ad_reward_events to service_role;
grant all on table public.anonymous_character_usage_ledger to service_role;
grant all on table public.anonymous_generation_events to service_role;
grant all on table public.anonymous_usage_counters to service_role;
grant all on table public.app_control_config to service_role;
grant all on table public.device_trials to service_role;
grant all on table public.edge_idempotency_markers to service_role;
grant all on table public.generation_character_usage_ledger to service_role;
grant all on table public.playback_ad_events to service_role;

alter table public.ad_reward_events enable row level security;
alter table public.anonymous_character_usage_ledger enable row level security;
alter table public.anonymous_generation_events enable row level security;
alter table public.anonymous_usage_counters enable row level security;
alter table public.app_control_config enable row level security;
alter table public.device_trials enable row level security;
alter table public.edge_idempotency_markers enable row level security;
alter table public.generation_character_usage_ledger enable row level security;
alter table public.playback_ad_events enable row level security;

drop policy if exists "ad_reward_events_service_role_only" on public.ad_reward_events;
create policy "ad_reward_events_service_role_only"
  on public.ad_reward_events
  for all
  to service_role
  using (true)
  with check (true);

drop policy if exists "anonymous_character_usage_ledger_service_role_only" on public.anonymous_character_usage_ledger;
create policy "anonymous_character_usage_ledger_service_role_only"
  on public.anonymous_character_usage_ledger
  for all
  to service_role
  using (true)
  with check (true);

drop policy if exists "anonymous_generation_events_service_role_only" on public.anonymous_generation_events;
create policy "anonymous_generation_events_service_role_only"
  on public.anonymous_generation_events
  for all
  to service_role
  using (true)
  with check (true);

drop policy if exists "anonymous_usage_counters_service_role_only" on public.anonymous_usage_counters;
create policy "anonymous_usage_counters_service_role_only"
  on public.anonymous_usage_counters
  for all
  to service_role
  using (true)
  with check (true);

drop policy if exists "app_control_config_service_role_only" on public.app_control_config;
create policy "app_control_config_service_role_only"
  on public.app_control_config
  for all
  to service_role
  using (true)
  with check (true);

drop policy if exists "device_trials_service_role_only" on public.device_trials;
create policy "device_trials_service_role_only"
  on public.device_trials
  for all
  to service_role
  using (true)
  with check (true);

drop policy if exists "edge_idempotency_markers_service_role_only" on public.edge_idempotency_markers;
create policy "edge_idempotency_markers_service_role_only"
  on public.edge_idempotency_markers
  for all
  to service_role
  using (true)
  with check (true);

drop policy if exists "generation_character_usage_ledger_service_role_only" on public.generation_character_usage_ledger;
create policy "generation_character_usage_ledger_service_role_only"
  on public.generation_character_usage_ledger
  for all
  to service_role
  using (true)
  with check (true);

drop policy if exists "playback_ad_events_service_role_only" on public.playback_ad_events;
create policy "playback_ad_events_service_role_only"
  on public.playback_ad_events
  for all
  to service_role
  using (true)
  with check (true);
