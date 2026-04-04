-- Drop confirmed-orphaned legacy quota objects superseded by character-based quota pipeline.
-- Orphan proof: no references outside historical migrations and generated DB types.

drop function if exists public.reserve_generation_quota(uuid, text, text, boolean);
drop function if exists public.reserve_anonymous_generation_quota(text, text, text, boolean);
drop function if exists public.get_anonymous_generation_quota(text);

drop table if exists public.anonymous_generation_usage_ledger;
drop table if exists public.generation_usage_ledger;
