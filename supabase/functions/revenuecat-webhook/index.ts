import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

import { readSupabaseEnv } from "../_shared/auth.ts";
import { handleCors, json, problem } from "../_shared/http.ts";
import { createRequestLogger, elapsedMs, sanitizeHeaders } from "../_shared/log.ts";
import { initSentry, serveWithSentry } from "../_shared/sentry.ts";

type RevenueCatEventType =
  | "INITIAL_PURCHASE"
  | "RENEWAL"
  | "CANCELLATION"
  | "EXPIRATION"
  | "NON_RENEWING_PURCHASE";

interface RevenueCatWebhookPayload {
  api_version?: string;
  event?: unknown;
}

interface RevenueCatEventPayload {
  id: string;
  type: string;
  app_user_id: string | null;
  product_id: string | null;
  expiration_at_ms: number | null;
  event_timestamp_ms: number | null;
  period_type: string | null;
  is_trial: boolean | null;
}

interface UserQuotaBalanceRow {
  user_id: string;
  credit_balance: number;
}

interface UserQuotaSubscriptionRow {
  user_id: string;
  subscription_credits: number;
  trial_generations_remaining: number;
  pro_generations_used: number;
}

interface ProfileExistsRow {
  id: string;
}

interface UserQuotaExistsRow {
  user_id: string;
}

interface IdempotencyMarkerRow {
  key: string;
}

const FUNCTION_NAME = "revenuecat-webhook";
const MAX_CREDIT_INCREMENT_RETRIES = 6;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CREDIT_PACK_UNITS: Record<string, number> = {
  postcast_credits_5: 5,
  "postcast.credits.5": 5,
  postcast_credits_10: 10,
  "postcast.credits.10": 10,
};
const PRO_GENERATIONS_CAP = 75;
const SUBSCRIPTION_CREDIT_ALLOTMENTS: Record<string, number> = {
  postcast_premium_monthly_25: PRO_GENERATIONS_CAP,
  "postcast.premium.monthly.25": PRO_GENERATIONS_CAP,
  postcast_premium_monthly_100: PRO_GENERATIONS_CAP,
  "postcast.premium.monthly.100": PRO_GENERATIONS_CAP,
  postcast_premium_launch: PRO_GENERATIONS_CAP,
  postcast_premium_monthly: PRO_GENERATIONS_CAP,
};
const PRO_TRIAL_GENERATION_CAP = 50;

function readOptionalString(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseEventType(rawType: unknown): RevenueCatEventType | null {
  if (
    rawType === "INITIAL_PURCHASE" ||
    rawType === "RENEWAL" ||
    rawType === "CANCELLATION" ||
    rawType === "EXPIRATION" ||
    rawType === "NON_RENEWING_PURCHASE"
  ) {
    return rawType;
  }

  return null;
}

function normalizeRevenueCatEvent(raw: unknown): RevenueCatEventPayload | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }

  const candidate = raw as Record<string, unknown>;
  const id = readOptionalString(candidate.id);
  const appUserId = readOptionalString(candidate.app_user_id);
  const productId = readOptionalString(candidate.product_id);
  const type = readOptionalString(candidate.type);
  const expirationAtMs = typeof candidate.expiration_at_ms === "number" ? candidate.expiration_at_ms : null;
  const eventTimestampMs = typeof candidate.event_timestamp_ms === "number" ? candidate.event_timestamp_ms : null;
  const periodType = readOptionalString(candidate.period_type ?? candidate.periodType);
  const isTrial =
    typeof candidate.is_trial === "boolean"
      ? candidate.is_trial
      : typeof candidate.isTrial === "boolean"
        ? candidate.isTrial
        : null;

  if (!id || !type) {
    return null;
  }

  return {
    id,
    type,
    app_user_id: appUserId,
    product_id: productId,
    expiration_at_ms: expirationAtMs,
    event_timestamp_ms: eventTimestampMs,
    period_type: periodType,
    is_trial: isTrial,
  };
}

function isTrialEvent(payload: RevenueCatEventPayload): boolean {
  if (payload.is_trial === true) {
    return true;
  }
  const periodType = payload.period_type?.toLowerCase();
  return periodType === "trial";
}

function resolveCreditIncrement(productIdRaw: string | null): number {
  if (!productIdRaw) {
    return 0;
  }

  return CREDIT_PACK_UNITS[productIdRaw] ?? 0;
}

