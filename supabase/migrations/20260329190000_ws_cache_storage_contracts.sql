-- GR-04/GR-05 cache + storage contract alignment for generate-audio.
-- Ensures schema supports voice variants, provenance metadata, and storage-tier observability.

-- 1) Episodes: support multi-variant cache records per canonical hash and persist storage/provenance metadata.
alter table public.episodes
  drop constraint if exists episodes_reddit_url_hash_key;

alter table public.episodes
  add column if not exists storage_tier text not null default 'hot',
  add column if not exists storage_bucket text not null default 'audio_cache',
  add column if not exists storage_path text,
  add column if not exists cache_provenance text not null default 'canonical_generated',
  add column if not exists variant_generation_reason text,
  add column if not exists last_accessed_at timestamptz not null default now(),
  add column if not exists last_cache_hit_at timestamptz;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'episodes_storage_tier_check'
  ) then
    alter table public.episodes
      add constraint episodes_storage_tier_check
      check (storage_tier in ('hot', 'warm', 'archive'));
  end if;
end;
$$;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'episodes_cache_provenance_check'
  ) then
    alter table public.episodes
      add constraint episodes_cache_provenance_check
      check (
        cache_provenance in (
          'exact_voice_hit',
          'fallback_voice_hit',
          'variant_generated',
          'canonical_generated',
          'archive_miss_regenerated'
        )
      );
  end if;
end;
$$;

create unique index if not exists uq_episodes_hash_voice_model_prompt
  on public.episodes(reddit_url_hash, voice_id, generation_model, generation_prompt_version);

create index if not exists idx_episodes_hash_voice_created
  on public.episodes(reddit_url_hash, voice_id, created_at desc);

-- 2) Generation events: persist storage-tier and provenance for hit/miss analytics.
alter table public.generation_events
  add column if not exists storage_tier text not null default 'hot',
  add column if not exists cache_provenance text not null default 'canonical_generated';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'generation_events_storage_tier_check'
  ) then
    alter table public.generation_events
      add constraint generation_events_storage_tier_check
      check (storage_tier in ('hot', 'warm', 'archive'));
  end if;
end;
$$;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'generation_events_cache_provenance_check'
  ) then
    alter table public.generation_events
      add constraint generation_events_cache_provenance_check
      check (
        cache_provenance in (
          'exact_voice_hit',
          'fallback_voice_hit',
          'variant_generated',
          'canonical_generated',
          'archive_miss_regenerated'
        )
      );
  end if;
end;
$$;

create index if not exists idx_generation_events_storage_tier_created
  on public.generation_events(storage_tier, created_at desc);

-- 3) Anonymous generation events need the same observability contract as authenticated events.
alter table public.anonymous_generation_events
  add column if not exists storage_tier text not null default 'hot',
  add column if not exists cache_provenance text not null default 'canonical_generated';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'anonymous_generation_events_storage_tier_check'
  ) then
    alter table public.anonymous_generation_events
      add constraint anonymous_generation_events_storage_tier_check
      check (storage_tier in ('hot', 'warm', 'archive'));
  end if;
end;
$$;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'anonymous_generation_events_cache_provenance_check'
  ) then
    alter table public.anonymous_generation_events
      add constraint anonymous_generation_events_cache_provenance_check
      check (
        cache_provenance in (
          'exact_voice_hit',
          'fallback_voice_hit',
          'variant_generated',
          'canonical_generated',
          'archive_miss_regenerated'
        )
      );
  end if;
end;
$$;

create index if not exists idx_anonymous_generation_events_storage_tier_created
  on public.anonymous_generation_events(storage_tier, created_at desc);

-- 4) Seed remote config keys expected by generate-audio storage tier behavior.
insert into public.remote_config (key, value, is_public, description)
values
  ('storage_generation_tier', '"hot"'::jsonb, true, 'Storage tier used for newly generated audio objects'),
  ('storage_tier_hot_bucket', '"audio_cache"'::jsonb, true, 'Hot-tier storage bucket name'),
  ('storage_tier_warm_bucket', '"audio_cache"'::jsonb, true, 'Warm-tier storage bucket name'),
  ('storage_tier_archive_bucket', '"audio_cache"'::jsonb, true, 'Archive-tier storage bucket name'),
  ('storage_probe_timeout_ms', '1500'::jsonb, true, 'HEAD probe timeout for storage availability checks')
on conflict (key) do nothing;

-- 5) Seed feature flags used by GR-04/GR-05 execution paths (disabled by default).
insert into public.feature_flags (key, enabled, is_public, description)
values
  ('feature.gr_04.enabled', false, false, 'Enable GR-04 durable storage probe/regeneration behavior'),
  ('feature.gr_05.enabled', false, false, 'Enable GR-05 requested-voice variant generation behavior')
on conflict (key) do nothing;
