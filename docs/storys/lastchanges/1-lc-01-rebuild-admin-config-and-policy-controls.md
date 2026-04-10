# LC-01: Audit admin controls vs app config contract

## Metadata

- Stage: LastChanges Phase
- Epic: Admin Control Plane Cleanup
- Priority: 1
- Story Type: Refactoring
- Status: Done
- Depends On: none

## User Story

As a product operator, I want a clear mapping between admin screen controls and `app_control_config` so that the dashboard only exposes controls that are understood and supported.

## Scope

Use Supabase MCP to read `public.app_control_config` and inventory every key currently stored. Audit the ParseCastWeb admin surfaces and create a keep/remove matrix that identifies exactly which controls are on the current admin screen. Flag confusing or unclear controls called out by product (`storage_tier_bucket`, `storage_generation_tier`, `cache_presidence`, `storage_probe_enabled`, `session_dianostics`, `ad_reward_char_increment`, and `preroll_*`) and classify each as either remove or explicitly implement.

The audit must respect scope boundaries: web/admin edits in `projects/parsecastweb`, DB/config edits in repository `supabase` directories.

## Intended Files

- `projects/parsecastweb/src/lib/admin-dashboard.ts`
- `projects/parsecastweb/src/lib/report-issues.ts`
- `supabase/functions/_shared/config.ts`
- `supabase/migrations/20260409000000_rebuild_admin_config_backend.sql`
  _(Limit context to these files if possible)_

## Validation Checkpoint

- [x] Supabase MCP query output shows the full current `app_control_config` keyset.
- [x] A keep/remove contract is captured and references only current admin-screen controls.
- [x] `npx jest --runInBand --runTestsByPath test\src\projects\parsecastweb\report-issues-lib.test.ts`

## Implementation Plan (LC-01)

1. Read the currently intended files and inventory existing config contracts (`parsecastweb` helper types + Supabase migration/config types).
2. Pull the live `public.app_control_config` keyset with Supabase MCP and treat it as the source of truth for active keys.
3. Map current admin-screen writable controls to the live keyset and classify each control as **keep** or **remove**.
4. Explicitly classify product-flagged ambiguous keys (`storage_tier_bucket`, `storage_generation_tier`, `cache_presidence`, `storage_probe_enabled`, `session_dianostics`, `ad_reward_char_increment`, `preroll_*`) as remove vs explicitly implement.
5. Apply any contract-alignment updates in the intended files and re-run the required validation test.

## Supabase MCP Evidence: Current `public.app_control_config` Keyset

Query used:

```sql
select key
from (
  select jsonb_object_keys(to_jsonb(cfg) - 'id' - 'version' - 'updated_at' - 'updated_by') as key
  from public.app_control_config as cfg
  where id = 1
) as keys
order by key;
```

Result count: **51 keys**  
Observed keys:

- account_tab_enabled
- ad_reward_char_increment
- admin_rate_limit_exempt
- ads_enabled
- banner_duration_seconds
- banner_enabled
- banner_expires_at
- banner_message
- banner_starts_at
- banner_type
- cache_precedence_mode
- count_cache_hit_as_usage
- default_voice_id
- emergency_stop_enabled
- emergency_stop_message
- free_library_max_items
- free_post_char_cap
- free_voice_allowlist
- gemini_text_model
- gemini_tts_model
- hard_daily_limit
- hot_stories_enabled
- max_voice_variants_per_story
- minimum_text_length
- nsfw_allowed
- premium_voice_allowlist
- preroll_cooldown_seconds
- preroll_daily_cap
- preroll_enabled
- preroll_frequency
- preroll_house_ad_audio_mime_type
- preroll_house_ad_audio_url
- preroll_house_ad_creative
- preroll_house_ad_duration_seconds
- preroll_house_ad_id
- preroll_house_ad_provider
- preroll_timeout_ms
- pro_library_max_items
- pro_post_char_cap
- pro_voice_allowlist
- read_only_mode_enabled
- requested_voice_variant_generation_enabled
- session_diagnostics_enabled
- storage_generation_tier
- storage_probe_enabled
- storage_probe_timeout_ms
- storage_tier_archive_bucket
- storage_tier_hot_bucket
- storage_tier_warm_bucket
- voice_generation_allowed_on_cache_hit
- voice_generation_pro_only

