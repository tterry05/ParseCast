import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { clearConfigCache } from "../_shared/config.ts";
import { requireAdminContext } from "../_shared/auth.ts";
import { initSentry, serveWithSentry } from "../_shared/sentry.ts";
import { handleCors, json, problem } from "../_shared/http.ts";

interface RatePolicyRequest {
  hardDailyLimit: number;
  countCacheHitAsUsage?: boolean;
  adminRateLimitExempt?: boolean;
}

initSentry();

serveWithSentry("admin-rate-policy-update", async (request) => {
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

  const payload = (await request.json()) as RatePolicyRequest;
  if (!payload || !Number.isInteger(payload.hardDailyLimit) || payload.hardDailyLimit <= 0) {
    return problem({
      type: "urn:parsecast:problems:config-validation-failed",
      title: "Rate policy validation failed",
      status: 400,
      detail: "hardDailyLimit must be a positive integer.",
      instance: `urn:parsecast:req:${requestId}`,
    }, request);
  }

  const updates: Array<{ key: string; value: unknown }> = [
    { key: "hard_daily_limit", value: payload.hardDailyLimit },
  ];

  if (typeof payload.countCacheHitAsUsage === "boolean") {
    updates.push({ key: "count_cache_hit_as_usage", value: payload.countCacheHitAsUsage });
  }
  if (typeof payload.adminRateLimitExempt === "boolean") {
    updates.push({ key: "admin_rate_limit_exempt", value: payload.adminRateLimitExempt });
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
        title: "Rate policy update failed",
        status: 500,
        detail: error.message,
        instance: `urn:parsecast:req:${requestId}`,
      }, request);
    }
  }

  await context.serviceClient.from("admin_audit_log").insert({
    actor_user_id: context.userId,
    action: "admin-rate-policy-update",
    target: "rate-policy",
    details: payload,
  });

  clearConfigCache();

  return json(
    {
      success: true,
      action: "admin-rate-policy-update",
      updatedAt: new Date().toISOString(),
    },
    200,
    {
      "x-parsecast-request-id": requestId,
    }
  );
});
