import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { clearConfigCache } from "../_shared/config.ts";
import { requireAdminContext } from "../_shared/auth.ts";
import { initSentry, serveWithSentry } from "../_shared/sentry.ts";
import { handleCors, json, problem } from "../_shared/http.ts";

interface ConfigUpdateRequest {
  key: string;
  value: unknown;
}

const allowedGeminiTextModels = new Set<string>([
  "gemini-3.1-flash-lite",
  "gemini-2.5-flash-lite",
  "gemini-3-flash",
  "gemini-2.5-flash",
]);

const allowedGeminiTtsModels = new Set<string>([
  "gemini-2.5-flash-preview-tts",
  "gemini-2.5-flash-tts",
]);

function validateConfigInput(payload: ConfigUpdateRequest): string | null {
  if (!payload.key || payload.key.trim().length === 0) {
    return "key is required";
  }

  if (payload.value === undefined) {
    return "value is required";
  }

  if (payload.key === "hard_daily_limit") {
    const value = Number(payload.value);
    if (!Number.isInteger(value) || value <= 0) {
      return "hard_daily_limit must be a positive integer";
    }
  }

  if (payload.key === "cache_precedence_mode") {
    const allowed = [
      "return_cached_any_voice",
      "match_requested_voice",
      "prefer_requested_voice_with_budget_guard",
    ];
    if (typeof payload.value !== "string" || !allowed.includes(payload.value)) {
      return "cache_precedence_mode is invalid";
    }
  }

  if (payload.key === "gemini_text_model") {
    if (typeof payload.value !== "string" || !allowedGeminiTextModels.has(payload.value)) {
      return "gemini_text_model is invalid";
    }
  }

  if (payload.key === "gemini_tts_model") {
    if (typeof payload.value !== "string" || !allowedGeminiTtsModels.has(payload.value)) {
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
    });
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
    });
  }

  const key = payload.key.trim();
  const { data: current } = await context.serviceClient
    .from("remote_config")
    .select("version")
    .eq("key", key)
    .limit(1)
    .maybeSingle<{ version: number }>();

  const nextVersion = (current?.version ?? 0) + 1;

  const { error } = await context.serviceClient.from("remote_config").upsert(
    {
      key,
      value: payload.value,
      changed_by: context.userId,
      version: nextVersion,
      effective_at: new Date().toISOString(),
    },
    {
      onConflict: "key",
    }
  );

  if (error) {
    return problem({
      type: "urn:parsecast:problems:config-update-failed",
      title: "Config update failed",
      status: 500,
      detail: error.message,
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  await context.serviceClient.from("admin_audit_log").insert({
    actor_user_id: context.userId,
    action: "admin-config-update",
    target: key,
    details: {
      version: nextVersion,
    },
  });

  clearConfigCache();

  return json(
    {
      success: true,
      action: "admin-config-update",
      updatedAt: new Date().toISOString(),
    },
    200,
    {
      "x-parsecast-request-id": requestId,
    }
  );
});
