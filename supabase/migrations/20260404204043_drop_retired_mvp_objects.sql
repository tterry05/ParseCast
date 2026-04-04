-- Remove retired config keys and backend artifacts no longer used by shipped app/web surfaces.

delete from public.remote_config
where key in (
  'available_voices_free',
  'available_voices_pro',
  'enable_analytics',
  'enable_downloads',
  'enable_playlists',
  'free_max_content_chars',
  'gemini_model_presets',
  'hot_stories_stale_after_hours',
  'interstitial_frequency',
  'playback_speed_options',
  'pro_download_quota_gb',
  'pro_library_max_items',
  'pro_max_content_chars'
);

drop table if exists public.downloaded_episodes cascade;
drop table if exists public.playlist_items cascade;
drop table if exists public.playlists cascade;
drop table if exists public.listening_sessions cascade;
drop table if exists public.story_intake_requests cascade;

drop function if exists public.update_download_size();
drop function if exists public.update_playlist_timestamp();
drop function if exists public.can_download_episode(uuid, bigint);
drop function if exists public.get_listening_stats(uuid, integer);

alter table public.profiles
  drop column if exists total_downloads_bytes,
  drop column if exists download_quota_bytes;
