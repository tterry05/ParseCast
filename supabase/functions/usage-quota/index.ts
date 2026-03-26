import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { getConfigValue } from "../_shared/config.ts";
import { requireAnonymousDeviceId, requireAuthContext } from "../_shared/auth.ts";
import { handleCors, json, problem } from "../_shared/http.ts";

interface UsageQuotaResponse {
  usedToday: number;
  dailyLimit: number;
  remaining: number;
  resetAt: string;
}

interface AnonymousQuotaRow {
  used_today: number;
  daily_limit: number;
  remaining: number;
  reset_at: string;
}

function utcDayStart(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0));
}

Deno.serve(async (request) => {
  const corsResponse = handleCors(request);
  if (corsResponse) {
    return corsResponse;
  }

  const requestId = crypto.randomUUID();
  if (request.method !== "GET" && request.method !== "POST") {
    return problem({
      type: "https://postcast.app/problems/method-not-allowed",
      title: "Method Not Allowed",
      status: 405,
      detail: "Use GET or POST for this endpoint.",
      instance: `urn:postcast:req:${requestId}`,
    });
  }

  const authContext = await requireAuthContext(request, requestId);
  if (authContext instanceof Response) {
    return authContext;
  }

  if (authContext.isAnonymous) {
    const anonymousDeviceId = requireAnonymousDeviceId(authContext);
    if (anonymousDeviceId instanceof Response) {
      return anonymousDeviceId;
    }

    const { data: anonymousQuotaRows, error: anonymousQuotaError } = await authContext.serviceClient.rpc<AnonymousQuotaRow>(
      "get_anonymous_generation_quota",
      {
        p_device_id: anonymousDeviceId,
      }
    );

    if (anonymousQuotaError || !anonymousQuotaRows) {
      return problem({
        type: "https://postcast.app/problems/anonymous-quota-query",
        title: "Anonymous quota query failed",
        status: 500,
        detail: anonymousQuotaError?.message ?? "Could not load anonymous usage quota.",
        instance: `urn:postcast:req:${requestId}`,
      });
    }

    const anonymousQuota = anonymousQuotaRows[0];
    if (!anonymousQuota) {
      return problem({
        type: "https://postcast.app/problems/anonymous-quota-empty",
        title: "Anonymous quota unavailable",
        status: 500,
        detail: "Anonymous quota function returned no result.",
        instance: `urn:postcast:req:${requestId}`,
      });
    }

    const response: UsageQuotaResponse = {
      usedToday: anonymousQuota.used_today,
      dailyLimit: anonymousQuota.daily_limit,
      remaining: anonymousQuota.remaining,
      resetAt: anonymousQuota.reset_at,
    };

    return json(response, 200, {
      "x-postcast-request-id": requestId,
    });
  }

  const configuredDailyLimit = await getConfigValue<number>(
    authContext.serviceClient,
    "hard_daily_limit",
    50
  );

  const { data: profile, error } = await authContext.serviceClient
    .from("profiles")
    .select("id, daily_count, daily_limit, last_reset_at")
    .eq("id", authContext.userId)
    .limit(1)
    .maybeSingle<{
      id: string;
      daily_count: number;
      daily_limit: number;
      last_reset_at: string;
    }>();

  if (error) {
    return problem({
      type: "https://postcast.app/problems/profile-query",
      title: "Profile query failed",
      status: 500,
      detail: error.message,
      instance: `urn:postcast:req:${requestId}`,
    });
  }

  const now = new Date();
  const dayStart = utcDayStart(now);

  if (!profile) {
    const { data: inserted, error: insertError } = await authContext.serviceClient
      .from("profiles")
      .insert({
        id: authContext.userId,
        daily_count: 0,
        daily_limit: configuredDailyLimit,
        last_reset_at: dayStart.toISOString(),
      })
      .select("daily_count, daily_limit, last_reset_at")
      .single<{
        daily_count: number;
        daily_limit: number;
        last_reset_at: string;
      }>();

    if (insertError || !inserted) {
      return problem({
        type: "https://postcast.app/problems/profile-create",
        title: "Profile create failed",
        status: 500,
        detail: insertError?.message ?? "Unable to create profile row.",
        instance: `urn:postcast:req:${requestId}`,
      });
    }

    const createdResponse: UsageQuotaResponse = {
      usedToday: inserted.daily_count,
      dailyLimit: inserted.daily_limit,
      remaining: Math.max(inserted.daily_limit - inserted.daily_count, 0),
      resetAt: new Date(dayStart.getTime() + 24 * 60 * 60 * 1000).toISOString(),
    };
    return json(createdResponse);
  }

  const profileReset = new Date(profile.last_reset_at);
  const needsReset = Number.isFinite(profileReset.getTime()) && profileReset < dayStart;

  let usedToday = profile.daily_count;
  let dailyLimit = configuredDailyLimit;
  let resetAt = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000).toISOString();

  if (needsReset || profile.daily_limit !== configuredDailyLimit) {
    const { data: updated, error: updateError } = await authContext.serviceClient
      .from("profiles")
      .update({
        daily_count: needsReset ? 0 : profile.daily_count,
        daily_limit: configuredDailyLimit,
        last_reset_at: needsReset ? dayStart.toISOString() : profile.last_reset_at,
      })
      .eq("id", authContext.userId)
      .select("daily_count, daily_limit, last_reset_at")
      .single<{
        daily_count: number;
        daily_limit: number;
        last_reset_at: string;
      }>();

    if (updateError || !updated) {
      return problem({
        type: "https://postcast.app/problems/profile-update",
        title: "Profile update failed",
        status: 500,
        detail: updateError?.message ?? "Unable to refresh daily quota state.",
        instance: `urn:postcast:req:${requestId}`,
      });
    }

    usedToday = updated.daily_count;
    dailyLimit = updated.daily_limit;
    resetAt = new Date(new Date(updated.last_reset_at).getTime() + 24 * 60 * 60 * 1000).toISOString();
  }

  const response: UsageQuotaResponse = {
    usedToday,
    dailyLimit,
    remaining: Math.max(dailyLimit - usedToday, 0),
    resetAt,
  };

  return json(response, 200, {
    "x-postcast-request-id": requestId,
  });
});
