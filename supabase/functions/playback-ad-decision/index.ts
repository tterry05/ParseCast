import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { getConfigValue } from "../_shared/config.ts";
import { requireAnonymousDeviceId, requireAuthContext, type AuthContext } from "../_shared/auth.ts";
import { initSentry, serveWithSentry } from "../_shared/sentry.ts";
import { handleCors, json, problem } from "../_shared/http.ts";

type PrerollDecisionReason =
  | "eligible"
  | "feature_disabled"
  | "pro_entitlement"
  | "initial_grace_period"
  | "signup_grace_period"
  | "frequency_capped"
  | "cooldown_active"
  | "daily_cap_reached"
  | "ad_system_unavailable";

interface PrerollDecisionRequest {
  requestId?: string;
  episodeId: string;
  sessionPrerollCount?: number;
  dailyPrerollCount?: number;
  lastPrerollServedAt?: string | null;
  dayKey?: string;
}

interface PrerollAdCreative {
  adId: string;
  audioUrl: string;
  audioMimeType: string;
  durationSeconds: number;
  provider: "admob_test" | "house";
}

interface PlaybackAdDecisionResponse {
  requestId: string;
  shouldPlayPreroll: boolean;
  reason: PrerollDecisionReason;
  ad: PrerollAdCreative | null;
  policy: {
    cooldownSeconds: number;
    frequencyCap: number;
    dailyCap: number;
    timeoutMs: number;
  };
}

interface PlaybackAdEventRow {
  event_name: "preroll_played";
  created_at: string;
}

interface AnonymousUsageCounterRow {
  created_at: string;
}

interface ActorIdentity {
  actorType: "user" | "anonymous";
  actorKey: string;
  anonymousDeviceId: string | null;
}

interface ProfileMonetizationState {
  hasPremiumEntitlement: boolean;
  profileCreatedAt: string | null;
}

const DEFAULT_COOLDOWN_SECONDS = 120;
const DEFAULT_FREQUENCY_CAP = 1;
const DEFAULT_DAILY_CAP = 8;
const DEFAULT_TIMEOUT_MS = 2500;
const INITIAL_GRACE_PERIOD_MS = 24 * 60 * 60 * 1000;
const SIGNUP_GRACE_PERIOD_MS = 24 * 60 * 60 * 1000;
const ANONYMOUS_DEVICE_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function parseOptionalString(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function toRequestId(input: unknown): string {
  return parseOptionalString(input) ?? crypto.randomUUID();
}

function parsePositiveInt(value: unknown, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }

  const rounded = Math.round(value);
  if (rounded <= 0) {
    return fallback;
  }

  return rounded;
}

function parseBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function parseAdProvider(value: unknown): "admob_test" | "house" {
  return value === "admob_test" ? "admob_test" : "house";
}

function parseAdCreative(value: unknown): PrerollAdCreative | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const candidate = value as Record<string, unknown>;
  const adId = parseOptionalString(candidate.adId);
  const audioUrl = parseOptionalString(candidate.audioUrl);
  const audioMimeType = parseOptionalString(candidate.audioMimeType);
  const durationSeconds = typeof candidate.durationSeconds === "number" ? candidate.durationSeconds : null;
  const provider = parseAdProvider(candidate.provider);

  if (!adId || !audioUrl || !audioMimeType || !durationSeconds || !Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    return null;
  }

  return {
    adId,
    audioUrl,
    audioMimeType,
    durationSeconds,
    provider,
  };
}

async function resolveAdCreative(authContext: AuthContext): Promise<PrerollAdCreative | null> {
  const explicitCreative = await getConfigValue<unknown>(authContext.serviceClient, "preroll_house_ad_creative", null);
  const parsedExplicit = parseAdCreative(explicitCreative);
  if (parsedExplicit) {
    return parsedExplicit;
  }

  const audioUrl = await getConfigValue<unknown>(authContext.serviceClient, "preroll_house_ad_audio_url", null);
  const resolvedAudioUrl = parseOptionalString(audioUrl);
  if (!resolvedAudioUrl) {
    return null;
  }

  const adId = await getConfigValue<unknown>(authContext.serviceClient, "preroll_house_ad_id", "house-default");
  const audioMimeType = await getConfigValue<unknown>(authContext.serviceClient, "preroll_house_ad_audio_mime_type", "audio/mpeg");
  const durationSeconds = await getConfigValue<unknown>(authContext.serviceClient, "preroll_house_ad_duration_seconds", 15);
  const provider = await getConfigValue<unknown>(authContext.serviceClient, "preroll_house_ad_provider", "house");

  return {
    adId: parseOptionalString(adId) ?? "house-default",
    audioUrl: resolvedAudioUrl,
    audioMimeType: parseOptionalString(audioMimeType) ?? "audio/mpeg",
    durationSeconds: parsePositiveInt(durationSeconds, 15),
    provider: parseAdProvider(provider),
  };
}

