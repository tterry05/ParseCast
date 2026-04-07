import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { clearConfigCache, saveConfigPatch, type AppControlConfigPatch } from "../_shared/config.ts";
import { requireAdminContext } from "../_shared/auth.ts";
import { initSentry, serveWithSentry } from "../_shared/sentry.ts";
import { handleCors, json, problem } from "../_shared/http.ts";

interface SafetyRulesRequest {
  minimumTextLength?: number;
  nsfwAllowed?: boolean;
}

initSentry();

serveWithSentry("admin-safety-rules-update", async (request) => {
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

  const payload = (await request.json()) as SafetyRulesRequest;
  if (
    payload.minimumTextLength !== undefined &&
    (!Number.isInteger(payload.minimumTextLength) || payload.minimumTextLength < 0)
  ) {
    return problem({
      type: "urn:parsecast:problems:config-validation-failed",
      title: "Safety rule validation failed",
      status: 400,
      detail: "minimumTextLength must be a non-negative integer when provided.",
      instance: `urn:parsecast:req:${requestId}`,
    }, request);
  }

  const updates: Array<{ key: string; value: unknown }> = [];
  if (payload.minimumTextLength !== undefined) {
    updates.push({ key: "minimum_text_length", value: payload.minimumTextLength });
  }
  if (typeof payload.nsfwAllowed === "boolean") {
    updates.push({ key: "nsfw_allowed", value: payload.nsfwAllowed });
  }

  if (updates.length === 0) {
    return problem({
      type: "urn:parsecast:problems:config-validation-failed",
      title: "Safety rule validation failed",
      status: 400,
      detail: "At least one safety rule field must be provided.",
      instance: `urn:parsecast:req:${requestId}`,
    }, request);
  }

  const patch: AppControlConfigPatch = {};
  for (const update of updates) {
    if (update.key === "minimum_text_length") {
      patch.minimum_text_length = update.value as number;
      continue;
    }

    if (update.key === "nsfw_allowed") {
      patch.nsfw_allowed = update.value as boolean;
    }
  }
  const saveResult = await saveConfigPatch(context.serviceClient, context.userId, patch);
  if (saveResult.error) {
    return problem({
      type: "urn:parsecast:problems:config-update-failed",
      title: "Safety rules update failed",
      status: 500,
      detail: saveResult.error,
      instance: `urn:parsecast:req:${requestId}`,
    }, request);
  }

  await context.serviceClient.from("admin_audit_log").insert({
    actor_user_id: context.userId,
    action: "admin-safety-rules-update",
    target: "safety-rules",
    details: payload,
  });

  clearConfigCache();

  return json(
    {
      success: true,
      action: "admin-safety-rules-update",
      updatedAt: saveResult.updatedAt,
    },
    200,
    {
      "x-parsecast-request-id": requestId,
    }
  );
});
