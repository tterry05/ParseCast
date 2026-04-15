import type {
  AdminAuditLogsResponse,
  AdminConfigResponse,
  AdminConfigUpdateRequest,
  AdminDashboardAuditLogEntry,
  AdminDashboardLockdownState,
  AdminDashboardRemoteConfigEntry,
  AdminDashboardSnapshotResponse,
  AdminLockdownToggleRequest,
  AdminOperationResponse,
  ApiResult,
  LockdownStatusResponse,
} from "@/src/types";
import { invokeEdgeFunction, mapFunctionError, mapProblem } from "@/src/services/edge-function.service";
import { supabase } from "@/src/services/supabase";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object";
}

function parseFiniteNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }

  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

const ADMIN_CONFIG_ROW_ID = 1;

// Lemonfox narration voices (for reading story text)
const LEMONFOX_NARRATION_VOICES = [
  "Heart",
  "Aoede",
  "Nova",
  "River",
  "Echo",
  "Liam",
  "Adam",
] as const;

// Legacy Gemini TTS voices (deprecated for narration, kept for backward compatibility)
const LEGACY_GEMINI_VOICES = [
  "Puck",
  "Kore",
  "Iapetus",
  "Sulafat",
  "Umbriel",
  "Laomedeia",
  "Leda",
  "Pulcherrima",
  "Zephyr",
] as const;

// All supported narration voice IDs (Lemonfox primary, legacy Gemini for backward compat)
const SUPPORTED_VOICE_IDS = [
  ...LEMONFOX_NARRATION_VOICES,
  ...LEGACY_GEMINI_VOICES,
] as const;
const SUPPORTED_VOICE_ID_BY_LOWER = new Map<string, (typeof SUPPORTED_VOICE_IDS)[number]>(
  SUPPORTED_VOICE_IDS.map((voiceId) => [voiceId.toLowerCase(), voiceId] as const)
);
const CACHE_PRECEDENCE_MODES = [
  "return_cached_any_voice",
  "match_requested_voice",
  "prefer_requested_voice_with_budget_guard",
] as const;
const BANNER_TYPES = ["info", "warning", "error"] as const;

const SUPPORTED_ADMIN_CONFIG_KEYS = [
  "hot_stories_enabled",
  "account_tab_enabled",
  "session_diagnostics_enabled",
  "ads_enabled",
  "hard_daily_limit",
  "cache_precedence_mode",
  "gemini_text_model",
  "gemini_tts_model",
  "podcast_text_model",
  "podcast_tts_model",
  "free_post_char_cap",
  "pro_post_char_cap",
  "default_voice_id", // legacy storage key
  "default_narration_voice_id", // alias for narration terminology; writes to default_voice_id
  "premium_voice_allowlist", // legacy storage key
  "premium_narration_voice_allowlist", // alias for narration terminology; writes to premium_voice_allowlist
  "read_only_mode_enabled",
  "banner_message",
  "banner_type",
  "count_cache_hit_as_usage",
  "admin_rate_limit_exempt",
] as const;
type SupportedAdminConfigKey = (typeof SUPPORTED_ADMIN_CONFIG_KEYS)[number];
const SUPPORTED_ADMIN_CONFIG_KEY_SET = new Set<string>(SUPPORTED_ADMIN_CONFIG_KEYS);

const BOOLEAN_ADMIN_CONFIG_KEYS = new Set<SupportedAdminConfigKey>([
  "hot_stories_enabled",
  "account_tab_enabled",
  "session_diagnostics_enabled",
  "ads_enabled",
  "read_only_mode_enabled",
  "count_cache_hit_as_usage",
  "admin_rate_limit_exempt",
]);
const POSITIVE_INTEGER_ADMIN_CONFIG_KEYS = new Set<SupportedAdminConfigKey>([
  "hard_daily_limit",
  "free_post_char_cap",
  "pro_post_char_cap",
]);
const TEXT_ADMIN_CONFIG_KEYS = new Set<SupportedAdminConfigKey>([
  "gemini_text_model",
  "gemini_tts_model",
  "podcast_text_model",
  "podcast_tts_model",
]);