function getUtcDayStartIso(referenceDate = new Date()): string {
  return new Date(Date.UTC(
    referenceDate.getUTCFullYear(),
    referenceDate.getUTCMonth(),
    referenceDate.getUTCDate(),
    0,
    0,
    0,
    0
  )).toISOString();
}

function parseIsoTimestamp(value: string | null): number | null {
  if (!value) {
    return null;
  }

  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : null;
}

function resolveInitialGraceExpiryMs(deviceFirstSeenAt: string | null): number | null {
  const deviceFirstSeenMs = parseIsoTimestamp(deviceFirstSeenAt);
  if (deviceFirstSeenMs === null) {
    return null;
  }

  return deviceFirstSeenMs + INITIAL_GRACE_PERIOD_MS;
}

function resolveGraceReason(params: {
  nowMs: number;
  deviceFirstSeenAt: string | null;
  profileCreatedAt: string | null;
}): "initial_grace_period" | "signup_grace_period" | null {
  const initialGraceExpiryMs = resolveInitialGraceExpiryMs(params.deviceFirstSeenAt);
  if (initialGraceExpiryMs !== null && params.nowMs < initialGraceExpiryMs) {
    return "initial_grace_period";
  }

  const profileCreatedAtMs = parseIsoTimestamp(params.profileCreatedAt);
  if (profileCreatedAtMs === null) {
    return null;
  }

  const signupGraceStartMs =
    initialGraceExpiryMs !== null
      ? Math.max(profileCreatedAtMs, initialGraceExpiryMs)
      : profileCreatedAtMs;
  const signupGraceExpiryMs = signupGraceStartMs + SIGNUP_GRACE_PERIOD_MS;

  return params.nowMs < signupGraceExpiryMs ? "signup_grace_period" : null;
}

function resolveGraceDeviceId(authContext: AuthContext): string | null {
  const anonymousDeviceId = parseOptionalString(authContext.anonymousDeviceId);
  if (!anonymousDeviceId) {
    return null;
  }

  return ANONYMOUS_DEVICE_ID_PATTERN.test(anonymousDeviceId) ? anonymousDeviceId : null;
}

async function ensureAnonymousDeviceFirstSeenAt(
  authContext: AuthContext,
  anonymousDeviceId: string
): Promise<string | null | Response> {
  const { error: upsertError } = await authContext.serviceClient
    .from("anonymous_usage_counters")
    .upsert(
      {
        device_id: anonymousDeviceId,
        last_reset_at: getUtcDayStartIso(),
      },
      {
        onConflict: "device_id",
        ignoreDuplicates: true,
      }
    );

  if (upsertError) {
    return problem({
      type: "urn:parsecast:problems:anonymous-device-grace-upsert-failed",
      title: "Anonymous device grace registration failed",
      status: 500,
      detail: upsertError.message,
      instance: `urn:parsecast:req:${authContext.requestId}`,
    });
  }

  const { data, error } = await authContext.serviceClient
    .from("anonymous_usage_counters")
    .select("created_at")
    .eq("device_id", anonymousDeviceId)
    .limit(1)
    .maybeSingle<AnonymousUsageCounterRow>();

  if (error) {
    return problem({
      type: "urn:parsecast:problems:anonymous-device-grace-query-failed",
      title: "Anonymous device grace lookup failed",
      status: 500,
      detail: error.message,
      instance: `urn:parsecast:req:${authContext.requestId}`,
    });
  }

  return parseOptionalString(data?.created_at ?? null);
}

async function resolveProfileMonetization(authContext: AuthContext): Promise<ProfileMonetizationState | Response> {
  if (authContext.isAnonymous) {
    return {
      hasPremiumEntitlement: false,
      profileCreatedAt: null,
    };
  }

  const { data, error } = await authContext.serviceClient
    .from("profiles")
    .select("is_premium, premium_expires_at, created_at")
    .eq("id", authContext.userId)
    .limit(1)
    .maybeSingle<{ is_premium: boolean; premium_expires_at: string | null; created_at: string | null }>();

  if (error) {
    return problem({
      type: "urn:parsecast:problems:profile-query",
      title: "Profile query failed",
      status: 500,
      detail: error.message,
      instance: `urn:parsecast:req:${authContext.requestId}`,
    });
  }

  const profileCreatedAt = parseOptionalString(data?.created_at ?? null);
  if (!data?.is_premium || !data.premium_expires_at) {
    return {
      hasPremiumEntitlement: false,
      profileCreatedAt,
    };
  }

  const expiresAtMs = Date.parse(data.premium_expires_at);
  if (!Number.isFinite(expiresAtMs)) {
    return {
      hasPremiumEntitlement: false,
      profileCreatedAt,
    };
  }

  return {
    hasPremiumEntitlement: expiresAtMs > Date.now(),
    profileCreatedAt,
  };
}

