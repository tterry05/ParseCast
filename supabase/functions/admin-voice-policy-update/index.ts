import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { clearConfigCache, saveConfigPatch } from "../_shared/config.ts";
import { requireAdminContext } from "../_shared/auth.ts";
import { initSentry, serveWithSentry } from "../_shared/sentry.ts";
import { handleCors, json, problem } from "../_shared/http.ts";

interface VoicePolicyRequest {
  mode: "return_cached_any_voice" | "match_requested_voice" | "prefer_requested_voice_with_budget_guard";
  voiceGenerationAllowedOnCacheHit?: boolean;
  voiceGenerationProOnly?: boolean;
  maxVoiceVariantsPerStory?: number;
  defaultVoiceId?: string;
}

initSentry();

serveWithSentry("admin-voice-policy-update", async (request) => {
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

  const payload = (await request.json()) as VoicePolicyRequest;
  const validModes = [
    "return_cached_any_voice",
    "match_requested_voice",
    "prefer_requested_voice_with_budget_guard",
  ];

  if (!payload?.mode || !validModes.includes(payload.mode)) {
    return problem({
      type: "urn:parsecast:problems:config-validation-failed",
      title: "Voice policy validation failed",
      status: 400,
      detail: "mode is required and must be a supported cache precedence mode.",
      instance: `urn:parsecast:req:${requestId}`,
    }, request);
  }

  if (
    payload.maxVoiceVariantsPerStory !== undefined &&
    (!Number.isInteger(payload.maxVoiceVariantsPerStory) || payload.maxVoiceVariantsPerStory <= 0)
  ) {
    return problem({
      type: "urn:parsecast:problems:config-validation-failed",
      title: "Voice policy validation failed",
      status: 400,
      detail: "maxVoiceVariantsPerStory must be a positive integer when provided.",
      instance: `urn:parsecast:req:${requestId}`,
    }, request);
  }

  const patch = {
    cache_precedence_mode: payload.mode,
    ...(typeof payload.voiceGenerationAllowedOnCacheHit === "boolean"
      ? { voice_generation_allowed_on_cache_hit: payload.voiceGenerationAllowedOnCacheHit }
      : {}),
    ...(typeof payload.voiceGenerationProOnly === "boolean"
      ? { voice_generation_pro_only: payload.voiceGenerationProOnly }
      : {}),
    ...(typeof payload.maxVoiceVariantsPerStory === "number"
      ? { max_voice_variants_per_story: payload.maxVoiceVariantsPerStory }
      : {}),
    ...(typeof payload.defaultVoiceId === "string" && payload.defaultVoiceId.trim().length > 0
      ? { default_voice_id: payload.defaultVoiceId.trim() }
      : {}),
  };

  const saveResult = await saveConfigPatch(context.serviceClient, context.userId, patch);
  if (saveResult.error) {
    return problem({
      type: "urn:parsecast:problems:config-update-failed",
      title: "Voice policy update failed",
      status: 500,
      detail: saveResult.error,
      instance: `urn:parsecast:req:${requestId}`,
    }, request);
  }

  await context.serviceClient.from("admin_audit_log").insert({
    actor_user_id: context.userId,
    action: "admin-voice-policy-update",
    target: "voice-policy",
    details: payload,
  });

  clearConfigCache();

  return json(
    {
      success: true,
      action: "admin-voice-policy-update",
      updatedAt: saveResult.updatedAt,
    },
    200,
    {
      "x-parsecast-request-id": requestId,
    }
  );
});