interface NormalizedAdminConfigUpdateRequest {
  key: SupportedAdminConfigKey;
  value: unknown;
}

function isSupportedAdminConfigKey(key: string): key is SupportedAdminConfigKey {
  return SUPPORTED_ADMIN_CONFIG_KEY_SET.has(key);
}

function normalizeSupportedVoiceId(value: string): (typeof SUPPORTED_VOICE_IDS)[number] | null {
  return SUPPORTED_VOICE_ID_BY_LOWER.get(value.trim().toLowerCase()) ?? null;
}

function normalizeAdminConfigUpdateRequest(request: AdminConfigUpdateRequest): {
  data: NormalizedAdminConfigUpdateRequest | null;
  error: ReturnType<typeof mapProblem> | null;
} {
  const key = request.key?.trim();
  if (!key) {
    return {
      data: null,
      error: mapProblem(
        400,
        "Config validation failed",
        "key is required",
        "urn:parsecast:problems:config-validation-failed"
      ),
    };
  }

  if (!isSupportedAdminConfigKey(key)) {
    return {
      data: null,
      error: mapProblem(
        400,
        "Config validation failed",
        "key is not supported",
        "urn:parsecast:problems:config-validation-failed"
      ),
    };
  }

  const rawValue = request.value;
  if (rawValue === undefined) {
    return {
      data: null,
      error: mapProblem(
        400,
        "Config validation failed",
        "value is required",
        "urn:parsecast:problems:config-validation-failed"
      ),
    };
  }

  if (BOOLEAN_ADMIN_CONFIG_KEYS.has(key)) {
    if (typeof rawValue !== "boolean") {
      return {
        data: null,
        error: mapProblem(
          400,
          "Config validation failed",
          `${key} must be a boolean`,
          "urn:parsecast:problems:config-validation-failed"
        ),
      };
    }

    return { data: { key, value: rawValue }, error: null };
  }

  if (POSITIVE_INTEGER_ADMIN_CONFIG_KEYS.has(key)) {
    const parsedNumber = parseFiniteNumber(rawValue);
    if (
      parsedNumber === null ||
      !Number.isInteger(parsedNumber) ||
      parsedNumber <= 0
    ) {
      return {
        data: null,
        error: mapProblem(
          400,
          "Config validation failed",
          `${key} must be a positive integer`,
          "urn:parsecast:problems:config-validation-failed"
        ),
      };
    }

    return { data: { key, value: parsedNumber }, error: null };
  }

  if (TEXT_ADMIN_CONFIG_KEYS.has(key)) {
    if (typeof rawValue !== "string" || rawValue.trim().length === 0) {
      return {
        data: null,
        error: mapProblem(
          400,
          "Config validation failed",
          `${key} must be a non-empty string`,
          "urn:parsecast:problems:config-validation-failed"
        ),
      };
    }
    const storageKey =
      key === "podcast_text_model"
        ? "gemini_text_model"
        : key === "podcast_tts_model"
          ? "gemini_tts_model"
          : key;
    return { data: { key: storageKey, value: rawValue.trim() }, error: null };
  }

  if (key === "cache_precedence_mode") {
    if (
      typeof rawValue !== "string" ||
      !CACHE_PRECEDENCE_MODES.includes(
        rawValue as (typeof CACHE_PRECEDENCE_MODES)[number]
      )
    ) {
      return {
        data: null,
        error: mapProblem(
          400,
          "Config validation failed",
          "cache_precedence_mode is invalid",
          "urn:parsecast:problems:config-validation-failed"
        ),
      };
    }

    return { data: { key, value: rawValue }, error: null };
  }

  if (key === "default_voice_id" || key === "default_narration_voice_id") {
    if (typeof rawValue !== "string" || rawValue.trim().length === 0) {
      return {
        data: null,
        error: mapProblem(
          400,
          "Config validation failed",
          `${key} must be a non-empty string`,
          "urn:parsecast:problems:config-validation-failed"
        ),
      };
    }

    const normalizedVoiceId = normalizeSupportedVoiceId(rawValue);
    if (!normalizedVoiceId) {
      return {
        data: null,
        error: mapProblem(
          400,
          "Config validation failed",
          `${key} must be one of: ${SUPPORTED_VOICE_IDS.join(", ")}`,
          "urn:parsecast:problems:config-validation-failed"
        ),
      };
    }

    // Keep storage backward-compatible on the legacy config key.
    const storageKey = key === "default_narration_voice_id" ? "default_voice_id" : key;
    return { data: { key: storageKey, value: normalizedVoiceId }, error: null };
  }

  if (key === "premium_voice_allowlist" || key === "premium_narration_voice_allowlist") {
    if (!Array.isArray(rawValue)) {
      return {
        data: null,
        error: mapProblem(
          400,
          "Config validation failed",
          `${key} must be an array of supported voice IDs`,
          "urn:parsecast:problems:config-validation-failed"
        ),
      };
    }

    const normalizedVoiceIds: string[] = [];
    for (const candidate of rawValue) {
      if (typeof candidate !== "string" || candidate.trim().length === 0) {
        return {
          data: null,
          error: mapProblem(
            400,
            "Config validation failed",
            `${key} must be an array of non-empty strings`,
            "urn:parsecast:problems:config-validation-failed"
          ),
        };
      }

      const normalizedVoiceId = normalizeSupportedVoiceId(candidate);
      if (!normalizedVoiceId) {
        return {
          data: null,
          error: mapProblem(
            400,
            "Config validation failed",
            `${key} contains unsupported voice '${candidate.trim()}'`,
            "urn:parsecast:problems:config-validation-failed"
          ),
        };
      }

      normalizedVoiceIds.push(normalizedVoiceId);
    }

    // Keep storage backward-compatible on the legacy config key.
    const storageKey = key === "premium_narration_voice_allowlist" ? "premium_voice_allowlist" : key;
    return { data: { key: storageKey, value: Array.from(new Set(normalizedVoiceIds)) }, error: null };
  }

  if (key === "banner_message") {
    if (rawValue === null) {
      return { data: { key, value: null }, error: null };
    }

    if (typeof rawValue !== "string") {
      return {
        data: null,
        error: mapProblem(
          400,
          "Config validation failed",
          "banner_message must be a string or null",
          "urn:parsecast:problems:config-validation-failed"
        ),
      };
    }

    const trimmed = rawValue.trim();
    return {
      data: {
        key,
        value: trimmed.length === 0 ? null : trimmed,
      },
      error: null,
    };
  }

  if (key === "banner_type") {
    if (rawValue === null) {
      return { data: { key, value: null }, error: null };
    }

    if (
      typeof rawValue !== "string" ||
      !BANNER_TYPES.includes(rawValue as (typeof BANNER_TYPES)[number])
    ) {
      return {
        data: null,
        error: mapProblem(
          400,
          "Config validation failed",
          "banner_type must be one of info, warning, error, or null",
          "urn:parsecast:problems:config-validation-failed"
        ),
      };
    }

    return { data: { key, value: rawValue }, error: null };
  }

  return {
    data: null,
    error: mapProblem(
      400,
      "Config validation failed",
      "key is not supported",
      "urn:parsecast:problems:config-validation-failed"
    ),
  };
}