function resolveActorIdentity(authContext: AuthContext): ActorIdentity | Response {
  if (!authContext.isAnonymous) {
    return {
      actorType: "user",
      actorKey: authContext.userId,
      anonymousDeviceId: null,
    };
  }

  const anonymousDeviceId = requireAnonymousDeviceId(authContext);
  if (anonymousDeviceId instanceof Response) {
    return anonymousDeviceId;
  }

  return {
    actorType: "anonymous",
    actorKey: anonymousDeviceId,
    anonymousDeviceId,
  };
}

async function getServedMetrics(params: {
  authContext: AuthContext;
  actorType: "user" | "anonymous";
  actorKey: string;
}): Promise<{ servedTodayCount: number; lastServedAt: string | null } | Response> {
  const dayStartIso = getUtcDayStartIso();

  const { data, error } = await params.authContext.serviceClient
    .from("playback_ad_events")
    .select("event_name, created_at")
    .eq("actor_type", params.actorType)
    .eq("actor_key", params.actorKey)
    .eq("event_name", "preroll_played")
    .gte("created_at", dayStartIso)
    .order("created_at", { ascending: false })
    .limit(256);

  if (error) {
    return problem({
      type: "urn:parsecast:problems:playback-ad-query-failed",
      title: "Playback ad telemetry unavailable",
      status: 500,
      detail: error.message,
      instance: `urn:parsecast:req:${params.authContext.requestId}`,
    });
  }

  const rows = (data ?? []) as PlaybackAdEventRow[];
  const lastServedAt = rows[0]?.created_at ?? null;
  return {
    servedTodayCount: rows.length,
    lastServedAt,
  };
}

