import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { clearConfigCache, saveConfigPatch } from "../_shared/config.ts";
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

  const patch = {
    hard_daily_limit: payload.hardDailyLimit,
    ...(typeof payload.countCacheHitAsUsage === "boolean"
      ? { count_cache_hit_as_usage: payload.countCacheHitAsUsage }
      : {}),
    ...(typeof payload.adminRateLimitExempt === "boolean"
      ? { admin_rate_limit_exempt: payload.adminRateLimitExempt }
      : {}),
  };

  const saveResult = await saveConfigPatch(context.serviceClient, context.userId, patch);
  if (saveResult.error) {
    return problem({
      type: "urn:parsecast:problems:config-update-failed",
      title: "Rate policy update failed",
      status: 500,
      detail: saveResult.error,
      instance: `urn:parsecast:req:${requestId}`,
    }, request);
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
      updatedAt: saveResult.updatedAt,
    },
    200,
    {
      "x-parsecast-request-id": requestId,
    }
  );
});