function parseAdminDashboardRemoteConfigEntry(payload: unknown): AdminDashboardRemoteConfigEntry | null {
  if (!isRecord(payload)) {
    return null;
  }

  const key = payload.key;
  const description = payload.description;
  const isPublic = payload.is_public;
  const version = parseFiniteNumber(payload.version);
  const updatedAt = payload.updated_at;
  const effectiveAt = payload.effective_at;
  const changedBy = payload.changed_by;

  if (
    typeof key !== "string" ||
    (description !== null && typeof description !== "string") ||
    typeof isPublic !== "boolean" ||
    version === null ||
    typeof updatedAt !== "string" ||
    typeof effectiveAt !== "string" ||
    (changedBy !== null && typeof changedBy !== "string")
  ) {
    return null;
  }

  return {
    key,
    value: payload.value,
    description,
    isPublic,
    version,
    updatedAt,
    effectiveAt,
    changedBy,
  };
}

function parseAdminDashboardAuditLogEntry(payload: unknown): AdminDashboardAuditLogEntry | null {
  if (!isRecord(payload)) {
    return null;
  }

  const id = payload.id;
  const actorUserId = payload.actor_user_id;
  const action = payload.action;
  const target = payload.target;
  const createdAt = payload.created_at;

  if (
    typeof id !== "string" ||
    typeof actorUserId !== "string" ||
    typeof action !== "string" ||
    typeof target !== "string" ||
    typeof createdAt !== "string"
  ) {
    return null;
  }

  return {
    id,
    actorUserId,
    action,
    target,
    details: payload.details,
    createdAt,
  };
}

