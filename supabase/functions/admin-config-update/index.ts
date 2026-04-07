import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { clearConfigCache, saveConfigPatch, type AppControlConfigPatch } from "../_shared/config.ts";
import { requireAdminContext } from "../_shared/auth.ts";
import { initSentry, serveWithSentry } from "../_shared/sentry.ts";
import { handleCors, json, problem } from "../_shared/http.ts";
import { ALLOWED_GEMINI_TEXT_MODELS, ALLOWED_GEMINI_TTS_MODELS } from "../_shared/gemini-models.ts";

interface ConfigUpdateRequest {
  key: string;
  value: unknown;
}

type ConfigUpdateKey = "hard_daily_limit" | "cache_precedence_mode" | "gemini_text_model" | "gemini_tts_model";

const SUPPORTED_CONFIG_KEYS = new Set<ConfigUpdateKey>([
  "hard_daily_limit",
  "cache_precedence_mode",
  "gemini_text_model",
  "gemini_tts_model",
]);

function isSupportedConfigKey(key: string): key is ConfigUpdateKey {
  return SUPPORTED_CONFIG_KEYS.has(key as ConfigUpdateKey);
}

function validateConfigInput(payload: ConfigUpdateRequest): string | null {
  if (!payload.key || payload.key.trim().length === 0) {
    return "key is required";
  }

  const key = payload.key.trim();
  if (!isSupportedConfigKey(key)) {
    return "key is not supported";
  }

  if (payload.value === undefined) {
    return "value is required";
  }

  if (key === "hard_daily_limit") {
    const value = Number(payload.value);
    if (!Number.isInteger(value) || value <= 0) {
      return "hard_daily_limit must be a positive integer";
    }
  }

  if (key === "cache_precedence_mode") {
    const allowed = [
      "return_cached_any_voice",
      "match_requested_voice",
      "prefer_requested_voice_with_budget_guard",
    ];
    if (typeof payload.value !== "string" || !allowed.includes(payload.value)) {
      return "cache_precedence_mode is invalid";
    }
  }

  if (key === "gemini_text_model") {
    if (typeof payload.value !== "string" || !ALLOWED_GEMINI_TEXT_MODELS.has(payload.value)) {
      return "gemini_text_model is invalid";
    }
  }

  if (key === "gemini_tts_model") {
    if (typeof payload.value !== "string" || !ALLOWED_GEMINI_TTS_MODELS.has(payload.value)) {
      return "gemini_tts_model is invalid";
    }
  }

  return null;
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
  const validationError = validateConfigInput(payload);
  if (validationError) {
    return problem({
      type: "urn:parsecast:problems:config-validation-failed",
      title: "Config validation failed",
      status: 400,
      detail: validationError,
      instance: `urn:parsecast:req:${requestId}`,
    }, request);
  }

  const key = payload.key.trim() as ConfigUpdateKey;
  const patch: AppControlConfigPatch =
    key === "hard_daily_limit"
      ? { hard_daily_limit: Number(payload.value) }
      : key === "cache_precedence_mode"
        ? { cache_precedence_mode: payload.value as AppControlConfigPatch["cache_precedence_mode"] }
        : key === "gemini_text_model"
          ? { gemini_text_model: payload.value as string }
          : { gemini_tts_model: payload.value as string };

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
