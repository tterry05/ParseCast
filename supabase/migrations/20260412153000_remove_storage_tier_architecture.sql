-- Remove storage-tier architecture and standardize all generation/storage flows on one audio bucket.

begin;

alter table if exists public.app_control_config
  add column if not exists storage_bucket text not null default 'audio_cache';

do $$
begin
  if to_regclass('public.app_control_config') is not null then
    update public.app_control_config as cfg
    set storage_bucket = coalesce(
      nullif(cfg.storage_bucket, ''),
      nullif(to_jsonb(cfg) ->> 'storage_tier_hot_bucket', ''),
      nullif(to_jsonb(cfg) ->> 'storage_tier_warm_bucket', ''),
      nullif(to_jsonb(cfg) ->> 'storage_tier_archive_bucket', ''),
      'audio_cache'
    );
  end if;
end;
$$;

alter table if exists public.app_control_config
  alter column storage_bucket set default 'audio_cache',
  alter column storage_bucket set not null,
  drop column if exists storage_generation_tier,
  drop column if exists storage_tier_hot_bucket,
  drop column if exists storage_tier_warm_bucket,
  drop column if exists storage_tier_archive_bucket;

alter table if exists public.episodes
  drop constraint if exists episodes_storage_tier_check,
  drop column if exists storage_tier;

drop index if exists public.idx_generation_events_storage_tier_created;
alter table if exists public.generation_events
  drop constraint if exists generation_events_storage_tier_check,
  drop column if exists storage_tier;

drop index if exists public.idx_anonymous_generation_events_storage_tier_created;
alter table if exists public.anonymous_generation_events
  drop constraint if exists anonymous_generation_events_storage_tier_check,
  drop column if exists storage_tier;

do $$
begin
  if to_regclass('public.remote_config') is not null then
    delete from public.remote_config
    where key in (
      'storage_generation_tier',
      'storage_tier_hot_bucket',
      'storage_tier_warm_bucket',
      'storage_tier_archive_bucket'
    );
  end if;
end;
$$;

commit;
