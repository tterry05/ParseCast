-- Forward-safe FP-01 quota cleanup for environments that may have drifted.
-- Intentionally preserves search-abuse objects for FP-03.
delete from public.remote_config
where key in (
  'search_daily_limit_free',
  'search_daily_limit_pro',
  'search_results_limit',
  'search_query_retry_max',
  'search_query_retry_delay_ms'
);

drop function if exists public.reserve_search_quota(text, text, text, text, text, text, text);
drop function if exists public.get_search_quota(text, text, text);
drop function if exists public.resolve_search_daily_limit(text);

drop table if exists public.search_usage_ledger cascade;
drop table if exists public.search_usage_counters cascade;
