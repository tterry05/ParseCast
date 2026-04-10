begin;

-- LC-01 canonical key policy:
--   removed aliases: storage_tier_bucket, cache_presidence, session_dianostics
--   explicitly implemented runtime controls: storage_generation_tier, storage_probe_enabled,
--   ad_reward_char_increment, and preroll_* fields
create table if not exists public.app_control_config (
  id smallint primary key default 1 check (id = 1),
  version integer not null default 1 check (version > 0),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id),
  hot_stories_enabled boolean not null default true,
  account_tab_enabled boolean not null default true,
  session_diagnostics_enabled boolean not null default false,
  requested_voice_variant_generation_enabled boolean not null default false,
  storage_probe_enabled boolean not null default false,
  default_voice_id text not null default 'Puck',
  banner_message text,
  banner_type text check (banner_type in ('info', 'warning', 'error')),
  read_only_mode_enabled boolean not null default false,
  ads_enabled boolean not null default true,
  cache_precedence_mode text not null default 'return_cached_any_voice' check (
    cache_precedence_mode in (
      'return_cached_any_voice',
      'match_requested_voice',
      'prefer_requested_voice_with_budget_guard'
    )
  ),
  voice_generation_allowed_on_cache_hit boolean not null default false,
  voice_generation_pro_only boolean not null default false,
  max_voice_variants_per_story integer not null default 1 check (max_voice_variants_per_story > 0),
  nsfw_allowed boolean not null default false,
  gemini_text_model text not null default 'gemini-3.1-flash-lite-preview',
  gemini_tts_model text not null default 'gemini-2.5-flash-preview-tts',
  storage_generation_tier text not null default 'hot' check (storage_generation_tier in ('hot', 'warm', 'archive')),
  storage_tier_hot_bucket text not null default 'audio_cache',
  storage_tier_warm_bucket text not null default 'audio_cache',
  storage_tier_archive_bucket text not null default 'audio_cache',
  storage_probe_timeout_ms integer not null default 1500 check (storage_probe_timeout_ms > 0),
  free_post_char_cap integer not null default 20000 check (free_post_char_cap > 0),
  pro_post_char_cap integer not null default 2147483647 check (pro_post_char_cap > 0),
  premium_voice_allowlist jsonb not null default '[]'::jsonb,
  hard_daily_limit integer not null default 50 check (hard_daily_limit > 0),
  count_cache_hit_as_usage boolean not null default false,
  admin_rate_limit_exempt boolean not null default false,
  minimum_text_length integer not null default 0 check (minimum_text_length >= 0),
  ad_reward_char_increment integer not null default 5000 check (ad_reward_char_increment > 0),
  preroll_enabled boolean not null default true,
  preroll_frequency integer not null default 1 check (preroll_frequency > 0),
  preroll_cooldown_seconds integer not null default 120 check (preroll_cooldown_seconds > 0),
  preroll_daily_cap integer not null default 8 check (preroll_daily_cap > 0),
  preroll_timeout_ms integer not null default 2500 check (preroll_timeout_ms > 0),
  preroll_house_ad_creative jsonb,
  preroll_house_ad_audio_url text,
  preroll_house_ad_id text not null default 'house-default',
  preroll_house_ad_audio_mime_type text not null default 'audio/mpeg',
  preroll_house_ad_duration_seconds integer not null default 15 check (preroll_house_ad_duration_seconds > 0),
  preroll_house_ad_provider text not null default 'house' check (preroll_house_ad_provider in ('admob_test', 'house'))
);

drop trigger if exists trg_app_control_config_updated_at on public.app_control_config;
create trigger trg_app_control_config_updated_at
before update on public.app_control_config
for each row execute function public.update_updated_at();

create table if not exists public.edge_idempotency_markers (
  key text primary key,
  value jsonb not null,
  created_at timestamptz not null default now()
);

