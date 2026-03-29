-- GR-03 Stage 1: pre-roll decisioning and telemetry persistence.

create table if not exists public.playback_ad_events (
  id uuid primary key default gen_random_uuid(),
  request_id text not null,
  event_name text not null check (
    event_name in (
      'preroll_requested',
      'preroll_played',
      'preroll_failed',
      'content_playback_started'
    )
  ),
  episode_id text not null,
  actor_type text not null check (actor_type in ('user', 'anonymous')),
  actor_key text not null,
  user_id uuid references public.profiles(id) on delete set null,
  anonymous_device_id text check (
    anonymous_device_id is null
    or anonymous_device_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  ),
  ad_id text,
  reason text,
  elapsed_ms integer check (elapsed_ms is null or elapsed_ms >= 0),
  created_at timestamptz not null default now(),
  unique (actor_type, actor_key, request_id, event_name)
);

create index if not exists idx_playback_ad_events_actor_created
  on public.playback_ad_events(actor_type, actor_key, created_at desc);

create index if not exists idx_playback_ad_events_episode_created
  on public.playback_ad_events(episode_id, created_at desc);

alter table public.playback_ad_events enable row level security;

revoke all on public.playback_ad_events from anon, authenticated;
grant all on public.playback_ad_events to service_role;

insert into public.remote_config (key, value, is_public, description)
values
  ('preroll_enabled', 'false'::jsonb, true, 'Enable Stage-1 pre-roll ad decisioning for free-tier playback'),
  ('preroll_frequency', '1'::jsonb, true, 'Play pre-roll ad every N eligible playback starts'),
  ('preroll_cooldown_seconds', '120'::jsonb, true, 'Minimum seconds between served pre-roll ads per actor'),
  ('preroll_daily_cap', '8'::jsonb, true, 'Maximum pre-roll ads served per actor per UTC day'),
  ('preroll_timeout_ms', '2500'::jsonb, true, 'Max decision latency before content fallback'),
  ('preroll_house_ad_id', '"house-default"'::jsonb, false, 'Fallback house ad identifier when no provider fill is available'),
  ('preroll_house_ad_audio_url', 'null'::jsonb, false, 'Fallback house ad audio URL'),
  ('preroll_house_ad_audio_mime_type', '"audio/mpeg"'::jsonb, false, 'Fallback house ad MIME type'),
  ('preroll_house_ad_duration_seconds', '15'::jsonb, false, 'Fallback house ad duration in seconds'),
  ('preroll_house_ad_provider', '"house"'::jsonb, false, 'Fallback ad provider label')
on conflict (key) do nothing;

insert into public.feature_flags (key, enabled, is_public, description)
values
  ('feature.gr_03.enabled', false, true, 'Gate for Stage-1 pre-roll audio ad flow on playback start')
on conflict (key) do nothing;
