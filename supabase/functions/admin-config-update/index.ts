import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import {
  clearConfigCache,
  saveConfigPatch,
  type AppControlConfigPatch,
  type BannerType,
  type CachePrecedenceMode,
} from "../_shared/config.ts";
import { requireAdminContext } from "../_shared/auth.ts";
import { initSentry, serveWithSentry } from "../_shared/sentry.ts";
import { handleCors, json, problem } from "../_shared/http.ts";
import { ALLOWED_GEMINI_TEXT_MODELS, ALLOWED_GEMINI_TTS_MODELS } from "../_shared/gemini-models.ts";

interface ConfigUpdateRequest {
  key: string;
  value: unknown;
}

const CACHE_PRECEDENCE_MODES = [
  "return_cached_any_voice",
  "match_requested_voice",
  "prefer_requested_voice_with_budget_guard",
] as const;
const BANNER_TYPES = ["info", "warning", "error"] as const;
const SUPPORTED_VOICE_IDS = ["Puck", "Kore", "Iapetus", "Sulafat", "Umbriel", "Laomedeia", "Leda", "Pulcherrima", "Zephyr"] as const;
const VOICE_ID_BY_LOWER = new Map<string, (typeof SUPPORTED_VOICE_IDS)[number]>(
  SUPPORTED_VOICE_IDS.map((voiceId) => [voiceId.toLowerCase(), voiceId] as const)
);

function normalizeSupportedVoiceId(value: string): (typeof SUPPORTED_VOICE_IDS)[number] | null {
  return VOICE_ID_BY_LOWER.get(value.trim().toLowerCase()) ?? null;
}

type ConfigUpdateKey =
  | "hot_stories_enabled"
  | "account_tab_enabled"
  | "session_diagnostics_enabled"
  | "ads_enabled"
  | "story_intake_search_enabled"
  | "hard_daily_limit"
  | "cache_precedence_mode"
  | "gemini_text_model"
  | "gemini_tts_model"
  | "free_post_char_cap"
  | "pro_post_char_cap"
  | "default_voice_id"
  | "free_voice_allowlist"
  | "pro_voice_allowlist"
  | "premium_voice_allowlist"
  | "read_only_mode_enabled"
  | "emergency_stop_enabled"
  | "emergency_stop_message"
  | "banner_enabled"
  | "banner_message"
  | "banner_type"
  | "banner_starts_at"
  | "banner_expires_at"
  | "banner_duration_seconds"
  | "free_library_max_items"
  | "pro_library_max_items"
  | "count_cache_hit_as_usage"
  | "admin_rate_limit_exempt";

const SUPPORTED_CONFIG_KEYS = new Set<ConfigUpdateKey>([
  "hot_stories_enabled",
  "account_tab_enabled",
  "session_diagnostics_enabled",
  "ads_enabled",
  "story_intake_search_enabled",
  "hard_daily_limit",
  "cache_precedence_mode",
  "gemini_text_model",
  "gemini_tts_model",
  "free_post_char_cap",
  "pro_post_char_cap",
  "default_voice_id",
  "free_voice_allowlist",
  "pro_voice_allowlist",
  "premium_voice_allowlist",
  "read_only_mode_enabled",
  "emergency_stop_enabled",
  "emergency_stop_message",
  "banner_enabled",
  "banner_message",
  "banner_type",
  "banner_starts_at",
  "banner_expires_at",
  "banner_duration_seconds",
  "free_library_max_items",
  "pro_library_max_items",
  "count_cache_hit_as_usage",
  "admin_rate_limit_exempt",
]);

function isSupportedConfigKey(key: string): key is ConfigUpdateKey {
  return SUPPORTED_CONFIG_KEYS.has(key as ConfigUpdateKey);
}

function parsePositiveInteger(value: unknown, field: string): number | string {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    return `${field} must be a positive integer`;
  }
  return parsed;
}

function parseBoolean(value: unknown, field: string): boolean | string {
  if (typeof value !== "boolean") {
    return `${field} must be a boolean`;
  }
  return value;
}

function parseVoiceAllowlist(value: unknown, field: string): string[] | string {
  if (!Array.isArray(value)) {
    return `${field} must be an array of supported voice IDs`;
  }

  const normalized: string[] = [];
  for (const candidate of value) {
    if (typeof candidate !== "string" || candidate.trim().length === 0) {
      return `${field} must be an array of non-empty strings`;
    }
    const normalizedVoiceId = normalizeSupportedVoiceId(candidate);
    if (!normalizedVoiceId) {
      const voiceId = candidate.trim();
      return `${field} contains unsupported voice '${voiceId}'`;
    }
    normalized.push(normalizedVoiceId);
  }

  return Array.from(new Set(normalized));
}

