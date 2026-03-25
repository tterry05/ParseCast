import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { requireOwnerContext } from "../_shared/auth.ts";
import { handleCors, json, problem } from "../_shared/http.ts";

interface KillSwitchRequest {
  enabled: boolean;
  reason?: string;
}

Deno.serve(async (request) => {
  const corsResponse = handleCors(request);
  if (corsResponse) {
    return corsResponse;
  }

  const requestId = crypto.randomUUID();
  if (request.method !== "POST") {
    return problem({
      type: "https://threadcast.app/problems/method-not-allowed",
      title: "Method Not Allowed",
      status: 405,
      detail: "Use POST for this endpoint.",
      instance: `urn:threadcast:req:${requestId}`,
    });
  }

  const context = await requireOwnerContext(request, requestId);
  if (context instanceof Response) {
    return context;
  }

  const payload = (await request.json()) as KillSwitchRequest;
  if (!payload || typeof payload.enabled !== "boolean") {
    return problem({
      type: "https://threadcast.app/problems/config-validation-failed",
      title: "Kill switch validation failed",
      status: 400,
      detail: "enabled(boolean) is required.",
      instance: `urn:threadcast:req:${requestId}`,
    });
  }

  const { error } = await context.serviceClient
    .from("admin_lockdown")
    .upsert(
      {
        id: 1,
        is_enabled: payload.enabled,
        reason: payload.reason ?? null,
        updated_by: context.userId,
      },
      {
        onConflict: "id",
      }
    );

  if (error) {
    return problem({
      type: "https://threadcast.app/problems/config-update-failed",
      title: "Kill switch update failed",
      status: 500,
      detail: error.message,
      instance: `urn:threadcast:req:${requestId}`,
    });
  }

  await context.serviceClient.from("admin_audit_log").insert({
    actor_user_id: context.userId,
    action: "admin-kill-switch-toggle",
    target: "admin_lockdown",
    details: {
      enabled: payload.enabled,
      reason: payload.reason ?? null,
    },
  });

  return json(
    {
      success: true,
      action: "admin-kill-switch-toggle",
      updatedAt: new Date().toISOString(),
    },
    200,
    {
      "x-threadcast-request-id": requestId,
    }
  );
});