with legacy_config as (
  select
    key,
    value,
    version,
    changed_by,
    effective_at,
    updated_at
  from public.remote_config
  where key not like 'record-play:%'
    and key not like 'revenuecat-webhook:%'
),
legacy_snapshot as (
  select
    coalesce(jsonb_object_agg(key, value), '{}'::jsonb) as values,
    coalesce(max(version), 1) as version,
    coalesce(max(effective_at), max(updated_at), now()) as updated_at,
    (array_agg(changed_by order by effective_at desc nulls last, updated_at desc nulls last))[1] as updated_by
  from legacy_config
)
insert into public.app_control_config (
  id,
  version,
  updated_at,
  updated_by,
  hot_stories_enabled,
  account_tab_enabled,
  session_diagnostics_enabled,
  requested_voice_variant_generation_enabled,
  storage_probe_enabled,
  default_voice_id,
  banner_message,
  banner_type,
  read_only_mode_enabled,
  ads_enabled,
  cache_precedence_mode,
  voice_generation_allowed_on_cache_hit,
  voice_generation_pro_only,
  max_voice_variants_per_story,
  nsfw_allowed,
  gemini_text_model,
  gemini_tts_model,
  storage_generation_tier,
  storage_tier_hot_bucket,
  storage_tier_warm_bucket,
  storage_tier_archive_bucket,
  storage_probe_timeout_ms,
  free_post_char_cap,
  pro_post_char_cap,
  premium_voice_allowlist,
  hard_daily_limit,
  count_cache_hit_as_usage,
  admin_rate_limit_exempt,
  minimum_text_length,
  ad_reward_char_increment,
  preroll_enabled,
  preroll_frequency,
  preroll_cooldown_seconds,
  preroll_daily_cap,
  preroll_timeout_ms,
  preroll_house_ad_creative,
  preroll_house_ad_audio_url,
  preroll_house_ad_id,
  preroll_house_ad_audio_mime_type,
  preroll_house_ad_duration_seconds,
  preroll_house_ad_provider
)
select
  1,
  legacy_snapshot.version,
  legacy_snapshot.updated_at,
  legacy_snapshot.updated_by,
  coalesce(nullif(legacy_snapshot.values ->> 'hot_stories_enabled', '')::boolean, true),
  coalesce(nullif(legacy_snapshot.values ->> 'account_tab_enabled', '')::boolean, true),
  coalesce(nullif(legacy_snapshot.values ->> 'session_diagnostics_enabled', '')::boolean, false),
  coalesce(nullif(legacy_snapshot.values ->> 'requested_voice_variant_generation_enabled', '')::boolean, false),
  coalesce(nullif(legacy_snapshot.values ->> 'storage_probe_enabled', '')::boolean, false),
  coalesce(nullif(legacy_snapshot.values ->> 'default_voice_id', ''), 'Puck'),
  nullif(legacy_snapshot.values ->> 'banner_message', ''),
  case lower(nullif(legacy_snapshot.values ->> 'banner_type', ''))
    when 'info' then 'info'
    when 'warning' then 'warning'
    when 'error' then 'error'
    else null
  end,
  coalesce(nullif(legacy_snapshot.values ->> 'read_only_mode_enabled', '')::boolean, false),
  coalesce(nullif(legacy_snapshot.values ->> 'ads_enabled', '')::boolean, true),
  case lower(coalesce(nullif(legacy_snapshot.values ->> 'cache_precedence_mode', ''), 'return_cached_any_voice'))
    when 'match_requested_voice' then 'match_requested_voice'
    when 'prefer_requested_voice_with_budget_guard' then 'prefer_requested_voice_with_budget_guard'
    else 'return_cached_any_voice'
  end,
  coalesce(nullif(legacy_snapshot.values ->> 'voice_generation_allowed_on_cache_hit', '')::boolean, false),
  coalesce(nullif(legacy_snapshot.values ->> 'voice_generation_pro_only', '')::boolean, false),
  coalesce(nullif(legacy_snapshot.values ->> 'max_voice_variants_per_story', '')::integer, 1),
  coalesce(nullif(legacy_snapshot.values ->> 'nsfw_allowed', '')::boolean, false),
  coalesce(nullif(legacy_snapshot.values ->> 'gemini_text_model', ''), 'gemini-3.1-flash-lite-preview'),
  coalesce(nullif(legacy_snapshot.values ->> 'gemini_tts_model', ''), 'gemini-2.5-flash-preview-tts'),
  case lower(coalesce(nullif(legacy_snapshot.values ->> 'storage_generation_tier', ''), 'hot'))
    when 'warm' then 'warm'
    when 'archive' then 'archive'
    else 'hot'
  end,
  coalesce(nullif(legacy_snapshot.values ->> 'storage_tier_hot_bucket', ''), 'audio_cache'),
  coalesce(nullif(legacy_snapshot.values ->> 'storage_tier_warm_bucket', ''), 'audio_cache'),
  coalesce(nullif(legacy_snapshot.values ->> 'storage_tier_archive_bucket', ''), 'audio_cache'),
  coalesce(nullif(legacy_snapshot.values ->> 'storage_probe_timeout_ms', '')::integer, 1500),
  coalesce(nullif(legacy_snapshot.values ->> 'free_post_char_cap', '')::integer, 20000),
  coalesce(nullif(legacy_snapshot.values ->> 'pro_post_char_cap', '')::integer, 2147483647),
  coalesce(legacy_snapshot.values -> 'premium_voice_allowlist', '[]'::jsonb),
  coalesce(nullif(legacy_snapshot.values ->> 'hard_daily_limit', '')::integer, 50),
  coalesce(nullif(legacy_snapshot.values ->> 'count_cache_hit_as_usage', '')::boolean, false),
  coalesce(nullif(legacy_snapshot.values ->> 'admin_rate_limit_exempt', '')::boolean, false),
  coalesce(nullif(legacy_snapshot.values ->> 'minimum_text_length', '')::integer, 0),
  coalesce(nullif(legacy_snapshot.values ->> 'ad_reward_char_increment', '')::integer, 5000),
  coalesce(nullif(legacy_snapshot.values ->> 'preroll_enabled', '')::boolean, true),
  coalesce(nullif(legacy_snapshot.values ->> 'preroll_frequency', '')::integer, 1),
  coalesce(nullif(legacy_snapshot.values ->> 'preroll_cooldown_seconds', '')::integer, 120),
  coalesce(nullif(legacy_snapshot.values ->> 'preroll_daily_cap', '')::integer, 8),
  coalesce(nullif(legacy_snapshot.values ->> 'preroll_timeout_ms', '')::integer, 2500),
  legacy_snapshot.values -> 'preroll_house_ad_creative',
  nullif(legacy_snapshot.values ->> 'preroll_house_ad_audio_url', ''),
  coalesce(nullif(legacy_snapshot.values ->> 'preroll_house_ad_id', ''), 'house-default'),
  coalesce(nullif(legacy_snapshot.values ->> 'preroll_house_ad_audio_mime_type', ''), 'audio/mpeg'),
  coalesce(nullif(legacy_snapshot.values ->> 'preroll_house_ad_duration_seconds', '')::integer, 15),
  case lower(coalesce(nullif(legacy_snapshot.values ->> 'preroll_house_ad_provider', ''), 'house'))
    when 'admob_test' then 'admob_test'
    else 'house'
  end
