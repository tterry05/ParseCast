delete from public.remote_config
where key in (
  'story_intake_search_enabled',
  'search_daily_limit_free',
  'search_daily_limit_pro',
  'search_results_limit',
  'search_abuse_window_seconds',
  'search_abuse_threshold',
  'search_abuse_block_seconds',
  'search_query_retry_max',
  'search_query_retry_delay_ms'
);

drop function if exists public.check_search_abuse(text, text, text);
drop function if exists public.reserve_search_quota(text, text, text, text, text, text, text);
drop function if exists public.get_search_quota(text, text, text);
drop function if exists public.resolve_search_daily_limit(text);

drop table if exists public.search_abuse_events cascade;
drop table if exists public.search_abuse_blocks cascade;
drop table if exists public.search_request_events cascade;
drop table if exists public.search_usage_ledger cascade;
drop table if exists public.search_usage_counters cascade;
