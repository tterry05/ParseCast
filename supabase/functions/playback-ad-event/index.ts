import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { requireAnonymousDeviceId, requireAuthContext } from "../_shared/auth.ts";
import { getConfigValue } from "../_shared/config.ts";
import { initSentry, serveWithSentry } from "../_shared/sentry.ts";
import { handleCors, json, problem } from "../_shared/http.ts";

type PlaybackAdEventName =
  | "preroll_requested"
  | "preroll_played"
  | "preroll_failed"
  | "content_playback_started"
  | "generation_reward_ad_requested"
  | "generation_reward_ad_loaded"
  | "generation_reward_ad_failed"
  | "generation_reward_ad_completed";

interface RewardQuotaRpcRow {
  chars_used_today?: number;
  char_limit?: number;
  ad_reward_chars?: number;
  total_budget?: number;
  remaining?: number;
  reset_at?: string;
  reward_applied?: boolean;
}

interface PlaybackAdEventRequest {
  requestId?: string;
  eventName: PlaybackAdEventName;
  episodeId?: string;
  adId?: string;
  reason?: string;
  elapsedMs?: number;
  rewardRequestId?: string;
  rewardChars?: number;
  adNetwork?: string;
  adUnitId?: string;
  placement?: string;
}

interface UsageQuotaResponse {
  charsUsedToday: number;
  baseCharLimit: number;
  adRewardChars: number;
  totalBudgetChars: number;
  remainingChars: number;
  resetAt: string;
}

interface PlaybackAdEventResponse {
  requestId: string;
  accepted: boolean;
  rewardApplied?: boolean;
  quota?: UsageQuotaResponse;
}

function parseOptionalString(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseEventName(value: unknown): PlaybackAdEventName | null {
  if (
    value === "preroll_requested" ||
    value === "preroll_played" ||
    value === "preroll_failed" ||
    value === "content_playback_started" ||
    value === "generation_reward_ad_requested" ||
    value === "generation_reward_ad_loaded" ||
    value === "generation_reward_ad_failed" ||
    value === "generation_reward_ad_completed"
  ) {
    return value;
  }

  return null;
}

function parseElapsedMs(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return null;
  }

  const rounded = Math.round(value);
  return rounded >= 0 ? rounded : null;
}

function toCanonicalRequestId(value: unknown): string {
  return parseOptionalString(value) ?? crypto.randomUUID();
}

function normalizeRewardQuota(row: RewardQuotaRpcRow | null): { rewardApplied: boolean; quota: UsageQuotaResponse } | null {
  if (!row) {
    return null;
  }

  if (
    typeof row.chars_used_today !== "number" ||
    typeof row.char_limit !== "number" ||
    typeof row.ad_reward_chars !== "number" ||
    typeof row.total_budget !== "number" ||
    typeof row.remaining !== "number" ||
    typeof row.reset_at !== "string" ||
    typeof row.reward_applied !== "boolean"
  ) {
    return null;
  }

  return {
    rewardApplied: row.reward_applied,
    quota: {
      charsUsedToday: row.chars_used_today,
      baseCharLimit: row.char_limit,
      adRewardChars: row.ad_reward_chars,
      totalBudgetChars: row.total_budget,
      remainingChars: row.remaining,
      resetAt: row.reset_at,
    },
  };
}

initSentry();