function parseNullableString(value: unknown, field: string): { value: string | null; error: string | null } {
  if (value === null) {
    return { value: null, error: null };
  }
  if (typeof value !== "string") {
    return { value: null, error: `${field} must be a string or null` };
  }
  const trimmed = value.trim();
  return { value: trimmed.length === 0 ? null : trimmed, error: null };
}

function parseNullableTimestamp(value: unknown, field: string): { value: string | null; error: string | null } {
  if (value === null) {
    return { value: null, error: null };
  }
  if (typeof value !== "string") {
    return { value: null, error: `${field} must be an ISO timestamp string or null` };
  }

  const parsedMs = Date.parse(value);
  if (!Number.isFinite(parsedMs)) {
    return { value: null, error: `${field} must be an ISO timestamp string or null` };
  }
  return { value: new Date(parsedMs).toISOString(), error: null };
}

function parseNullableBannerType(value: unknown): {
  value: BannerType | null;
  error: string | null;
} {
  if (value === null) {
    return { value: null, error: null };
  }
  if (typeof value !== "string") {
    return { value: null, error: "banner_type must be one of info, warning, error, or null" };
  }
  if (!BANNER_TYPES.includes(value as (typeof BANNER_TYPES)[number])) {
    return { value: null, error: "banner_type must be one of info, warning, error, or null" };
  }
  return { value: value as BannerType, error: null };
}

function buildConfigPatch(payload: ConfigUpdateRequest): {
  key: ConfigUpdateKey | null;
  patch: AppControlConfigPatch | null;
  error: string | null;
} {
  if (!payload.key || payload.key.trim().length === 0) {
    return { key: null, patch: null, error: "key is required" };
  }

  const key = payload.key.trim();
  if (!isSupportedConfigKey(key)) {
    return { key: null, patch: null, error: "key is not supported" };
  }

  if (payload.value === undefined) {
    return { key, patch: null, error: "value is required" };
  }

  switch (key) {
    case "hard_daily_limit": {
      const value = parsePositiveInteger(payload.value, key);
      if (typeof value === "string") {
        return { key, patch: null, error: value };
      }
      return { key, patch: { hard_daily_limit: value }, error: null };
    }
    case "cache_precedence_mode": {
      if (typeof payload.value !== "string" || !CACHE_PRECEDENCE_MODES.includes(payload.value as (typeof CACHE_PRECEDENCE_MODES)[number])) {
        return { key, patch: null, error: "cache_precedence_mode is invalid" };
      }
      return {
        key,
        patch: { cache_precedence_mode: payload.value as CachePrecedenceMode },
        error: null,
      };
    }
    case "gemini_text_model": {
      if (typeof payload.value !== "string" || !ALLOWED_GEMINI_TEXT_MODELS.has(payload.value)) {
        return { key, patch: null, error: "gemini_text_model is invalid" };
      }
      return { key, patch: { gemini_text_model: payload.value }, error: null };
    }
    case "gemini_tts_model": {
      if (typeof payload.value !== "string" || !ALLOWED_GEMINI_TTS_MODELS.has(payload.value)) {
        return { key, patch: null, error: "gemini_tts_model is invalid" };
      }
      return { key, patch: { gemini_tts_model: payload.value }, error: null };
    }
    case "free_post_char_cap":
    case "pro_post_char_cap":
    case "free_library_max_items": {
      const value = parsePositiveInteger(payload.value, key);
      if (typeof value === "string") {
        return { key, patch: null, error: value };
      }
      return { key, patch: { [key]: value } as AppControlConfigPatch, error: null };
    }
    case "pro_library_max_items": {
      const value = Number(payload.value);
      if (!Number.isInteger(value) || value < -1 || value === 0) {
        return { key, patch: null, error: "pro_library_max_items must be -1 or a positive integer" };
      }
      return { key, patch: { pro_library_max_items: value }, error: null };
    }
    case "default_voice_id": {
      if (typeof payload.value !== "string" || payload.value.trim().length === 0) {
        return { key, patch: null, error: "default_voice_id must be a non-empty string" };
      }
      const voiceId = normalizeSupportedVoiceId(payload.value);
      if (!voiceId) {
        return { key, patch: null, error: `default_voice_id must be one of: ${SUPPORTED_VOICE_IDS.join(", ")}` };
      }
      return { key, patch: { default_voice_id: voiceId }, error: null };
    }
    case "free_voice_allowlist":
    case "pro_voice_allowlist":
    case "premium_voice_allowlist": {
      const value = parseVoiceAllowlist(payload.value, key);
      if (typeof value === "string") {
        return { key, patch: null, error: value };
      }

      if (key === "free_voice_allowlist") {
        return { key, patch: { free_voice_allowlist: value }, error: null };
      }

      return {
        key,
        patch: {
          pro_voice_allowlist: value,
          premium_voice_allowlist: value,
        },
        error: null,
      };
    }
    case "read_only_mode_enabled":
    case "hot_stories_enabled":
    case "account_tab_enabled":
    case "session_diagnostics_enabled":
    case "ads_enabled":
    case "emergency_stop_enabled":
    case "banner_enabled":
    case "count_cache_hit_as_usage":
    case "admin_rate_limit_exempt": {
      const value = parseBoolean(payload.value, key);
      if (typeof value === "string") {
        return { key, patch: null, error: value };
      }
      return { key, patch: { [key]: value } as AppControlConfigPatch, error: null };
    }
    case "story_intake_search_enabled": {
      const value = parseBoolean(payload.value, key);
      if (typeof value === "string") {
        return { key, patch: null, error: value };
      }

      // Compatibility no-op: this key was retired, but older admin clients still submit it in app-control saves.
      return { key, patch: {}, error: null };
    }
    case "emergency_stop_message":
    case "banner_message": {
      const parsed = parseNullableString(payload.value, key);
      if (parsed.error) {
        return { key, patch: null, error: parsed.error };
      }
      return { key, patch: { [key]: parsed.value } as AppControlConfigPatch, error: null };
    }
    case "banner_type": {
      const parsed = parseNullableBannerType(payload.value);
      if (parsed.error) {
        return { key, patch: null, error: parsed.error };
      }
      return { key, patch: { banner_type: parsed.value }, error: null };
    }
    case "banner_starts_at":
    case "banner_expires_at": {
      const parsed = parseNullableTimestamp(payload.value, key);
      if (parsed.error) {
        return { key, patch: null, error: parsed.error };
      }
      return { key, patch: { [key]: parsed.value } as AppControlConfigPatch, error: null };
    }
    case "banner_duration_seconds": {
      if (payload.value === null) {
        return { key, patch: { banner_duration_seconds: null }, error: null };
      }
      const value = parsePositiveInteger(payload.value, key);
      if (typeof value === "string") {
        return { key, patch: null, error: value };
      }
      return { key, patch: { banner_duration_seconds: value }, error: null };
    }
    default:
      return { key: null, patch: null, error: "key is not supported" };
  }
}

