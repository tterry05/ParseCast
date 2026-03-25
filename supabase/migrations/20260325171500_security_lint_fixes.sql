-- Security hardening for Supabase linter findings:
-- - security_definer_view (weekly_hot_stories_current)
-- - function_search_path_mutable (selected public functions)

alter view public.weekly_hot_stories_current
  set (security_invoker = true);

alter function public.update_updated_at()
  set search_path = public;

alter function public.update_library_count()
  set search_path = public;

alter function public.update_download_size()
  set search_path = public;

alter function public.update_playlist_timestamp()
  set search_path = public;

alter function public.can_add_to_library(uuid)
  set search_path = public;

alter function public.can_download_episode(uuid, bigint)
  set search_path = public;

alter function public.get_listening_stats(uuid, integer)
  set search_path = public;