function parseAdminDashboardLockdownState(payload: unknown): AdminDashboardLockdownState | null {
  if (!isRecord(payload)) {
    return null;
  }

  const id = parseFiniteNumber(payload.id);
  const isEnabled = payload.is_enabled;
  const reason = payload.reason;
  const updatedAt = payload.updated_at;
  const updatedBy = payload.updated_by;

  if (
    id === null ||
    typeof isEnabled !== "boolean" ||
    (reason !== null && typeof reason !== "string") ||
    typeof updatedAt !== "string" ||
    (updatedBy !== null && typeof updatedBy !== "string")
  ) {
    return null;
  }

  return {
    id,
    isEnabled,
    reason,
    updatedAt,
    updatedBy,
  };
}

function parseAdminDashboardSnapshot(payload: unknown): AdminDashboardSnapshotResponse | null {
  if (!isRecord(payload)) {
    return null;
  }

  const fetchedAt = payload.fetchedAt;
  if (typeof fetchedAt !== "string") {
    return null;
  }

  const remoteConfigPayload = payload.remoteConfig;
  if (!Array.isArray(remoteConfigPayload)) {
    return null;
  }
  const remoteConfig: AdminDashboardRemoteConfigEntry[] = [];
  for (const entry of remoteConfigPayload) {
    const parsedEntry = parseAdminDashboardRemoteConfigEntry(entry);
    if (!parsedEntry) {
      return null;
    }
    remoteConfig.push(parsedEntry);
  }

  const auditLogPayload = payload.auditLog;
  if (!Array.isArray(auditLogPayload)) {
    return null;
  }
  const auditLog: AdminDashboardAuditLogEntry[] = [];
  for (const entry of auditLogPayload) {
    const parsedEntry = parseAdminDashboardAuditLogEntry(entry);
    if (!parsedEntry) {
      return null;
    }
    auditLog.push(parsedEntry);
  }

  const lockdownPayload = payload.lockdown;
  if (lockdownPayload === undefined) {
    return null;
  }

  if (lockdownPayload === null) {
    return {
      fetchedAt,
      remoteConfig,
      auditLog,
      lockdown: null,
    };
  }

  const parsedLockdown = parseAdminDashboardLockdownState(lockdownPayload);
  if (!parsedLockdown) {
    return null;
  }

  return {
    fetchedAt,
    remoteConfig,
    auditLog,
    lockdown: parsedLockdown,
  };
}