serveWithSentry("playback-ad-event", async (request) => {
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

  const authContext = await requireAuthContext(request, requestId);
  if (authContext instanceof Response) {
    return authContext;
  }

  let payload: PlaybackAdEventRequest;
  try {
    payload = (await request.json()) as PlaybackAdEventRequest;
  } catch {
    return problem({
      type: "urn:parsecast:problems:invalid-request",
      title: "Invalid request",
      status: 400,
      detail: "Request body must be valid JSON.",
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  const eventName = parseEventName(payload.eventName);
  if (!eventName) {
    return problem({
      type: "urn:parsecast:problems:invalid-request",
      title: "Invalid request",
      status: 400,
      detail: "eventName is required.",
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  const canonicalRequestId = toCanonicalRequestId(payload.requestId);
  const episodeId = parseOptionalString(payload.episodeId);
  const adId = parseOptionalString(payload.adId);
  const reason = parseOptionalString(payload.reason);
  const elapsedMs = parseElapsedMs(payload.elapsedMs);
  const rewardRequestId = parseOptionalString(payload.rewardRequestId);
  const adNetwork = parseOptionalString(payload.adNetwork);
  const adUnitId = parseOptionalString(payload.adUnitId);
  const placement = parseOptionalString(payload.placement);

  let rewardChars: number | null = null;
  if (typeof payload.rewardChars === "number" && Number.isFinite(payload.rewardChars)) {
    const rounded = Math.round(payload.rewardChars);
    if (rounded > 0) {
      rewardChars = rounded;
    }
  }

  const isRewardEvent =
    eventName === "generation_reward_ad_requested" ||
    eventName === "generation_reward_ad_loaded" ||
    eventName === "generation_reward_ad_failed" ||
    eventName === "generation_reward_ad_completed";

  if (!isRewardEvent && !episodeId) {
    return problem({
      type: "urn:parsecast:problems:invalid-request",
      title: "Invalid request",
      status: 400,
      detail: "episodeId is required for playback ad events.",
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  let actorType: "user" | "anonymous" = "user";
  let actorKey = authContext.userId;
  let anonymousDeviceId: string | null = null;

  if (authContext.isAnonymous) {
    const requiredAnonymousDeviceId = requireAnonymousDeviceId(authContext);
    if (requiredAnonymousDeviceId instanceof Response) {
      return requiredAnonymousDeviceId;
    }

    actorType = "anonymous";
    actorKey = requiredAnonymousDeviceId;
    anonymousDeviceId = requiredAnonymousDeviceId;
  }

  let rewardResult: { rewardApplied: boolean; quota: UsageQuotaResponse } | null = null;
  if (eventName === "generation_reward_ad_completed") {
    const canonicalRewardRequestId = rewardRequestId ?? canonicalRequestId;
    const configuredRewardChars = Math.max(
      1,
      Math.round(await getConfigValue<number>(authContext.serviceClient, "ad_reward_char_increment", 5000))
    );
    const resolvedRewardChars = rewardChars ?? configuredRewardChars;

    const { data: rewardRows, error: rewardError } = await authContext.serviceClient.rpc<RewardQuotaRpcRow>(
      "reward_generation_char_quota",
      {
        p_actor_type: actorType,
        p_user_id: authContext.isAnonymous ? null : authContext.userId,
        p_device_id: anonymousDeviceId,
        p_request_id: canonicalRewardRequestId,
        p_reward_chars: resolvedRewardChars,
        p_ad_network: adNetwork,
        p_ad_unit_id: adUnitId,
        p_placement: placement,
      }
    );

    if (rewardError || !rewardRows) {
      return problem({
        type: "urn:parsecast:problems:reward-quota-update-failed",
        title: "Reward could not be applied",
        status: 500,
        detail: rewardError?.message ?? "Reward quota RPC returned no data.",
        instance: `urn:parsecast:req:${requestId}`,
      });
    }

    rewardResult = normalizeRewardQuota(rewardRows[0] ?? null);
    if (!rewardResult) {
      return problem({
        type: "urn:parsecast:problems:reward-quota-update-failed",
        title: "Reward could not be applied",
        status: 500,
        detail: "Reward quota RPC returned an invalid payload.",
        instance: `urn:parsecast:req:${requestId}`,
      });
    }
  }

  const insertPayload: Record<string, unknown> = {
    request_id: canonicalRequestId,
    event_name: eventName,
    episode_id: episodeId ?? rewardRequestId ?? `generation-reward:${canonicalRequestId}`,
    actor_type: actorType,
    actor_key: actorKey,
    user_id: authContext.isAnonymous ? null : authContext.userId,
    anonymous_device_id: anonymousDeviceId,
    ad_id: adId,
    reason,
    elapsed_ms: elapsedMs,
  };

  const { error: insertError } = await authContext.serviceClient.from("playback_ad_events").upsert(insertPayload, {
    onConflict: "actor_type,actor_key,request_id,event_name",
    ignoreDuplicates: true,
  });

  if (insertError) {
    return problem({
      type: "urn:parsecast:problems:playback-ad-event-store-failed",
      title: "Playback ad event could not be recorded",
      status: 500,
      detail: insertError.message,
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  const response: PlaybackAdEventResponse = {
    requestId: canonicalRequestId,
    accepted: true,
    ...(rewardResult
      ? {
          rewardApplied: rewardResult.rewardApplied,
          quota: rewardResult.quota,
        }
      : {}),
  };

  return json(response, 200, {
    "x-parsecast-request-id": requestId,
  });
});
