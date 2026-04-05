-- Forward-safe FP-03 cleanup for retired search-abuse infrastructure.
-- Intentionally preserves active generation/auth abuse controls.
delete from public.remote_config
where key in (
  'search_abuse_window_seconds',
  'search_abuse_threshold',
  'search_abuse_block_seconds'
);

drop function if exists public.check_search_abuse(text, text, text);

drop table if exists public.search_abuse_events cascade;
drop table if exists public.search_abuse_blocks cascade;
drop table if exists public.search_request_events cascade;