export interface IAdminService {
  updateAdminConfig(request: AdminConfigUpdateRequest): Promise<ApiResult<AdminOperationResponse>>;
  invokeAdminConfigUpdate(request: AdminConfigUpdateRequest): Promise<ApiResult<AdminOperationResponse>>;
  getAdminConfig(): Promise<ApiResult<AdminConfigResponse>>;
  toggleLockdown(request: AdminLockdownToggleRequest): Promise<ApiResult<AdminOperationResponse>>;
  getLockdownStatus(): Promise<ApiResult<LockdownStatusResponse>>;
  getAdminAuditLogs(): Promise<ApiResult<AdminAuditLogsResponse>>;
  getAdminDashboardSnapshot(): Promise<ApiResult<AdminDashboardSnapshotResponse>>;
}

export class AdminService implements IAdminService {
  async updateAdminConfig(request: AdminConfigUpdateRequest): Promise<ApiResult<AdminOperationResponse>> {
    const normalizedRequest = normalizeAdminConfigUpdateRequest(request);
    if (normalizedRequest.error || !normalizedRequest.data) {
      return {
        data: null,
        error:
          normalizedRequest.error ??
          mapProblem(
            400,
            "Config validation failed",
            "key is not supported",
            "urn:parsecast:problems:config-validation-failed"
          ),
      };
    }
    const normalizedUpdate = normalizedRequest.data;

    const { data: authData, error: authError } = await supabase.auth.getUser();
    const userId = authData.user?.id;
    if (authError || !userId) {
      return {
        data: null,
        error: mapProblem(
          401,
          "Admin auth required",
          authError?.message ?? "No authenticated user is available for admin config update.",
          "urn:parsecast:problems:admin-auth-required"
        ),
      };
    }

    const { data: currentConfig, error: currentConfigError } = await supabase
      .from("app_control_config")
      .select("version")
      .eq("id", ADMIN_CONFIG_ROW_ID)
      .limit(1)
      .maybeSingle<{ version: number }>();

    if (currentConfigError) {
      return {
        data: null,
        error: mapProblem(
          500,
          "Admin config update failed",
          `Could not read current config version: ${currentConfigError.message}`,
          "urn:parsecast:problems:admin-config-update-failed"
        ),
      };
    }

    const nextVersion = (currentConfig?.version ?? 0) + 1;
    const configPatch: Record<string, unknown> = {
      [normalizedUpdate.key]: normalizedUpdate.value,
      version: nextVersion,
      updated_by: userId,
    };

    const { data: updatedConfig, error: updateError } = await supabase
      .from("app_control_config")
      .update(configPatch)
      .eq("id", ADMIN_CONFIG_ROW_ID)
      .select("updated_at")
      .limit(1)
      .maybeSingle<{ updated_at: string }>();

    if (updateError) {
      return {
        data: null,
        error: mapProblem(
          500,
          "Admin config update failed",
          updateError.message,
          "urn:parsecast:problems:admin-config-update-failed"
        ),
      };
    }

    if (!updatedConfig) {
      return {
        data: null,
        error: mapProblem(
          403,
          "Admin config update blocked",
          "RLS denied config update for the current user.",
          "urn:parsecast:problems:admin-config-update-forbidden"
        ),
      };
    }

    const { error: auditError } = await supabase.from("admin_audit_log").insert({
      actor_user_id: userId,
      action: "admin-config-sdk-rls-update",
      target: normalizedUpdate.key,
      details: {
        version: nextVersion,
        source: "sdk-rls",
      },
    });

    if (auditError) {
      return {
        data: null,
        error: mapProblem(
          500,
          "Admin audit log failed",
          auditError.message,
          "urn:parsecast:problems:admin-audit-log-failed"
        ),
      };
    }

    return {
      data: {
        success: true,
        action: "admin-config-sdk-rls-update",
        updatedAt: updatedConfig.updated_at,
      },
      error: null,
    };
  }

  async invokeAdminConfigUpdate(request: AdminConfigUpdateRequest): Promise<ApiResult<AdminOperationResponse>> {
    return this.updateAdminConfig(request);
  }

