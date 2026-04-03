import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { clearConfigCache } from "../_shared/config.ts";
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
        title: "Safety rules update failed",
        status: 500,
        detail: error.message,
        instance: `urn:parsecast:req:${requestId}`,
      }, request);
    }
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
      updatedAt: new Date().toISOString(),
    },
    200,
    {
      "x-parsecast-request-id": requestId,
    }
  );
});