function resolveSubscriptionCredits(productIdRaw: string | null): number {
  if (!productIdRaw) {
    return 0;
  }

  const direct = SUBSCRIPTION_CREDIT_ALLOTMENTS[productIdRaw];
  if (typeof direct === "number") {
    return direct;
  }

  const normalized = productIdRaw.trim().toLowerCase();
  if (
    normalized.includes("100") ||
    normalized.includes("75") ||
    normalized.includes("25") ||
    normalized.includes("monthly") ||
    normalized.includes("launch") ||
    normalized.includes("annual") ||
    normalized.includes("yearly") ||
    normalized.includes("plus") ||
    normalized.includes("basic") ||
    normalized.includes("premium") ||
    normalized.includes("pro")
  ) {
    return PRO_GENERATIONS_CAP;
  }

  return 0;
}

function toIsoFromEpochMs(value: number | null): string | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return null;
  }

  try {
    return new Date(value).toISOString();
  } catch {
    return null;
  }
}

function isFutureIsoTimestamp(value: string | null): boolean {
  if (!value) {
    return false;
  }

  const parsed = Date.parse(value);
  return Number.isFinite(parsed) && parsed > Date.now();
}

function signatureMatches(headerValue: string, expectedValue: string): boolean {
  const left = new TextEncoder().encode(headerValue.trim());
  const right = new TextEncoder().encode(expectedValue.trim());

  if (left.length !== right.length) {
    return false;
  }

  let diff = 0;
  for (let index = 0; index < left.length; index += 1) {
    diff |= left[index] ^ right[index];
  }

  return diff === 0;
}

function resolveUserIdFromEvent(eventPayload: RevenueCatEventPayload): string | null {
  if (eventPayload.app_user_id && UUID_PATTERN.test(eventPayload.app_user_id)) {
    return eventPayload.app_user_id;
  }

  return null;
}

async function createIdempotencyMarker(params: {
  serviceClient: SupabaseClient;
  eventId: string;
  eventType: RevenueCatEventType;
  appUserId: string;
  requestId: string;
}): Promise<{ shouldProcess: boolean; duplicate: boolean; error: string | null }> {
  const markerId = `revenuecat-webhook:${params.eventId}`;
  const nowIso = new Date().toISOString();

  const { data, error } = await params.serviceClient
    .from("edge_idempotency_markers")
    .upsert(
      {
        key: markerId,
        value: {
          eventId: params.eventId,
          eventType: params.eventType,
          appUserId: params.appUserId,
          requestId: params.requestId,
          processedAt: nowIso,
        },
      },
      {
        onConflict: "key",
        ignoreDuplicates: true,
      }
    )
    .select("key")
    .maybeSingle<IdempotencyMarkerRow>();

  if (error) {
    return {
      shouldProcess: false,
      duplicate: false,
      error: error.message,
    };
  }

  if (data) {
    return {
      shouldProcess: true,
      duplicate: false,
      error: null,
    };
  }

  return {
    shouldProcess: false,
    duplicate: true,
    error: null,
  };
}

async function deleteIdempotencyMarker(params: {
  serviceClient: SupabaseClient;
  eventId: string;
}): Promise<string | null> {
  const markerId = `revenuecat-webhook:${params.eventId}`;
  const { error } = await params.serviceClient
    .from("edge_idempotency_markers")
    .delete()
    .eq("key", markerId);
  return error?.message ?? null;
}

async function applyCreditIncrement(params: {
  serviceClient: SupabaseClient;
  appUserId: string;
  incrementBy: number;
}): Promise<string | null> {
  for (let attempt = 0; attempt < MAX_CREDIT_INCREMENT_RETRIES; attempt += 1) {
    const { data: quota, error: quotaError } = await params.serviceClient
      .from("user_quotas")
      .select("user_id, credit_balance")
      .eq("user_id", params.appUserId)
      .limit(1)
      .maybeSingle<UserQuotaBalanceRow>();

    if (quotaError || !quota) {
      return quotaError?.message ?? "Could not load user quota for credit increment.";
    }

    const { data: updatedQuota, error: updateError } = await params.serviceClient
      .from("user_quotas")
      .update({
        credit_balance: quota.credit_balance + params.incrementBy,
      })
      .eq("user_id", params.appUserId)
      .eq("credit_balance", quota.credit_balance)
      .select("user_id")
      .limit(1)
      .maybeSingle<UserQuotaExistsRow>();

    if (updateError) {
      return updateError.message;
    }

    if (updatedQuota) {
      return null;
    }
  }

  return "Could not apply credit increment due to concurrent updates.";
}

