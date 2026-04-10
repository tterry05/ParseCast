import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

export type CachePrecedenceMode =
  | "return_cached_any_voice"
  | "match_requested_voice"
  | "prefer_requested_voice_with_budget_guard";
export type StorageTier = "hot" | "warm" | "archive";
export type BannerType = "info" | "warning" | "error";
export type PrerollProvider = "admob_test" | "house";

/**
 * LC-01 canonical naming decisions:
 * - Removed aliases: storage_tier_bucket, cache_presidence, session_dianostics.
 * - Runtime-backed keys retained for explicit implementation: storage_generation_tier,
 *   storage_probe_enabled, ad_reward_char_increment, and preroll_* controls.
 *
 * LC-13 control-plane persistence decisions:
 * - app_control_config is the authoritative admin configuration table.
 * - admin_allowlist/admin_audit_log stay as required authorization and audit exceptions.
 * - admin_lockdown remains an operational exception, synchronized to read_only_mode_enabled.
 * - device_trials is the canonical table name for device trial tracking.
 */
export interface AppControlConfigRow {
  id: number;
  version: number;
  updated_at: string;
  updated_by: string | null;
  hot_stories_enabled: boolean;
  account_tab_enabled: boolean;
  session_diagnostics_enabled: boolean;
  requested_voice_variant_generation_enabled: boolean;
  storage_probe_enabled: boolean;
  default_voice_id: string;
  banner_message: string | null;
  banner_type: BannerType | null;
  read_only_mode_enabled: boolean;
  ads_enabled: boolean;
  cache_precedence_mode: CachePrecedenceMode;
  voice_generation_allowed_on_cache_hit: boolean;
  voice_generation_pro_only: boolean;
  max_voice_variants_per_story: number;
  nsfw_allowed: boolean;
  gemini_text_model: string;
  gemini_tts_model: string;
  storage_generation_tier: StorageTier;
  storage_tier_hot_bucket: string;
  storage_tier_warm_bucket: string;
  storage_tier_archive_bucket: string;
  storage_probe_timeout_ms: number;
  free_post_char_cap: number;
  pro_post_char_cap: number;
  premium_voice_allowlist: unknown;
  hard_daily_limit: number;
  count_cache_hit_as_usage: boolean;
  admin_rate_limit_exempt: boolean;
  minimum_text_length: number;
  ad_reward_char_increment: number;
  preroll_enabled: boolean;
  preroll_frequency: number;
  preroll_cooldown_seconds: number;
  preroll_daily_cap: number;
  preroll_timeout_ms: number;
  preroll_house_ad_creative: unknown;
  preroll_house_ad_audio_url: string | null;
  preroll_house_ad_id: string;
  preroll_house_ad_audio_mime_type: string;
  preroll_house_ad_duration_seconds: number;
  preroll_house_ad_provider: PrerollProvider;
}

export type AppControlConfigKey = Exclude<
  keyof AppControlConfigRow,
  "id" | "version" | "updated_at" | "updated_by"
>;

export type AppControlConfigPatch = Partial<Omit<AppControlConfigRow, "id" | "version" | "updated_at" | "updated_by">>;

export interface ConfigEntry {
  key: string;
  value: unknown;
}

export interface ConfigSnapshot {
  row: AppControlConfigRow | null;
  error: string | null;
}

interface CachedConfigSnapshot {
  expiresAt: number;
  row: AppControlConfigRow | null;
  error: string | null;
}

