alter table public.profiles
  add column if not exists daily_chars_used integer,
  add column if not exists daily_char_limit integer,
  add column if not exists ad_reward_chars integer,
  add column if not exists ad_reward_counter integer;

update public.profiles
set
  daily_chars_used = coalesce(daily_chars_used, daily_count, 0),
  daily_char_limit = coalesce(daily_char_limit, 20000),
  ad_reward_chars = coalesce(ad_reward_chars, 0),
  ad_reward_counter = coalesce(ad_reward_counter, 0);

alter table public.profiles
  alter column daily_chars_used set default 0,
  alter column daily_chars_used set not null,
  alter column daily_char_limit set default 20000,
  alter column daily_char_limit set not null,
  alter column ad_reward_chars set default 0,
  alter column ad_reward_chars set not null,
  alter column ad_reward_counter set default 0,
  alter column ad_reward_counter set not null;

alter table public.profiles
  drop constraint if exists profiles_daily_chars_used_non_negative,
  drop constraint if exists profiles_daily_char_limit_positive,
  drop constraint if exists profiles_ad_reward_chars_non_negative,
  drop constraint if exists profiles_ad_reward_counter_non_negative;

alter table public.profiles
  add constraint profiles_daily_chars_used_non_negative check (daily_chars_used >= 0),
  add constraint profiles_daily_char_limit_positive check (daily_char_limit > 0),
  add constraint profiles_ad_reward_chars_non_negative check (ad_reward_chars >= 0),
  add constraint profiles_ad_reward_counter_non_negative check (ad_reward_counter >= 0);

alter table public.anonymous_usage_counters
  add column if not exists daily_chars_used integer,
  add column if not exists daily_char_limit integer,
  add column if not exists ad_reward_chars integer,
  add column if not exists ad_reward_counter integer;

update public.anonymous_usage_counters
set
  daily_chars_used = coalesce(daily_chars_used, daily_count, 0),
  daily_char_limit = coalesce(daily_char_limit, 20000),
  ad_reward_chars = coalesce(ad_reward_chars, 0),
  ad_reward_counter = coalesce(ad_reward_counter, 0);

alter table public.anonymous_usage_counters
  alter column daily_chars_used set default 0,
  alter column daily_chars_used set not null,
  alter column daily_char_limit set default 20000,
  alter column daily_char_limit set not null,
  alter column ad_reward_chars set default 0,
  alter column ad_reward_chars set not null,
  alter column ad_reward_counter set default 0,
  alter column ad_reward_counter set not null;

alter table public.anonymous_usage_counters
  drop constraint if exists anonymous_usage_counters_daily_chars_used_non_negative,
  drop constraint if exists anonymous_usage_counters_daily_char_limit_positive,
  drop constraint if exists anonymous_usage_counters_ad_reward_chars_non_negative,
  drop constraint if exists anonymous_usage_counters_ad_reward_counter_non_negative;

alter table public.anonymous_usage_counters
  add constraint anonymous_usage_counters_daily_chars_used_non_negative check (daily_chars_used >= 0),
  add constraint anonymous_usage_counters_daily_char_limit_positive check (daily_char_limit > 0),
  add constraint anonymous_usage_counters_ad_reward_chars_non_negative check (ad_reward_chars >= 0),
  add constraint anonymous_usage_counters_ad_reward_counter_non_negative check (ad_reward_counter >= 0);;