## Keep/Remove Matrix Mapped to Current Admin-Screen Controls

Current admin-screen control set was mapped from the active admin write surface (`admin-config-update` supported keys), then checked against the live MCP keyset and the current `app_control_config` contract.

### Keep

| Admin control key | In MCP keyset | In current contract | Decision | Reason |
| --- | --- | --- | --- | --- |
| hot_stories_enabled | Yes | Yes | Keep | Active app toggle. |
| account_tab_enabled | Yes | Yes | Keep | Active app toggle. |
| session_diagnostics_enabled | Yes | Yes | Keep | Active client diagnostics toggle. |
| ads_enabled | Yes | Yes | Keep | Active monetization toggle. |
| hard_daily_limit | Yes | Yes | Keep | Active rate-limit control. |
| cache_precedence_mode | Yes | Yes | Keep | Active cache/voice policy key. |
| gemini_text_model | Yes | Yes | Keep | Active generation model selector. |
| gemini_tts_model | Yes | Yes | Keep | Active TTS model selector. |
| free_post_char_cap | Yes | Yes | Keep | Active free-tier quota cap. |
| pro_post_char_cap | Yes | Yes | Keep | Active pro-tier quota cap. |
| default_voice_id | Yes | Yes | Keep | Active default voice control. |
| premium_voice_allowlist | Yes | Yes | Keep | Active premium voice control. |
| read_only_mode_enabled | Yes | Yes | Keep | Active global read-only toggle. |
| banner_message | Yes | Yes | Keep | Active app banner payload. |
| banner_type | Yes | Yes | Keep | Active app banner severity. |
| count_cache_hit_as_usage | Yes | Yes | Keep | Active quota accounting policy. |
| admin_rate_limit_exempt | Yes | Yes | Keep | Active admin-policy control. |

### Remove

| Admin control key | In MCP keyset | In current contract | Decision | Reason |
| --- | --- | --- | --- | --- |
| story_intake_search_enabled | No | No | Remove | Already retired; currently a compatibility no-op only. |
| free_voice_allowlist | Yes | No | Remove | Legacy split allowlist; contract uses canonical premium voice allowlist. |
| pro_voice_allowlist | Yes | No | Remove | Legacy split allowlist; contract uses canonical premium voice allowlist. |
| emergency_stop_enabled | Yes | No | Remove | Replaced by lockdown/emergency controls outside `app_control_config`. |
| emergency_stop_message | Yes | No | Remove | Replaced by lockdown reason messaging flow. |
| banner_enabled | Yes | No | Remove | Redundant with banner content-driven rendering policy. |
| banner_starts_at | Yes | No | Remove | Not part of current implemented banner contract. |
| banner_expires_at | Yes | No | Remove | Not part of current implemented banner contract. |
| banner_duration_seconds | Yes | No | Remove | Not part of current implemented banner contract. |
| free_library_max_items | Yes | No | Remove | Legacy library-cap control not in current contract. |
| pro_library_max_items | Yes | No | Remove | Legacy library-cap control not in current contract. |

## Required Explicit Classification of Flagged Keys

| Product-flagged key | Canonical mapping | Decision | Rationale |
| --- | --- | --- | --- |
| storage_tier_bucket | `storage_tier_hot_bucket` / `storage_tier_warm_bucket` / `storage_tier_archive_bucket` | Remove (alias) | Singular alias is ambiguous and not a canonical stored key. |
| storage_generation_tier | `storage_generation_tier` | Explicitly implement | Runtime uses this key in generation paths; keep as canonical control. |
| cache_presidence | `cache_precedence_mode` | Remove (typo alias) | Typo alias is non-canonical; canonical cache policy key is implemented. |
| storage_probe_enabled | `storage_probe_enabled` | Explicitly implement | Runtime cache/storage probe path reads this key. |
| session_dianostics | `session_diagnostics_enabled` | Remove (typo alias) | Typo alias is non-canonical; canonical diagnostics key is implemented. |
| ad_reward_char_increment | `ad_reward_char_increment` | Explicitly implement | Rewarded-ad crediting logic reads this key. |
| preroll_* | `preroll_enabled`, `preroll_frequency`, `preroll_cooldown_seconds`, `preroll_daily_cap`, `preroll_timeout_ms`, `preroll_house_ad_*` | Explicitly implement | Preroll decision/event flows are runtime-backed and should stay canonical. |

