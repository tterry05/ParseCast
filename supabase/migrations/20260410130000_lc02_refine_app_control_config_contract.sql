begin;

alter table if exists public.app_control_config
  drop column if exists story_intake_search_enabled,
  drop column if exists free_voice_allowlist,
  drop column if exists pro_voice_allowlist,
  drop column if exists emergency_stop_enabled,
  drop column if exists emergency_stop_message,
  drop column if exists banner_enabled,
  drop column if exists banner_starts_at,
  drop column if exists banner_expires_at,
  drop column if exists banner_duration_seconds,
  drop column if exists free_library_max_items,
  drop column if exists pro_library_max_items;

commit;