async function setSubscriptionCredits(params: {
  serviceClient: SupabaseClient;
  appUserId: string;
  subscriptionCredits: number | null;
  trialGenerationsRemaining?: number | null;
  proGenerationsUsed?: number | null;
  isPremium: boolean;
  premiumExpiresAt?: string | null;
}): Promise<string | null> {
  const shouldUpdateSubscriptionCredits = typeof params.subscriptionCredits === "number";
  const shouldUpdateTrialRemaining = typeof params.trialGenerationsRemaining === "number";
  const shouldUpdateProGenerationsUsed = typeof params.proGenerationsUsed === "number";

  if (shouldUpdateSubscriptionCredits || shouldUpdateTrialRemaining || shouldUpdateProGenerationsUsed) {
    const { data: quota, error: quotaError } = await params.serviceClient
      .from("user_quotas")
      .select("user_id, subscription_credits, trial_generations_remaining, pro_generations_used")
      .eq("user_id", params.appUserId)
      .limit(1)
      .maybeSingle<UserQuotaSubscriptionRow>();

    if (quotaError || !quota) {
      return quotaError?.message ?? "Could not load user quota for subscription credit update.";
    }

    const updatePayload: {
      subscription_credits?: number;
      trial_generations_remaining?: number;
      pro_generations_used?: number;
    } = {};
    if (shouldUpdateSubscriptionCredits) {
      updatePayload.subscription_credits = params.subscriptionCredits as number;
    }
    if (shouldUpdateTrialRemaining) {
      updatePayload.trial_generations_remaining = Math.max(params.trialGenerationsRemaining as number, 0);
    }
    if (shouldUpdateProGenerationsUsed) {
      updatePayload.pro_generations_used = Math.max(params.proGenerationsUsed as number, 0);
    }

    let updateQuery = params.serviceClient
      .from("user_quotas")
      .update(updatePayload)
      .eq("user_id", params.appUserId);

    if (shouldUpdateSubscriptionCredits) {
      updateQuery = updateQuery.eq("subscription_credits", quota.subscription_credits);
    }
    if (shouldUpdateTrialRemaining) {
      updateQuery = updateQuery.eq("trial_generations_remaining", quota.trial_generations_remaining);
    }
    if (shouldUpdateProGenerationsUsed) {
      updateQuery = updateQuery.eq("pro_generations_used", quota.pro_generations_used);
    }

    const { data: updatedQuota, error: quotaUpdateError } = await updateQuery
      .select("user_id")
      .limit(1)
      .maybeSingle<UserQuotaExistsRow>();

    if (quotaUpdateError) {
      return quotaUpdateError.message;
    }

    if (!updatedQuota) {
      return "Could not update subscription credits due to concurrent updates.";
    }
  }

  const profileUpdatePayload: {
    is_premium: boolean;
    premium_expires_at?: string | null;
  } = {
    is_premium: params.isPremium,
  };
  if (typeof params.premiumExpiresAt !== "undefined") {
    profileUpdatePayload.premium_expires_at = params.premiumExpiresAt;
  }

  const { error: profileUpdateError } = await params.serviceClient
    .from("profiles")
    .update(profileUpdatePayload)
    .eq("id", params.appUserId);

  if (profileUpdateError) {
    return profileUpdateError.message;
  }

  return null;
}

async function ensureProfileExists(params: {
  serviceClient: SupabaseClient;
  appUserId: string;
}): Promise<string | null> {
  const { data: existingProfile, error: lookupError } = await params.serviceClient
    .from("profiles")
    .select("id")
    .eq("id", params.appUserId)
    .limit(1)
    .maybeSingle<ProfileExistsRow>();

  if (lookupError) {
    return lookupError.message;
  }

  if (existingProfile) {
    return null;
  }

  const { error: insertError } = await params.serviceClient.from("profiles").insert({
    id: params.appUserId,
  });

  if (insertError) {
    return insertError.message;
  }

  return null;
}

async function ensureUserQuotaExists(params: {
  serviceClient: SupabaseClient;
  appUserId: string;
}): Promise<string | null> {
  const { data: existingQuota, error: lookupError } = await params.serviceClient
    .from("user_quotas")
    .select("user_id")
    .eq("user_id", params.appUserId)
    .limit(1)
    .maybeSingle<UserQuotaExistsRow>();

  if (lookupError) {
    return lookupError.message;
  }

  if (existingQuota) {
    return null;
  }

  const { error: insertError } = await params.serviceClient.from("user_quotas").insert({
    user_id: params.appUserId,
  });

  return insertError?.message ?? null;
}

initSentry();

