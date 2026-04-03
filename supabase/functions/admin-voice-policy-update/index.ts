import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { clearConfigCache } from "../_shared/config.ts";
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

  const updates: Array<{ key: string; value: unknown }> = [
    { key: "cache_precedence_mode", value: payload.mode },
  ];

  if (typeof payload.voiceGenerationAllowedOnCacheHit === "boolean") {
    updates.push({
      key: "voice_generation_allowed_on_cache_hit",
      value: payload.voiceGenerationAllowedOnCacheHit,
    });
  }
  if (typeof payload.voiceGenerationProOnly === "boolean") {
    updates.push({
      key: "voice_generation_pro_only",
      value: payload.voiceGenerationProOnly,
    });
  }
  if (typeof payload.maxVoiceVariantsPerStory === "number") {
    updates.push({
      key: "max_voice_variants_per_story",
      value: payload.maxVoiceVariantsPerStory,
    });
  }
  if (typeof payload.defaultVoiceId === "string" && payload.defaultVoiceId.trim().length > 0) {
    updates.push({
      key: "default_voice_id",
      value: payload.defaultVoiceId.trim(),
    });
  }

  for (const update of updates) {
    const { data: current } = await context.serviceClient
      .from("remote_config")
      .select("version")
      .eq("key", update.key)
      .limit(1)
      .maybeSingle<{ version: number }>();

    const { error } = await context.serviceClient.from("remote_config").upsert(
      {
        key: update.key,
        value: update.value,
        changed_by: context.userId,
        version: (current?.version ?? 0) + 1,
        effective_at: new Date().toISOString(),
      },
      {
        onConflict: "key",
      }
    );

    if (error) {
      return problem({
        type: "urn:parsecast:problems:config-update-failed",
        title: "Voice policy update failed",
        status: 500,
        detail: error.message,
        instance: `urn:parsecast:req:${requestId}`,
      }, request);
    }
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
      updatedAt: new Date().toISOString(),
    },
    200,
    {
      "x-parsecast-request-id": requestId,
    }
  );
});
