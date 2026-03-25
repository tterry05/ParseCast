import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { requireAdminContext } from "../_shared/auth.ts";
import { handleCors, json, problem } from "../_shared/http.ts";

interface FeatureFlagUpdateRequest {
  key: string;
  enabled: boolean;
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

  const context = await requireAdminContext(request, requestId);
  if (context instanceof Response) {
    return context;
  }

  const payload = (await request.json()) as FeatureFlagUpdateRequest;
  if (!payload?.key || payload.key.trim().length === 0 || typeof payload.enabled !== "boolean") {
    return problem({
      type: "https://threadcast.app/problems/config-validation-failed",
      title: "Feature flag validation failed",
      status: 400,
      detail: "key and enabled(boolean) are required.",
      instance: `urn:threadcast:req:${requestId}`,
    });
  }

  const key = payload.key.trim();
  const { error } = await context.serviceClient.from("feature_flags").upsert(
    {
      key,
      enabled: payload.enabled,
      changed_by: context.userId,
    },
    {
      onConflict: "key",
    }
  );

  if (error) {
    return problem({
      type: "https://threadcast.app/problems/config-update-failed",
      title: "Feature flag update failed",
      status: 500,
      detail: error.message,
      instance: `urn:threadcast:req:${requestId}`,
    });
  }

  await context.serviceClient.from("admin_audit_log").insert({
    actor_user_id: context.userId,
    action: "admin-feature-flag-update",
    target: key,
    details: {
      enabled: payload.enabled,
    },
  });

  return json(
    {
      success: true,
      action: "admin-feature-flag-update",
      updatedAt: new Date().toISOString(),
    },
    200,
    {
      "x-threadcast-request-id": requestId,
    }
  );
});
