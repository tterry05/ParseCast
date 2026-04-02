# Recovered Audio Storage Migration Plan (ParseCast)

**Status:** Recovered planning artifact for future implementation  
**Scope:** Audio object storage strategy only (cache-first episode model)  
**Date:** 2026-04-02

## 1) Problem statement and current constraints

ParseCast currently stores generated episode audio in Supabase Storage (`audio_cache`) and keeps episode metadata in Postgres (`episodes`). This works for early launch, but long-term audio volume growth creates two risks:

1. **Runway pressure on a single storage provider** (storage + egress concentration).
2. **Migration risk** if we need to shift providers later without breaking cache-hit behavior.

### Current repo-aligned constraints

- Cache identity is canonical URL hash first (`reddit_url_hash`) with variant uniqueness (`reddit_url_hash + voice_id + generation_model + generation_prompt_version`).
- `generate-audio` already persists `storage_tier`, `storage_bucket`, `storage_path`, `cache_provenance`, `last_accessed_at`, `last_cache_hit_at`.
- Storage tier config already exists (`storage_generation_tier`, `storage_tier_hot_bucket`, `storage_tier_warm_bucket`, `storage_tier_archive_bucket`).
- Optional availability probing already exists (`storage_probe_enabled`, `storage_probe_timeout_ms`).
- API contract expects direct playable `audioUrl`; we should avoid breaking client playback behavior.
- Cache-first behavior must remain: **canonicalize URL -> hash -> return cached episode when available -> regenerate only on true miss/unavailable object**.

## 2) Options comparison (free-tier runway + migration ease focus)

| Option | Summary | Free-tier runway (practical) | Migration ease later | Risks / tradeoffs | Verdict |
|---|---|---|---|---|---|
| A. Supabase-only (optimize lifecycle) | Keep all tiers in Supabase buckets, add cleanup/transcoding policies | **Low-Medium** (simple but egress/storage remain concentrated) | **Medium** (still one-provider coupling) | Cheapest to operate initially, but weakest hedge against scale cost | Good short-term baseline only |
| B. Supabase hot + external S3-compatible warm/archive | Keep hot cache in Supabase; move warm/archive to low-cost object storage (R2/B2/S3-compatible) behind CDN | **High** (larger low-cost runway, lower unit cost for older content) | **High** (S3-compatible interfaces reduce lock-in) | Requires dual-write/copy jobs and object-location tracking | **Recommended** |
| C. Full S3/CDN primary now | Move all audio storage out of Supabase immediately | **Medium-High** | **Medium** | Bigger immediate migration blast radius; more operational setup now | Too risky for near-term |
| D. Multi-provider active-active from day one | Write/read across multiple providers concurrently | **High (resilience)** | **Very High** | Highest engineering and ops complexity early | Overkill for current stage |

### Why Option B wins for ParseCast

- Preserves current working path (Supabase hot cache) while adding cost-efficient storage runway.
- Minimizes user-facing risk via phased dual-write/read rollout.
- Uses existing tier fields and cache provenance model already present in schema/function code.
- Keeps future provider changes incremental instead of hard cutovers.

## 3) Recommended architecture (ParseCast-specific)

## 3.1 Source of truth and cache model

- **Metadata + cache index:** stay in Supabase Postgres (`episodes`, `generation_events`, `anonymous_generation_events`).
- **Object storage strategy:** tiered and provider-aware.
  - **Hot tier:** Supabase `audio_cache` (fastest compatibility path, immediate cache hits).
  - **Warm tier:** external S3-compatible bucket + CDN domain.
  - **Archive tier:** cheapest object tier for low-demand content, rehydratable.

## 3.2 Data model evolution (additive, low-risk)

Keep existing `episodes.storage_*` columns for compatibility, then add a child table for multi-location tracking:

```sql
create table if not exists public.episode_audio_objects (
  id uuid primary key default gen_random_uuid(),
  episode_id uuid not null references public.episodes(id) on delete cascade,
  storage_tier text not null check (storage_tier in ('hot','warm','archive')),
  provider text not null,               -- supabase | r2 | s3 | b2
  bucket text not null,
  object_key text not null,
  public_url text not null,
  content_type text not null default 'audio/wav',
  size_bytes bigint,
  etag text,
  checksum_sha256 text,
  replicated_at timestamptz,
  last_verified_at timestamptz,
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  unique (provider, bucket, object_key)
);

create index if not exists idx_episode_audio_objects_episode_tier
  on public.episode_audio_objects(episode_id, storage_tier, created_at desc);
```

## 3.3 Read/write behavior (cache-first preserved)

**Write path (cache miss generation):**
1. Generate audio.
2. Upload hot object (Supabase) as today.
3. If dual-write enabled, replicate to warm provider asynchronously/synchronously by config.
4. Insert/update `episodes` + `episode_audio_objects`.
5. Return playable URL from primary location.

**Read path (cache hit):**
1. Lookup episode by hash + variant key (existing behavior).
2. If primary object available, return immediately.
3. If unavailable and probe confirms missing, try alternate object locations by policy (`hot -> warm -> archive`).
4. If warm/archive found, return it (or rehydrate to hot in background).
5. If no object exists, regenerate and mark provenance (`archive_miss_regenerated` path already compatible).