const APP_CONTROL_CONFIG_TABLE = "app_control_config";
const APP_CONTROL_CONFIG_ROW_ID = 1;
const CACHE_TTL_MS = 30_000;
const APP_CONTROL_CONFIG_KEYS = [
  "account_tab_enabled",
  "ad_reward_char_increment",
  "admin_rate_limit_exempt",
  "ads_enabled",
  "banner_message",
  "banner_type",
  "cache_precedence_mode",
  "count_cache_hit_as_usage",
  "default_voice_id",
  "free_post_char_cap",
  "gemini_text_model",
  "gemini_tts_model",
  "hard_daily_limit",
  "hot_stories_enabled",
  "max_voice_variants_per_story",
  "minimum_text_length",
  "nsfw_allowed",
  "premium_voice_allowlist",
  "preroll_cooldown_seconds",
  "preroll_daily_cap",
  "preroll_enabled",
  "preroll_frequency",
  "preroll_house_ad_audio_mime_type",
  "preroll_house_ad_audio_url",
  "preroll_house_ad_creative",
  "preroll_house_ad_duration_seconds",
  "preroll_house_ad_id",
  "preroll_house_ad_provider",
  "preroll_timeout_ms",
  "pro_post_char_cap",
  "read_only_mode_enabled",
  "requested_voice_variant_generation_enabled",
  "session_diagnostics_enabled",
  "storage_generation_tier",
  "storage_probe_enabled",
  "storage_probe_timeout_ms",
  "storage_tier_archive_bucket",
  "storage_tier_hot_bucket",
  "storage_tier_warm_bucket",
  "voice_generation_allowed_on_cache_hit",
  "voice_generation_pro_only",
] as const satisfies readonly AppControlConfigKey[];

let configSnapshotCache: CachedConfigSnapshot | null = null;

async function loadConfigSnapshot(serviceClient: SupabaseClient): Promise<ConfigSnapshot> {
  const cached = configSnapshotCache;
  if (cached && cached.expiresAt > Date.now()) {
    return {
      row: cached.row,
      error: cached.error,
    };
  }

  const { data, error } = await serviceClient
    .from(APP_CONTROL_CONFIG_TABLE)
    .select("*")
    .eq("id", APP_CONTROL_CONFIG_ROW_ID)
    .limit(1)
    .maybeSingle<AppControlConfigRow>();

  const nextSnapshot: ConfigSnapshot = {
    row: error || !data ? null : data,
    error: error?.message ?? null,
  };

  configSnapshotCache = {
    expiresAt: Date.now() + CACHE_TTL_MS,
    row: nextSnapshot.row,
    error: nextSnapshot.error,
  };

  return nextSnapshot;
}

export async function readConfigSnapshot(serviceClient: SupabaseClient): Promise<ConfigSnapshot> {
  return loadConfigSnapshot(serviceClient);
}

export async function getConfigValue<TValue>(
  serviceClient: SupabaseClient,
  key: AppControlConfigKey,
  fallback: TValue
): Promise<TValue> {
  const snapshot = await loadConfigSnapshot(serviceClient);
  if (!snapshot.row) {
    return fallback;
  }

  const value = snapshot.row[key];
  return (value ?? fallback) as TValue;
}

export function buildConfigEntries(row: AppControlConfigRow): ConfigEntry[] {
  return APP_CONTROL_CONFIG_KEYS
    .map((key) => {
      const value = row[key];
      return value === undefined ? null : { key, value };
    })
    .filter((entry): entry is ConfigEntry => entry !== null)
    .sort((left, right) => left.key.localeCompare(right.key));
}

export async function saveConfigPatch(
  serviceClient: SupabaseClient,
  changedBy: string,
  patch: AppControlConfigPatch
): Promise<{ version: number; updatedAt: string; error: string | null }> {
  const { data: current } = await serviceClient
    .from(APP_CONTROL_CONFIG_TABLE)
    .select("version")
    .eq("id", APP_CONTROL_CONFIG_ROW_ID)
    .limit(1)
    .maybeSingle<{ version: number }>();

  const version = (current?.version ?? 0) + 1;
  const updatedAt = new Date().toISOString();
  const { error } = await serviceClient.from(APP_CONTROL_CONFIG_TABLE).upsert(
    {
      id: APP_CONTROL_CONFIG_ROW_ID,
      version,
      updated_by: changedBy,
      ...patch,
    },
    {
      onConflict: "id",
    }
  );

  return {
    version,
    updatedAt,
    error: error?.message ?? null,
  };
}

export function clearConfigCache(): void {
  configSnapshotCache = null;
}