function readPayload(request: PrerollDecisionRequest, requestId: string): { episodeId: string } | Response {
  const episodeId = parseOptionalString(request.episodeId);
  if (!episodeId) {
    return problem({
      type: "urn:parsecast:problems:invalid-request",
      title: "Invalid request",
      status: 400,
      detail: "episodeId is required.",
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  return {
    episodeId,
  };
}

function buildDecisionResponse(params: {
  requestId: string;
  reason: PrerollDecisionReason;
  shouldPlayPreroll: boolean;
  policy: {
    cooldownSeconds: number;
    frequencyCap: number;
    dailyCap: number;
    timeoutMs: number;
  };
  ad: PrerollAdCreative | null;
}): PlaybackAdDecisionResponse {
  return {
    requestId: params.requestId,
    shouldPlayPreroll: params.shouldPlayPreroll,
    reason: params.reason,
    ad: params.ad,
    policy: params.policy,
  };
}

initSentry();

serveWithSentry("playback-ad-decision", async (request) => {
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

  let payload: PrerollDecisionRequest;
  try {
    payload = (await request.json()) as PrerollDecisionRequest;
  } catch {
    return problem({
      type: "urn:parsecast:problems:invalid-request",
      title: "Invalid request",
      status: 400,
      detail: "Request body must be valid JSON.",
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  const payloadValidation = readPayload(payload, requestId);
  if (payloadValidation instanceof Response) {
    return payloadValidation;
  }

  const canonicalRequestId = toRequestId(payload.requestId);
  const actorIdentity = resolveActorIdentity(authContext);
  if (actorIdentity instanceof Response) {
    return actorIdentity;
  }

  const prerollEnabledRaw = await getConfigValue<unknown>(authContext.serviceClient, "preroll_enabled", true);
  const frequencyCapRaw = await getConfigValue<unknown>(
    authContext.serviceClient,
    "preroll_frequency",
    DEFAULT_FREQUENCY_CAP
  );
  const cooldownSecondsRaw = await getConfigValue<unknown>(
    authContext.serviceClient,
    "preroll_cooldown_seconds",
    DEFAULT_COOLDOWN_SECONDS
  );
  const dailyCapRaw = await getConfigValue<unknown>(authContext.serviceClient, "preroll_daily_cap", DEFAULT_DAILY_CAP);
  const timeoutMsRaw = await getConfigValue<unknown>(authContext.serviceClient, "preroll_timeout_ms", DEFAULT_TIMEOUT_MS);

  const policy = {
    cooldownSeconds: parsePositiveInt(cooldownSecondsRaw, DEFAULT_COOLDOWN_SECONDS),
    frequencyCap: parsePositiveInt(frequencyCapRaw, DEFAULT_FREQUENCY_CAP),
    dailyCap: parsePositiveInt(dailyCapRaw, DEFAULT_DAILY_CAP),
    timeoutMs: parsePositiveInt(timeoutMsRaw, DEFAULT_TIMEOUT_MS),
  };

  if (!parseBoolean(prerollEnabledRaw, true)) {
    return json(
      buildDecisionResponse({
        requestId: canonicalRequestId,
        reason: "feature_disabled",
        shouldPlayPreroll: false,
        policy,
        ad: null,
      }),
      200,
      {
        "x-parsecast-request-id": requestId,
      }
    );
  }

  const profileMonetization = await resolveProfileMonetization(authContext);
  if (profileMonetization instanceof Response) {
    return profileMonetization;
  }

  if (profileMonetization.hasPremiumEntitlement) {
    return json(
      buildDecisionResponse({
        requestId: canonicalRequestId,
        reason: "pro_entitlement",
        shouldPlayPreroll: false,
        policy,
        ad: null,
      }),
      200,
      {
        "x-parsecast-request-id": requestId,
      }
    );
  }

  const graceDeviceId = actorIdentity.anonymousDeviceId ?? resolveGraceDeviceId(authContext);
  let deviceFirstSeenAt: string | null = null;
  if (graceDeviceId) {
    const deviceFirstSeenAtResult = await ensureAnonymousDeviceFirstSeenAt(authContext, graceDeviceId);
    if (deviceFirstSeenAtResult instanceof Response) {
      return deviceFirstSeenAtResult;
    }
    deviceFirstSeenAt = deviceFirstSeenAtResult;
  }

  const graceReason = resolveGraceReason({
    nowMs: Date.now(),
    deviceFirstSeenAt,
    profileCreatedAt: profileMonetization.profileCreatedAt,
  });
  if (graceReason) {
    return json(
      buildDecisionResponse({
        requestId: canonicalRequestId,
        reason: graceReason,
        shouldPlayPreroll: false,
        policy,
        ad: null,
      }),
      200,
      {
        "x-parsecast-request-id": requestId,
      }
    );
  }

  const servedMetrics = await getServedMetrics({
    authContext,
    actorType: actorIdentity.actorType,
    actorKey: actorIdentity.actorKey,
  });
  if (servedMetrics instanceof Response) {
    return servedMetrics;
  }

  const clientDailyCount = parsePositiveInt(payload.dailyPrerollCount, 0);
  const dailyCount = Math.max(servedMetrics.servedTodayCount, clientDailyCount);
  if (dailyCount >= policy.dailyCap) {
    return json(
      buildDecisionResponse({
        requestId: canonicalRequestId,
        reason: "daily_cap_reached",
        shouldPlayPreroll: false,
        policy,
        ad: null,
      }),
      200,
      {
        "x-parsecast-request-id": requestId,
      }
    );
  }

  const cooldownReference = servedMetrics.lastServedAt ?? parseOptionalString(payload.lastPrerollServedAt);
  if (cooldownReference) {
    const lastServedEpoch = Date.parse(cooldownReference);
    if (Number.isFinite(lastServedEpoch)) {
      const elapsedSeconds = Math.floor((Date.now() - lastServedEpoch) / 1000);
      if (elapsedSeconds >= 0 && elapsedSeconds < policy.cooldownSeconds) {
        return json(
          buildDecisionResponse({
            requestId: canonicalRequestId,
            reason: "cooldown_active",
            shouldPlayPreroll: false,
            policy,
            ad: null,
          }),
          200,
          {
            "x-parsecast-request-id": requestId,
          }
        );
      }
    }
  }

  const sessionPrerollCount = parsePositiveInt(payload.sessionPrerollCount, 1);
  if (policy.frequencyCap > 1 && sessionPrerollCount % policy.frequencyCap !== 0) {
    return json(
      buildDecisionResponse({
        requestId: canonicalRequestId,
        reason: "frequency_capped",
        shouldPlayPreroll: false,
        policy,
        ad: null,
      }),
      200,
      {
        "x-parsecast-request-id": requestId,
      }
    );
  }

  const adCreative = await resolveAdCreative(authContext);
  if (!adCreative) {
    return json(
      buildDecisionResponse({
        requestId: canonicalRequestId,
        reason: "ad_system_unavailable",
        shouldPlayPreroll: false,
        policy,
        ad: null,
      }),
      200,
      {
        "x-parsecast-request-id": requestId,
      }
    );
  }

  return json(
    buildDecisionResponse({
      requestId: canonicalRequestId,
      reason: "eligible",
      shouldPlayPreroll: true,
      policy,
      ad: adCreative,
    }),
    200,
    {
      "x-parsecast-request-id": requestId,
    }
  );
});