## 3.4 Remote config additions

Add rollout controls (no app release required):

- `storage_dual_write_enabled` (bool)
- `storage_read_order` (json array, e.g. `["hot","warm","archive"]`)
- `storage_primary_provider` (text)
- `storage_rehydrate_hot_on_archive_hit` (bool)
- `storage_backfill_enabled` (bool)
- `storage_backfill_batch_size` (number)
- `storage_copy_timeout_ms` (number)
- `storage_cdn_base_url` (text)

## 4) Phased migration plan (low-risk rollout)

## Phase 0 - Baseline guardrails (no behavior change)

- Confirm dashboards for cache hit/miss, object probe failures, storage-upload failures, regeneration causes.
- Verify current `episodes.storage_*` fields are populated for new writes.
- Add runbook for manual rollback (`disable dual-write/read flags`).

**Exit criteria:** baseline metrics stable for 7 days.

## Phase 1 - Schema + abstraction preparation

- Add `episode_audio_objects` table (additive migration).
- Add storage-provider abstraction module in `generate-audio` (upload, probe, copy, URL resolve).
- Keep default behavior unchanged (Supabase-only reads/writes).

**Exit criteria:** no API contract changes; existing tests pass.

## Phase 2 - Dual-write for new episodes (canary)

- Enable `storage_dual_write_enabled` for a small percentage.
- On generation, write hot + warm object for canary traffic.
- Validate checksum/size parity and URL playability.

**Rollback:** set `storage_dual_write_enabled=false`.

**Exit criteria:** object parity >99.9%, no significant latency regression.

## Phase 3 - Historical backfill

- Run scheduled backfill worker to copy high-value historical episodes to warm tier.
- Prioritize by `last_accessed_at`, `cache_hit_count`, then recency.
- Persist copy status in `episode_audio_objects`.

**Rollback:** stop worker; existing hot reads remain intact.

**Exit criteria:** target % of historical catalog replicated.

## Phase 4 - Progressive read fallback activation

- Enable alternate-tier read fallback when hot object is missing/unavailable.
- Start with internal/admin traffic, then ramp.
- Optionally enable rehydrate-to-hot on warm/archive hit.

**Rollback:** revert `storage_read_order` to hot-only.

**Exit criteria:** reduced regeneration-from-missing-object events.

## Phase 5 - Lifecycle policy automation

- Promote/demote object tier by demand:
  - Hot: recent/high-hit
  - Warm: aging/moderate-hit
  - Archive: low-demand long-tail
- Keep metadata indefinitely even when object is archived.

**Exit criteria:** measurable storage cost reduction without increased user-visible failures.

## Phase 6 - Default posture and de-risking

- Make warm/archive strategy default for scale.
- Keep hot as performance tier, not full catalog tier.
- Document provider-switch procedure (warm provider A -> B) using `episode_audio_objects` backfill/cutover.

**Exit criteria:** provider migration can be executed without client changes.

## 5) Operational considerations

## 5.1 Cost management

- Track cost per playable minute by tier/provider.
- Monitor:
  - Stored bytes by tier
  - Egress bytes by tier
  - Cache-hit rate vs regeneration rate
  - Object copy/rehydration volume
- Add monthly budget alerts tied to remote-config safety switches.

## 5.2 Lifecycle policy

- Use `last_accessed_at`, `last_cache_hit_at`, and `cache_hit_count` as movement signals.
- Suggested starting policy:
  - Hot retention: last access <= 30 days
  - Warm retention: 31-180 days
  - Archive: >180 days or very low demand
- Never delete metadata when demoting object tiers.

## 5.3 Caching/CDN

- Keep content-addressed object keys (`tier/hash/voice-model-prompt.ext`) for immutable caching.
- Serve through CDN with long-lived immutable cache headers.
- Use custom media domain for provider abstraction; avoid hard-coding provider URLs in client logic.

## 5.4 Observability and SLOs

- Emit structured fields on every request:
  - `request_id`, `episode_id`, `reddit_url_hash_prefix`
  - `cache_result`, `cache_provenance`
  - `storage_tier`, `storage_provider`
  - `probe_status`, `fallback_used`
  - `latency_ms`
- Create alerts for:
  - Storage upload failure spikes
  - Probe failure spikes
  - Archive miss regeneration spikes
  - CDN 4xx/5xx anomalies

## 5.5 Fallback and resilience

- If preferred tier fails, fallback to next tier per `storage_read_order`.
- If all tiers fail and metadata exists, regenerate and overwrite hot tier.
- Use circuit breaker: temporarily disable external reads if provider error rate exceeds threshold.
- Keep Supabase hot path available as emergency fallback while migration ramps.

## 6) Implementation checklist (next execution slice)

1. Add `episode_audio_objects` migration + indexes.
2. Add provider abstraction in `supabase/functions/generate-audio/index.ts`.
3. Add remote config keys for dual-write/read order/backfill controls.
4. Add copy/backfill worker (scheduled function).
5. Add dashboards + alerts for tiered storage outcomes.
6. Run phased rollout exactly in order (0 -> 6), with rollback switches documented.

---

This plan keeps ParseCast’s cache-first episode model intact while removing single-provider storage pressure and enabling future storage-provider upgrades with low rollout risk.