serveWithSentry(FUNCTION_NAME, async (request) => {
  const startedAt = performance.now();
  const requestId = crypto.randomUUID();
  const logger = createRequestLogger(FUNCTION_NAME, requestId);

  const corsResponse = handleCors(request);
  if (corsResponse) {
    return corsResponse;
  }

  if (request.method !== "POST") {
    return problem(
      {
        type: "urn:parsecast:problems:method-not-allowed",
        title: "Method Not Allowed",
        status: 405,
        detail: "Use POST for this endpoint.",
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  const expectedSignature = Deno.env.get("REVENUECAT_WEBHOOK_SECRET")?.trim() ?? "";
  if (expectedSignature.length === 0) {
    return problem(
      {
        type: "urn:parsecast:problems:server-config",
        title: "Missing server configuration",
        status: 500,
        detail: "REVENUECAT_WEBHOOK_SECRET is not configured.",
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  const receivedSignature = request.headers.get("x-revenuecat-signature")?.trim() ?? "";
  if (receivedSignature.length === 0 || !signatureMatches(receivedSignature, expectedSignature)) {
    logger.warn("revenuecat-signature-invalid", {
      hasSignature: receivedSignature.length > 0,
      headers: sanitizeHeaders(request.headers),
    });
    return problem(
      {
        type: "urn:parsecast:problems:unauthorized",
        title: "Unauthorized",
        status: 401,
        detail: "Invalid RevenueCat webhook signature.",
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  let payload: RevenueCatWebhookPayload;
  try {
    payload = (await request.json()) as RevenueCatWebhookPayload;
  } catch {
    return problem(
      {
        type: "urn:parsecast:problems:invalid-request",
        title: "Invalid request",
        status: 400,
        detail: "Request body must be valid JSON.",
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  const eventPayload = normalizeRevenueCatEvent(payload.event);
  if (!eventPayload) {
    return problem(
      {
        type: "urn:parsecast:problems:invalid-request",
        title: "Invalid request",
        status: 400,
        detail: "event payload must include id and type.",
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  const eventType = parseEventType(eventPayload.type);
  if (!eventType) {
    logger.info("revenuecat-webhook-ignored", {
      eventId: eventPayload.id,
      eventType: eventPayload.type,
      reason: "unsupported_event_type",
      durationMs: elapsedMs(startedAt),
    });
    return json(
      {
        accepted: true,
        ignored: true,
        reason: "unsupported_event_type",
        event_id: eventPayload.id,
      },
      200,
      {
        "x-parsecast-request-id": requestId,
      },
      request
    );
  }

  const appUserId = resolveUserIdFromEvent(eventPayload);
  if (!appUserId) {
    logger.info("revenuecat-webhook-ignored", {
      eventId: eventPayload.id,
      eventType,
      reason: "invalid_or_missing_app_user_id",
      durationMs: elapsedMs(startedAt),
    });
    return json(
      {
        accepted: true,
        ignored: true,
        reason: "invalid_or_missing_app_user_id",
        event_id: eventPayload.id,
      },
      200,
      {
        "x-parsecast-request-id": requestId,
      },
      request
    );
  }

  const envResult = readSupabaseEnv(requestId, request);
  if (envResult instanceof Response) {
    return envResult;
  }

  const serviceClient = createClient(envResult.supabaseUrl, envResult.serviceRoleKey);

  const idempotencyResult = await createIdempotencyMarker({
    serviceClient,
    eventId: eventPayload.id,
    eventType,
    appUserId,
    requestId,
  });

  if (idempotencyResult.error) {
    logger.error("revenuecat-idempotency-failed", {
      eventId: eventPayload.id,
      eventType,
      appUserId,
      error: idempotencyResult.error,
    });
    return problem(
      {
        type: "urn:parsecast:problems:webhook-idempotency-failed",
        title: "Webhook idempotency failed",
        status: 500,
        detail: idempotencyResult.error,
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  if (!idempotencyResult.shouldProcess && idempotencyResult.duplicate) {
    logger.info("revenuecat-webhook-duplicate", {
      eventId: eventPayload.id,
      eventType,
      appUserId,
      durationMs: elapsedMs(startedAt),
    });
    return json(
      {
        accepted: true,
        duplicate: true,
        event_id: eventPayload.id,
      },
      200,
      {
        "x-parsecast-request-id": requestId,
      },
      request
    );
  }

  const cleanupIdempotencyMarker = async (reason: string): Promise<void> => {
    const cleanupError = await deleteIdempotencyMarker({
      serviceClient,
      eventId: eventPayload.id,
    });
    if (cleanupError) {
      logger.error("revenuecat-idempotency-cleanup-failed", {
        eventId: eventPayload.id,
        eventType,
        appUserId,
        reason,
        error: cleanupError,
      });
    }
  };

  const profileEnsureError = await ensureProfileExists({
    serviceClient,
    appUserId,
  });
  if (profileEnsureError) {
    await cleanupIdempotencyMarker("profile_ensure_failed");
    logger.error("revenuecat-profile-ensure-failed", {
      eventId: eventPayload.id,
      eventType,
      appUserId,
      error: profileEnsureError,
    });
    return problem(
      {
        type: "urn:parsecast:problems:profile-update-failed",
        title: "Profile update failed",
        status: 500,
        detail: profileEnsureError,
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  const userQuotaEnsureError = await ensureUserQuotaExists({
    serviceClient,
    appUserId,
  });
  if (userQuotaEnsureError) {
    await cleanupIdempotencyMarker("user_quota_ensure_failed");
    logger.error("revenuecat-user-quota-ensure-failed", {
      eventId: eventPayload.id,
      eventType,
      appUserId,
      error: userQuotaEnsureError,
    });
    return problem(
      {
        type: "urn:parsecast:problems:profile-update-failed",
        title: "Profile update failed",
        status: 500,
        detail: userQuotaEnsureError,
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  const premiumExpiresAt = toIsoFromEpochMs(eventPayload.expiration_at_ms);
  const subscriptionCredits = resolveSubscriptionCredits(eventPayload.product_id);
  const isTrialPurchase = isTrialEvent(eventPayload);
  let updateErrorMessage: string | null = null;

  if (eventType === "INITIAL_PURCHASE") {
    updateErrorMessage = await setSubscriptionCredits({
      serviceClient,
      appUserId,
      subscriptionCredits: isTrialPurchase ? 0 : subscriptionCredits > 0 ? subscriptionCredits : null,
      trialGenerationsRemaining: isTrialPurchase ? PRO_TRIAL_GENERATION_CAP : 0,
      proGenerationsUsed: 0,
      isPremium: true,
      premiumExpiresAt: premiumExpiresAt ?? undefined,
    });
  } else if (eventType === "RENEWAL") {
    updateErrorMessage = await setSubscriptionCredits({
      serviceClient,
      appUserId,
      subscriptionCredits: isTrialPurchase ? 0 : subscriptionCredits > 0 ? subscriptionCredits : null,
      trialGenerationsRemaining: isTrialPurchase ? PRO_TRIAL_GENERATION_CAP : 0,
      proGenerationsUsed: 0,
      isPremium: true,
      premiumExpiresAt: premiumExpiresAt ?? undefined,
    });
  } else if (eventType === "CANCELLATION") {
    const keepPremiumActive = premiumExpiresAt ? isFutureIsoTimestamp(premiumExpiresAt) : true;
    updateErrorMessage = await setSubscriptionCredits({
      serviceClient,
      appUserId,
      subscriptionCredits: keepPremiumActive ? null : 0,
      trialGenerationsRemaining: keepPremiumActive ? null : 0,
      isPremium: keepPremiumActive,
      premiumExpiresAt: premiumExpiresAt ?? undefined,
    });
  } else if (eventType === "EXPIRATION") {
    updateErrorMessage = await setSubscriptionCredits({
      serviceClient,
      appUserId,
      subscriptionCredits: 0,
      trialGenerationsRemaining: 0,
      isPremium: false,
      premiumExpiresAt: premiumExpiresAt ?? undefined,
    });
  } else if (eventType === "NON_RENEWING_PURCHASE") {
    const incrementBy = resolveCreditIncrement(eventPayload.product_id);
    if (incrementBy > 0) {
      updateErrorMessage = await applyCreditIncrement({
        serviceClient,
        appUserId,
        incrementBy,
      });
    } else {
      logger.info("revenuecat-non-renewing-unmapped-product", {
        eventId: eventPayload.id,
        appUserId,
        productId: eventPayload.product_id,
      });
    }
  }

  if (updateErrorMessage) {
    await cleanupIdempotencyMarker("profile_update_failed");
    logger.error("revenuecat-profile-update-failed", {
      eventId: eventPayload.id,
      eventType,
      appUserId,
      error: updateErrorMessage,
    });
    return problem(
      {
        type: "urn:parsecast:problems:profile-update-failed",
        title: "Profile update failed",
        status: 500,
        detail: updateErrorMessage,
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  logger.info("revenuecat-webhook-processed", {
    eventId: eventPayload.id,
    eventType,
    appUserId,
    productId: eventPayload.product_id,
    durationMs: elapsedMs(startedAt),
  });

  return json(
    {
      accepted: true,
      duplicate: false,
      event_id: eventPayload.id,
      event_type: eventType,
      app_user_id: appUserId,
    },
    200,
    {
      "x-parsecast-request-id": requestId,
    },
    request
  );
});
