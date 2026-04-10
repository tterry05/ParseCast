# LC-12: Inventory database tables, columns, and live data relevance

## Metadata

- Stage: LastChanges Phase
- Epic: Database Rationalization
- Priority: 1
- Story Type: Refactoring
- Status: Complete
- Depends On: none

## User Story

As a maintainer, I want a full inventory of database tables, columns, and active data usage so that orphaned or irrelevant objects can be safely cleaned up.

## Scope

Use Supabase MCP to inspect all schemas/tables, column contracts, and row-level reality. Produce a table-by-table relevance map that identifies active usage, uncertain ownership, and probable deprecation candidates (explicitly including device_trail/device_trial naming issues and every admin_* table).

## Intended Files

- supabase/migrations/*.sql
- src/types/supabase.generated.ts
- docs/storys/lastchanges/mastercontrol.md
  _(Limit context to these files if possible)_

## Implementation Plan (prepared before edits)

1. Pull authoritative schema inventory from Supabase MCP for every non-system schema with: table name, columns, approximate row count, table owner, and owner-status signals.
2. Correlate public-table usage against repository evidence (supabase/migrations, supabase/functions, src, app, scripts) to classify active vs uncertain/deprecation candidates.
3. Produce explicit decisions for device_trail/device_trial naming and all admin_* tables.
4. Persist findings in this story and append a completion log in mastercontrol.md.
5. Validate checkpoint items empirically before marking story complete.

## Supabase MCP inventory capture

- Project: rlusbqxbsmueiwlfancr (Postcast)
- Capture time: 2026-04-09 15:03:31 -05:00
- MCP sources used:
  - supabase-list_tables (public/auth/storage, verbose)
  - supabase-execute_sql inventory query across all non-system schemas
  - supabase-execute_sql owner/policy status query for public tables

### Full table inventory (all non-system schemas)

| Schema | Table | Approx rows | Table owner | Owner status | RLS | Runtime refs | Migration refs | Columns | Relevance |
| --- | --- | ---: | --- | --- | --- | ---: | ---: | --- | --- |
| auth | audit_log_entries | 0 | supabase_auth_admin | supabase-auth-managed | True | - | - | instance_id, id, payload, created_at, ip_address | Platform-managed schema object (retain). |
| auth | custom_oauth_providers | 0 | supabase_auth_admin | supabase-auth-managed | False | - | - | id, provider_type, identifier, name, client_id, client_secret, acceptable_client_ids, scopes, pkce_enabled, attribute_mapping, authorization_params, enabled, email_optional, issuer, discovery_url, skip_nonce_check, cached_discovery, discovery_cached_at, authorization_url, token_url, userinfo_url, jwks_uri, created_at, updated_at | Platform-managed schema object (retain). |
| auth | flow_state | 0 | supabase_auth_admin | supabase-auth-managed | True | - | - | id, user_id, auth_code, code_challenge_method, code_challenge, provider_type, provider_access_token, provider_refresh_token, created_at, updated_at, authentication_method, auth_code_issued_at, invite_token, referrer, oauth_client_state_id, linking_target_id, email_optional | Platform-managed schema object (retain). |
| auth | identities | 5 | supabase_auth_admin | supabase-auth-managed | True | - | - | provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at, email, id | Platform-managed schema object (retain). |
| auth | instances | 0 | supabase_auth_admin | supabase-auth-managed | True | - | - | id, uuid, raw_base_config, created_at, updated_at | Platform-managed schema object (retain). |
| auth | mfa_amr_claims | 136 | supabase_auth_admin | supabase-auth-managed | True | - | - | session_id, created_at, updated_at, authentication_method, id | Platform-managed schema object (retain). |
| auth | mfa_challenges | 0 | supabase_auth_admin | supabase-auth-managed | True | - | - | id, factor_id, created_at, verified_at, ip_address, otp_code, web_authn_session_data | Platform-managed schema object (retain). |
| auth | mfa_factors | 0 | supabase_auth_admin | supabase-auth-managed | True | - | - | id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret, phone, last_challenged_at, web_authn_credential, web_authn_aaguid, last_webauthn_challenge_data | Platform-managed schema object (retain). |
| auth | oauth_authorizations | 0 | supabase_auth_admin | supabase-auth-managed | False | - | - | id, authorization_id, client_id, user_id, redirect_uri, scope, state, resource, code_challenge, code_challenge_method, response_type, status, authorization_code, created_at, expires_at, approved_at, nonce | Platform-managed schema object (retain). |
| auth | oauth_client_states | 0 | supabase_auth_admin | supabase-auth-managed | False | - | - | id, provider_type, code_verifier, created_at | Platform-managed schema object (retain). |
| auth | oauth_clients | 0 | supabase_auth_admin | supabase-auth-managed | False | - | - | id, client_secret_hash, registration_type, redirect_uris, grant_types, client_name, client_uri, logo_uri, created_at, updated_at, deleted_at, client_type, token_endpoint_auth_method | Platform-managed schema object (retain). |
| auth | oauth_consents | 0 | supabase_auth_admin | supabase-auth-managed | False | - | - | id, user_id, client_id, scopes, granted_at, revoked_at | Platform-managed schema object (retain). |
| auth | one_time_tokens | 2 | supabase_auth_admin | supabase-auth-managed | True | - | - | id, user_id, token_type, token_hash, relates_to, created_at, updated_at | Platform-managed schema object (retain). |
| auth | refresh_tokens | 155 | supabase_auth_admin | supabase-auth-managed | True | - | - | instance_id, id, token, user_id, revoked, created_at, updated_at, parent, session_id | Platform-managed schema object (retain). |
| auth | saml_providers | 0 | supabase_auth_admin | supabase-auth-managed | True | - | - | id, sso_provider_id, entity_id, metadata_xml, metadata_url, attribute_mapping, created_at, updated_at, name_id_format | Platform-managed schema object (retain). |
| auth | saml_relay_states | 0 | supabase_auth_admin | supabase-auth-managed | True | - | - | id, sso_provider_id, request_id, for_email, redirect_to, created_at, updated_at, flow_state_id | Platform-managed schema object (retain). |
| auth | schema_migrations | 76 | supabase_auth_admin | supabase-auth-managed | True | - | - | version | Platform-managed schema object (retain). |
| auth | sessions | 136 | supabase_auth_admin | supabase-auth-managed | True | - | - | id, user_id, created_at, updated_at, factor_id, aal, not_after, refreshed_at, user_agent, ip, tag, oauth_client_id, refresh_token_hmac_key, refresh_token_counter, scopes | Platform-managed schema object (retain). |
| auth | sso_domains | 0 | supabase_auth_admin | supabase-auth-managed | True | - | - | id, sso_provider_id, domain, created_at, updated_at | Platform-managed schema object (retain). |
| auth | sso_providers | 0 | supabase_auth_admin | supabase-auth-managed | True | - | - | id, resource_id, created_at, updated_at, disabled | Platform-managed schema object (retain). |
| auth | users | 149 | supabase_auth_admin | supabase-auth-managed | True | - | - | instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, invited_at, confirmation_token, confirmation_sent_at, recovery_token, recovery_sent_at, email_change_token_new, email_change, email_change_sent_at, last_sign_in_at, raw_app_meta_data, raw_user_meta_data, is_super_admin, created_at, updated_at, phone, phone_confirmed_at, phone_change, phone_change_token, phone_change_sent_at, confirmed_at, email_change_token_current, email_change_confirm_status, banned_until, reauthentication_token, reauthentication_sent_at, is_sso_user, deleted_at, is_anonymous | Platform-managed schema object (retain). |
| auth | webauthn_challenges | 0 | supabase_auth_admin | supabase-auth-managed | False | - | - | id, user_id, challenge_type, session_data, created_at, expires_at | Platform-managed schema object (retain). |
| auth | webauthn_credentials | 0 | supabase_auth_admin | supabase-auth-managed | False | - | - | id, user_id, credential_id, public_key, attestation_type, aaguid, sign_count, transports, backup_eligible, backed_up, friendly_name, created_at, updated_at, last_used_at | Platform-managed schema object (retain). |
| public | ad_reward_events | 0 | postgres | shared-or-system | True | 1 | 9 | id, request_id, actor_type, actor_key, user_id, anonymous_device_id, reward_chars, ad_network, ad_unit_id, placement, created_at | Uncertain: no live rows but still referenced by active code paths. |
| public | admin_allowlist | 1 | postgres | shared-or-system | True | 3 | 15 | id, user_id, role, is_active, created_by, created_at, updated_at | Active admin control path (keep, review in LC-13). |
| public | admin_audit_log | 52 | postgres | shared-or-system | True | 8 | 17 | id, actor_user_id, action, target, details, created_at | Active admin control path (keep, review in LC-13). |
| public | admin_lockdown | 1 | postgres | shared-or-system | True | 5 | 13 | id, is_enabled, reason, updated_by, updated_at | Active admin control path (keep, review in LC-13). |
| public | anonymous_character_usage_ledger | 0 | postgres | device-scoped | True | 3 | 16 | id, device_id, request_id, reddit_url_hash, input_chars, is_cache_hit, counted_as_usage, allowed, chars_used_today, char_limit, ad_reward_chars, total_budget, remaining, denial_reason, created_at | Uncertain: no live rows but still referenced by active code paths. |
| public | anonymous_generation_events | 0 | postgres | device-scoped | True | 6 | 14 | id, device_id, request_id, reddit_url_hash, cache_result, http_status, latency_ms, model_used, created_at, storage_tier, cache_provenance | Uncertain: no live rows but still referenced by active code paths. |
| public | anonymous_usage_counters | 3 | postgres | device-scoped | True | 10 | 71 | device_id, daily_count, daily_limit, last_reset_at, created_at, updated_at, daily_chars_used, daily_char_limit, ad_reward_chars, ad_reward_counter | Active data path. |
| public | app_control_config | 1 | postgres | shared-or-system | False | 2 | 4 | id, version, updated_at, updated_by, hot_stories_enabled, account_tab_enabled, session_diagnostics_enabled, requested_voice_variant_generation_enabled, storage_probe_enabled, default_voice_id, free_voice_allowlist, pro_voice_allowlist, premium_voice_allowlist, banner_enabled, banner_message, banner_type, banner_starts_at, banner_expires_at, banner_duration_seconds, read_only_mode_enabled, emergency_stop_enabled, emergency_stop_message, ads_enabled, cache_precedence_mode, voice_generation_allowed_on_cache_hit, voice_generation_pro_only, max_voice_variants_per_story, nsfw_allowed, gemini_text_model, gemini_tts_model, storage_generation_tier, storage_tier_hot_bucket, storage_tier_warm_bucket, storage_tier_archive_bucket, storage_probe_timeout_ms, free_post_char_cap, pro_post_char_cap, free_library_max_items, pro_library_max_items, hard_daily_limit, count_cache_hit_as_usage, admin_rate_limit_exempt, minimum_text_length, ad_reward_char_increment, preroll_enabled, preroll_frequency, preroll_cooldown_seconds, preroll_daily_cap, preroll_timeout_ms, preroll_house_ad_creative, preroll_house_ad_audio_url, preroll_house_ad_id, preroll_house_ad_audio_mime_type, preroll_house_ad_duration_seconds, preroll_house_ad_provider | Active data path. |
| public | device_trials | 1 | postgres | shared-or-system | True | 3 | 5 | device_id, user_id, created_at | Active entitlement gate; naming cleanup needed in docs for device_trial/device_trail references. |
| public | downloaded_episodes | 0 | postgres | user-owned | True | 8 | 52 | id, user_id, episode_id, local_file_uri, file_size_bytes, downloaded_at, last_accessed_at | Uncertain: no live rows but still referenced by active code paths. |
| public | edge_idempotency_markers | 0 | postgres | shared-or-system | False | 5 | 2 | key, value, created_at | Uncertain: no live rows but still referenced by active code paths. |
| public | episode_likes | 9 | postgres | user-owned | True | 6 | 11 | episode_id, user_id, created_at | Active data path. |
| public | episodes | 50 | postgres | user-owned | True | 93 | 64 | id, reddit_url, reddit_url_hash, subreddit, title, source_post_id, source_author, audio_url, audio_mime_type, duration_seconds, voice_id, generation_model, generation_prompt_version, content_fingerprint, cache_hit_count, created_at, storage_tier, storage_bucket, storage_path, cache_provenance, variant_generation_reason, last_accessed_at, last_cache_hit_at, generation_mode, podcast_host_voice_id, podcast_guest_voice_id, user_id, play_count, like_count, is_public, contains_swearing, contains_nsfw | Active data path. |
| public | generation_character_usage_ledger | 11 | postgres | shared-or-system | True | 3 | 16 | id, user_id, request_id, reddit_url_hash, input_chars, is_cache_hit, counted_as_usage, allowed, chars_used_today, char_limit, ad_reward_chars, total_budget, remaining, denial_reason, created_at | Active data path. |
| public | generation_events | 16 | postgres | user-owned | True | 7 | 24 | id, user_id, request_id, reddit_url_hash, cache_result, http_status, latency_ms, model_used, created_at, storage_tier, cache_provenance, episode_id, generation_type, is_podcast_mode, credits_consumed, estimated_cost_usd | Active data path. |
| public | generation_jobs | 39 | postgres | user-owned | True | 9 | 21 | id, actor_type, actor_key, user_id, anonymous_device_id, request_id, canonical_url, reddit_url_hash, requested_voice_id, generation_mode, podcast_host_voice_id, podcast_guest_voice_id, trigger_source, status, episode_id, error_message, retryable, created_at, started_at, completed_at, updated_at | Active data path. |
| public | playback_ad_events | 66 | postgres | shared-or-system | True | 3 | 9 | id, request_id, event_name, episode_id, actor_type, actor_key, user_id, anonymous_device_id, ad_id, reason, elapsed_ms, created_at | Active data path. |
| public | playlist_items | 0 | postgres | user-owned | True | 7 | 39 | playlist_id, episode_id, position, added_at | Uncertain: no live rows but still referenced by active code paths. |
| public | playlists | 0 | postgres | user-owned | True | 53 | 69 | id, user_id, name, description, is_system, created_at, updated_at | Uncertain: no live rows but still referenced by active code paths. |
| public | profiles | 10 | postgres | shared-or-system | True | 42 | 196 | id, role, plan_tier, daily_count, daily_limit, last_reset_at, ads_impression_count, interstitial_counter, created_at, updated_at, library_item_count, preferred_voice, preferred_playback_speed, preferred_audio_quality, daily_chars_used, daily_char_limit, ad_reward_chars, ad_reward_counter, trial_generations_remaining, credit_balance, is_premium, premium_expires_at, subscription_credits, total_downloads_bytes, download_quota_bytes | Active data path. |
| public | reported_issues | 2 | postgres | user-owned | True | 2 | 19 | id, reporter_user_id, reporter_is_anonymous, anonymous_device_id, source, issue_details, status, app_platform, app_version, metadata, resolved_at, created_at, updated_at | Active data path. |
| public | rewarded_ad_grants | 0 | postgres | user-owned | True | 7 | 8 | id, user_id, ad_impression_id, granted_at, consumed | Uncertain: no live rows but still referenced by active code paths. |
| public | user_library | 7 | postgres | user-owned | True | 9 | 27 | user_id, episode_id, saved_at | Active data path. |
| public | user_quotas | 11 | postgres | user-owned | True | 23 | 30 | user_id, daily_chars_used, daily_char_limit, ad_reward_chars, ad_reward_counter, last_reset_at, trial_generations_remaining, subscription_credits, credit_balance, rewarded_grant_count, created_at, updated_at | Active data path. |
| realtime | messages | 0 | supabase_realtime_admin | supabase-realtime-managed | True | - | - | topic, extension, payload, event, private, updated_at, inserted_at, id | Platform-managed schema object (retain). |
| realtime | schema_migrations | 68 | supabase_admin | supabase-realtime-managed | False | - | - | version, inserted_at | Platform-managed schema object (retain). |
| realtime | subscription | 0 | supabase_admin | supabase-realtime-managed | False | - | - | id, subscription_id, entity, filters, claims, claims_role, created_at, action_filter | Platform-managed schema object (retain). |
| storage | buckets | 1 | supabase_storage_admin | supabase-storage-managed | True | - | - | id, name, owner, created_at, updated_at, public, avif_autodetection, file_size_limit, allowed_mime_types, owner_id, type | Platform-managed schema object (retain). |
| storage | buckets_analytics | 0 | supabase_storage_admin | supabase-storage-managed | True | - | - | name, type, format, created_at, updated_at, id, deleted_at | Platform-managed schema object (retain). |
| storage | buckets_vectors | 0 | supabase_storage_admin | supabase-storage-managed | True | - | - | id, type, created_at, updated_at | Platform-managed schema object (retain). |
| storage | migrations | 59 | supabase_storage_admin | supabase-storage-managed | True | - | - | id, name, hash, executed_at | Platform-managed schema object (retain). |
| storage | objects | 52 | supabase_storage_admin | supabase-storage-managed | True | - | - | id, bucket_id, name, owner, created_at, updated_at, last_accessed_at, metadata, path_tokens, version, owner_id, user_metadata | Platform-managed schema object (retain). |
| storage | s3_multipart_uploads | 0 | supabase_storage_admin | supabase-storage-managed | True | - | - | id, in_progress_size, upload_signature, bucket_id, key, version, owner_id, created_at, user_metadata, metadata | Platform-managed schema object (retain). |
| storage | s3_multipart_uploads_parts | 0 | supabase_storage_admin | supabase-storage-managed | True | - | - | id, upload_id, size, part_number, bucket_id, key, etag, owner_id, version, created_at | Platform-managed schema object (retain). |
| storage | vector_indexes | 0 | supabase_storage_admin | supabase-storage-managed | True | - | - | id, name, bucket_id, data_type, dimension, distance_metric, metadata_configuration, created_at, updated_at | Platform-managed schema object (retain). |
| supabase_migrations | schema_migrations | 46 | postgres | supabase-migrations-managed | False | - | - | version, statements, name, created_by, idempotency_key, rollback | Platform-managed schema object (retain). |
| vault | secrets | 0 | supabase_admin | supabase-vault-managed | False | - | - | id, name, description, secret, key_id, nonce, created_at, updated_at | Platform-managed schema object (retain). |

### Public table relevance map (cleanup-focused)

| Table | Owner status | Approx rows | Runtime refs | Migration refs | Decision | Evidence |
| --- | --- | ---: | ---: | ---: | --- | --- |
| ad_reward_events | shared-or-system | 0 | 1 | 9 | Uncertain: no live rows but still referenced by active code paths. | rows=0; runtime_refs=1; migration_refs=9 |
| admin_allowlist | shared-or-system | 1 | 3 | 15 | Active admin control path (keep, review in LC-13). | rows=1; runtime_refs=3; migration_refs=15 |
| admin_audit_log | shared-or-system | 52 | 8 | 17 | Active admin control path (keep, review in LC-13). | rows=52; runtime_refs=8; migration_refs=17 |
| admin_lockdown | shared-or-system | 1 | 5 | 13 | Active admin control path (keep, review in LC-13). | rows=1; runtime_refs=5; migration_refs=13 |
| anonymous_character_usage_ledger | device-scoped | 0 | 3 | 16 | Uncertain: no live rows but still referenced by active code paths. | rows=0; runtime_refs=3; migration_refs=16 |
| anonymous_generation_events | device-scoped | 0 | 6 | 14 | Uncertain: no live rows but still referenced by active code paths. | rows=0; runtime_refs=6; migration_refs=14 |
| anonymous_usage_counters | device-scoped | 3 | 10 | 71 | Active data path. | rows=3; runtime_refs=10; migration_refs=71 |
| app_control_config | shared-or-system | 1 | 2 | 4 | Active data path. | rows=1; runtime_refs=2; migration_refs=4 |
| device_trials | shared-or-system | 1 | 3 | 5 | Active entitlement gate; naming cleanup needed in docs for device_trial/device_trail references. | rows=1; runtime_refs=3; migration_refs=5 |
| downloaded_episodes | user-owned | 0 | 8 | 52 | Uncertain: no live rows but still referenced by active code paths. | rows=0; runtime_refs=8; migration_refs=52 |
| edge_idempotency_markers | shared-or-system | 0 | 5 | 2 | Uncertain: no live rows but still referenced by active code paths. | rows=0; runtime_refs=5; migration_refs=2 |
| episode_likes | user-owned | 9 | 6 | 11 | Active data path. | rows=9; runtime_refs=6; migration_refs=11 |
| episodes | user-owned | 50 | 93 | 64 | Active data path. | rows=50; runtime_refs=93; migration_refs=64 |
| generation_character_usage_ledger | shared-or-system | 11 | 3 | 16 | Active data path. | rows=11; runtime_refs=3; migration_refs=16 |
| generation_events | user-owned | 16 | 7 | 24 | Active data path. | rows=16; runtime_refs=7; migration_refs=24 |
| generation_jobs | user-owned | 39 | 9 | 21 | Active data path. | rows=39; runtime_refs=9; migration_refs=21 |
| playback_ad_events | shared-or-system | 66 | 3 | 9 | Active data path. | rows=66; runtime_refs=3; migration_refs=9 |
| playlist_items | user-owned | 0 | 7 | 39 | Uncertain: no live rows but still referenced by active code paths. | rows=0; runtime_refs=7; migration_refs=39 |
| playlists | user-owned | 0 | 53 | 69 | Uncertain: no live rows but still referenced by active code paths. | rows=0; runtime_refs=53; migration_refs=69 |
| profiles | shared-or-system | 10 | 42 | 196 | Active data path. | rows=10; runtime_refs=42; migration_refs=196 |
| reported_issues | user-owned | 2 | 2 | 19 | Active data path. | rows=2; runtime_refs=2; migration_refs=19 |
| rewarded_ad_grants | user-owned | 0 | 7 | 8 | Uncertain: no live rows but still referenced by active code paths. | rows=0; runtime_refs=7; migration_refs=8 |
| user_library | user-owned | 7 | 9 | 27 | Active data path. | rows=7; runtime_refs=9; migration_refs=27 |
| user_quotas | user-owned | 11 | 23 | 30 | Active data path. | rows=11; runtime_refs=23; migration_refs=30 |

## Candidate analysis (orphans / uncertain / deprecation)

### device_trail / device_trial naming status (explicit)

- DB reality via MCP query: only public.device_trials exists (no device_trail and no singular device_trial).
- Evidence of live usage for device_trials:
  - migration create + policy hardening: supabase/migrations/20260404103000_followup_subscription_credits_and_device_trials.sql:8
  - entitlement checks read/write the table: supabase/functions/check-entitlement/index.ts:518, supabase/functions/check-entitlement/index.ts:546
- device_trail appears only in story docs wording (docs/storys/lastchanges/12-lc-12-inventory-database-and-find-orphans.md:18, docs/storys/lastchanges/13-lc-13-rationalize-admin-and-device-trial-tables.md:18), indicating naming drift rather than a live table.
- Decision: treat device_trail / singular device_trial as documentation/label debt; retain device_trials table.

### admin_* family status (explicit)

Live admin_* tables from MCP: admin_allowlist, admin_audit_log, admin_lockdown.

- admin_allowlist (rows=1): created and policy-managed in migrations (20260325050000_threadcast_schema.sql:165, :660), used by admin grant tooling (scripts/grant-admin.ts:136).
- admin_audit_log (rows=52): written by active admin functions (supabase/functions/admin-config-update/index.ts:382, supabase/functions/admin-kill-switch-toggle/index.ts:71, supabase/functions/admin-dashboard-snapshot/index.ts:52).
- admin_lockdown (rows=1): read/write in lockdown flows (supabase/functions/lockdown-status/index.ts:39, supabase/functions/admin-kill-switch-toggle/index.ts:48).

Decision: no immediate admin-table drops in LC-12; defer structural rationalization to LC-13 with current tables marked active.

### Uncertain but not immediate-drop candidates (public)

- ad_reward_events: 0 rows, runtime refs=1, migration refs=9.
- anonymous_character_usage_ledger: 0 rows, runtime refs=3, migration refs=16.
- anonymous_generation_events: 0 rows, runtime refs=6, migration refs=14.
- downloaded_episodes: 0 rows, runtime refs=8, migration refs=52.
- edge_idempotency_markers: 0 rows, runtime refs=5, migration refs=2.
- playlist_items: 0 rows, runtime refs=7, migration refs=39.
- playlists: 0 rows, runtime refs=53, migration refs=69.
- rewarded_ad_grants: 0 rows, runtime refs=7, migration refs=8.

### Confirmed orphan/deprecation candidates (public)

- No confirmed public-table orphans by current code-reference + row-count heuristics.

## Validation Checkpoint

- [x] Supabase MCP inventory includes all table names, columns, approximate row counts, and owner status.
- [x] Orphan/deprecation candidates are documented with evidence for each item.
- [x] Candidate list explicitly addresses device_trail/device_trial and admin_* families.