initSentry();

serveWithSentry("admin-config-update", async (request) => {
  const corsResponse = handleCors(request);
  if (corsResponse) {
    return corsResponse;
  }

  const requestId = crypto.randomUUID();
  if (request.method !== "POST") {
    return problem({
      type: "urn:parsecast:problems:method-not-allowed",
      title: "Method Not Allowed",
      status: 405,
      detail: "Use POST for this endpoint.",
      instance: `urn:parsecast:req:${requestId}`,
    }, request);
  }

  const context = await requireAdminContext(request, requestId);
  if (context instanceof Response) {
    return context;
  }

  const payload = (await request.json()) as ConfigUpdateRequest;
  const { key, patch, error: validationError } = buildConfigPatch(payload);
  if (validationError || !key || !patch) {
    return problem({
      type: "urn:parsecast:problems:config-validation-failed",
      title: "Config validation failed",
      status: 400,
      detail: validationError ?? "key is not supported",
      instance: `urn:parsecast:req:${requestId}`,
    }, request);
  }

  const saveResult = await saveConfigPatch(context.serviceClient, context.userId, patch);
  if (saveResult.error) {
    return problem({
      type: "urn:parsecast:problems:config-update-failed",
      title: "Config update failed",
      status: 500,
      detail: saveResult.error,
      instance: `urn:parsecast:req:${requestId}`,
    }, request);
  }

  await context.serviceClient.from("admin_audit_log").insert({
    actor_user_id: context.userId,
    action: "admin-config-update",
    target: key,
    details: {
      version: saveResult.version,
    },
  });

  clearConfigCache();

  return json(
    {
      success: true,
      action: "admin-config-update",
      updatedAt: saveResult.updatedAt,
    },
    200,
    {
      "x-parsecast-request-id": requestId,
    }
  );
});