  async getAdminConfig(): Promise<ApiResult<AdminConfigResponse>> {
    const snapshotResult = await this.getAdminDashboardSnapshot();
    if (snapshotResult.error) {
      return {
        data: null,
        error: snapshotResult.error,
      };
    }

    if (!snapshotResult.data) {
      return {
        data: null,
        error: mapProblem(
          500,
          "Admin config unavailable",
          "The admin dashboard snapshot endpoint returned no data.",
          "urn:parsecast:problems:admin-config-unavailable"
        ),
      };
    }

    return {
      data: {
        fetchedAt: snapshotResult.data.fetchedAt,
        config: snapshotResult.data.remoteConfig,
      },
      error: null,
    };
  }

  async toggleLockdown(request: AdminLockdownToggleRequest): Promise<ApiResult<AdminOperationResponse>> {
    const { data, error } = await invokeEdgeFunction<AdminOperationResponse>("admin-kill-switch-toggle", {
      body: {
        enabled: request.enabled,
        ...(request.reason ? { reason: request.reason } : {}),
      },
    });

    if (error) {
      return {
        data: null,
        error: await mapFunctionError(error),
      };
    }

    if (!data) {
      return {
        data: null,
        error: mapProblem(
          500,
          "Kill switch update unavailable",
          "The kill switch endpoint returned no data.",
          "urn:parsecast:problems:admin-kill-switch-toggle-unavailable"
        ),
      };
    }

    return { data, error: null };
  }

  async getLockdownStatus(): Promise<ApiResult<LockdownStatusResponse>> {
    const { data, error } = await invokeEdgeFunction<LockdownStatusResponse>("lockdown-status");

    if (error) {
      return {
        data: null,
        error: await mapFunctionError(error),
      };
    }

    if (!data) {
      return {
        data: null,
        error: mapProblem(
          500,
          "Lockdown status unavailable",
          "The lockdown status endpoint returned no data.",
          "urn:parsecast:problems:lockdown-status-unavailable"
        ),
      };
    }

    return { data, error: null };
  }

  async getAdminAuditLogs(): Promise<ApiResult<AdminAuditLogsResponse>> {
    const snapshotResult = await this.getAdminDashboardSnapshot();
    if (snapshotResult.error) {
      return {
        data: null,
        error: snapshotResult.error,
      };
    }

    if (!snapshotResult.data) {
      return {
        data: null,
        error: mapProblem(
          500,
          "Admin audit log unavailable",
          "The admin dashboard snapshot endpoint returned no data.",
          "urn:parsecast:problems:admin-audit-log-unavailable"
        ),
      };
    }

    return {
      data: {
        fetchedAt: snapshotResult.data.fetchedAt,
        logs: snapshotResult.data.auditLog,
      },
      error: null,
    };
  }

  async getAdminDashboardSnapshot(): Promise<ApiResult<AdminDashboardSnapshotResponse>> {
    const { data, error } = await invokeEdgeFunction<unknown>("admin-dashboard-snapshot");

    if (error) {
      return {
        data: null,
        error: await mapFunctionError(error),
      };
    }

    if (!data) {
      return {
        data: null,
        error: mapProblem(
          500,
          "Admin dashboard snapshot unavailable",
          "The admin dashboard snapshot endpoint returned no data.",
          "urn:parsecast:problems:admin-dashboard-snapshot-unavailable"
        ),
      };
    }

    const normalized = parseAdminDashboardSnapshot(data);
    if (!normalized) {
      return {
        data: null,
        error: mapProblem(
          500,
          "Admin dashboard snapshot invalid",
          "The admin dashboard snapshot endpoint returned an unexpected payload.",
          "urn:parsecast:problems:admin-dashboard-snapshot-invalid-response"
        ),
      };
    }

    return {
      data: normalized,
      error: null,
    };
  }
}

export const adminService = new AdminService();