from legacy_snapshot
on conflict (id) do update set
  version = excluded.version,
  updated_at = excluded.updated_at,
  updated_by = excluded.updated_by,
  hot_stories_enabled = excluded.hot_stories_enabled,
  account_tab_enabled = excluded.account_tab_enabled,
  session_diagnostics_enabled = excluded.session_diagnostics_enabled,
  requested_voice_variant_generation_enabled = excluded.requested_voice_variant_generation_enabled,
  storage_probe_enabled = excluded.storage_probe_enabled,
  default_voice_id = excluded.default_voice_id,
  banner_message = excluded.banner_message,
  banner_type = excluded.banner_type,
  read_only_mode_enabled = excluded.read_only_mode_enabled,
  ads_enabled = excluded.ads_enabled,
  cache_precedence_mode = excluded.cache_precedence_mode,
  voice_generation_allowed_on_cache_hit = excluded.voice_generation_allowed_on_cache_hit,
  voice_generation_pro_only = excluded.voice_generation_pro_only,
  max_voice_variants_per_story = excluded.max_voice_variants_per_story,
  nsfw_allowed = excluded.nsfw_allowed,
  gemini_text_model = excluded.gemini_text_model,
  gemini_tts_model = excluded.gemini_tts_model,
  storage_generation_tier = excluded.storage_generation_tier,
  storage_tier_hot_bucket = excluded.storage_tier_hot_bucket,
  storage_tier_warm_bucket = excluded.storage_tier_warm_bucket,
  storage_tier_archive_bucket = excluded.storage_tier_archive_bucket,
  storage_probe_timeout_ms = excluded.storage_probe_timeout_ms,
  free_post_char_cap = excluded.free_post_char_cap,
  pro_post_char_cap = excluded.pro_post_char_cap,
  premium_voice_allowlist = excluded.premium_voice_allowlist,
  hard_daily_limit = excluded.hard_daily_limit,
  count_cache_hit_as_usage = excluded.count_cache_hit_as_usage,
  admin_rate_limit_exempt = excluded.admin_rate_limit_exempt,
  minimum_text_length = excluded.minimum_text_length,
  ad_reward_char_increment = excluded.ad_reward_char_increment,
  preroll_enabled = excluded.preroll_enabled,
  preroll_frequency = excluded.preroll_frequency,
  preroll_cooldown_seconds = excluded.preroll_cooldown_seconds,
  preroll_daily_cap = excluded.preroll_daily_cap,
  preroll_timeout_ms = excluded.preroll_timeout_ms,
  preroll_house_ad_creative = excluded.preroll_house_ad_creative,
  preroll_house_ad_audio_url = excluded.preroll_house_ad_audio_url,
  preroll_house_ad_id = excluded.preroll_house_ad_id,
  preroll_house_ad_audio_mime_type = excluded.preroll_house_ad_audio_mime_type,
  preroll_house_ad_duration_seconds = excluded.preroll_house_ad_duration_seconds,
  preroll_house_ad_provider = excluded.preroll_house_ad_provider;

insert into public.edge_idempotency_markers (key, value, created_at)
select
  key,
  value,
  coalesce(created_at, now())
from public.remote_config
where key like 'record-play:%'
   or key like 'revenuecat-webhook:%'
on conflict (key) do update set
  value = excluded.value,
  created_at = excluded.created_at;

drop table if exists public.remote_config;

commit;
