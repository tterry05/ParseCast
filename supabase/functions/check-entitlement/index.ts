import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import type { AuthContext } from "../_shared/auth.ts";
import { requireAuthContext } from "../_shared/auth.ts";
import { handleCors, json, problem } from "../_shared/http.ts";
import { createRequestLogger, elapsedMs } from "../_shared/log.ts";
import { initSentry, serveWithSentry } from "../_shared/sentry.ts";

type EntitlementSource = "subscription_credit" | "trial" | "credit" | "rewarded_ad";
type EntitlementDenyReason = "no_trial" | "no_credits" | "not_premium" | "device_trial_exhausted";

interface CheckEntitlementRequest {
  required_credits?: unknown;
  requiredCredits?: unknown;
  request_id?: unknown;
  requestId?: unknown;
  device_id?: unknown;
  deviceId?: unknown;
}

interface ProfileEntitlementRow {
  id: string;
  subscription_credits: number;
  trial_generations_remaining: number;
  credit_balance: number;
  pro_generations_used: number;
  is_premium: boolean;
  premium_expires_at: string | null;
}

interface UserQuotaEntitlementRow {
  user_id: string;
  subscription_credits: number;
  trial_generations_remaining: number;
  credit_balance: number;
  pro_generations_used: number;
}

interface ProfilePremiumRow {
  id: string;
  is_premium: boolean;
  premium_expires_at: string | null;
}

interface DeviceTrialRow {
  device_id: string;
  user_id: string | null;
  signup_bonus_awarded_user_id: string | null;
}

interface RewardedGrantRow {
  id: string;
}

interface IdempotencyLedgerRow {
  allowed: boolean;
  denial_reason: string | null;
}

interface EntitlementAllowedResponse {
  allowed: true;
  source: EntitlementSource;
  required_credits: 1 | 2;
  subscription_credits: number;
  trial_remaining: number;
  pro_generations_remaining: number;
  pro_generations_used: number;
  pro_generations_cap: number;
  credit_balance: number;
  is_premium: boolean;
  premium_expires_at: string | null;
}

interface EntitlementDeniedResponse {
  allowed: false;
  reason: EntitlementDenyReason;
  required_credits: 1 | 2;
  subscription_credits: number;
  trial_remaining: number;
  pro_generations_remaining: number;
  pro_generations_used: number;
  pro_generations_cap: number;
  credit_balance: number;
  is_premium: boolean;
  premium_expires_at: string | null;
}

type EntitlementResponse = EntitlementAllowedResponse | EntitlementDeniedResponse;

const FUNCTION_NAME = "check-entitlement";
const MAX_CONCURRENCY_RETRIES = 8;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const IDEMPOTENCY_ALLOWED_PREFIX = "allowed:";
const ENTITLEMENT_LEDGER_REDDIT_URL_HASH = "entitlement-check";
const USER_ENTITLEMENT_LEDGER_TABLE = "generation_character_usage_ledger";
const ANONYMOUS_ENTITLEMENT_LEDGER_TABLE = "anonymous_character_usage_ledger";
const PRO_GENERATIONS_CAP = 75;
const INSTALL_BONUS_GENERATIONS = 1;
const SIGNUP_BONUS_GENERATIONS = 2;

function parseRequiredCredits(value: unknown): 1 | 2 | null {
  if (value === 1 || value === 2) {
    return value;
  }

  if (typeof value === "string") {
    const parsed = Number(value);
    if (parsed === 1 || parsed === 2) {
      return parsed as 1 | 2;
    }
  }

  return null;
}

function parseRequestId(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const normalized = value.trim();
  return normalized.length > 0 ? normalized : null;
}

function parseDeviceId(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const normalized = value.trim().toLowerCase();
  if (!UUID_PATTERN.test(normalized)) {
    return null;
  }

  return normalized;
}

function toDenyReasonFromLedger(value: string | null): EntitlementDenyReason | null {
  if (value === "no_trial" || value === "no_credits" || value === "not_premium" || value === "device_trial_exhausted") {
    return value;
  }

  return null;
}

function isPremiumActive(profile: ProfileEntitlementRow, nowMs: number): boolean {
  if (!profile.is_premium || !profile.premium_expires_at) {
    return false;
  }

  const expiresAtMs = Date.parse(profile.premium_expires_at);
  if (!Number.isFinite(expiresAtMs)) {
    return false;
  }

  return expiresAtMs > nowMs;
}

function toNonNegativeWholeNumber(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }

  return Math.max(Math.floor(value), 0);
}

function resolveProGenerationSnapshot(
  profile: ProfileEntitlementRow,
  nowMs: number
): { remaining: number; used: number; cap: number } {
  const hasActivePremium = isPremiumActive(profile, nowMs);
  const hasTrialCredits = toNonNegativeWholeNumber(profile.trial_generations_remaining) > 0;
  if (!hasActivePremium || hasTrialCredits) {
    return {
      remaining: 0,
      used: 0,
      cap: PRO_GENERATIONS_CAP,
    };
  }

  const remaining = Math.min(toNonNegativeWholeNumber(profile.subscription_credits), PRO_GENERATIONS_CAP);
  const usedFromCounter = toNonNegativeWholeNumber(profile.pro_generations_used);
  const used = Math.min(Math.max(usedFromCounter, PRO_GENERATIONS_CAP - remaining), PRO_GENERATIONS_CAP);

  return {
    remaining,
    used,
    cap: PRO_GENERATIONS_CAP,
  };
}

function toAllowedResponse(
  profile: ProfileEntitlementRow,
  source: EntitlementSource,
  requiredCredits: 1 | 2,
  nowMs = Date.now()
): EntitlementAllowedResponse {
  const proGenerationSnapshot = resolveProGenerationSnapshot(profile, nowMs);
  return {
    allowed: true,
    source,
    required_credits: requiredCredits,
    subscription_credits: proGenerationSnapshot.remaining,
    trial_remaining: profile.trial_generations_remaining,
    pro_generations_remaining: proGenerationSnapshot.remaining,
    pro_generations_used: proGenerationSnapshot.used,
    pro_generations_cap: proGenerationSnapshot.cap,
    credit_balance: profile.credit_balance,
    is_premium: profile.is_premium,
    premium_expires_at: profile.premium_expires_at,
  };
}

function toDeniedResponse(
  profile: ProfileEntitlementRow,
  reason: EntitlementDenyReason,
  requiredCredits: 1 | 2,
  nowMs = Date.now()
): EntitlementDeniedResponse {
  const proGenerationSnapshot = resolveProGenerationSnapshot(profile, nowMs);
  return {
    allowed: false,
    reason,
    required_credits: requiredCredits,
    subscription_credits: proGenerationSnapshot.remaining,
    trial_remaining: profile.trial_generations_remaining,
    pro_generations_remaining: proGenerationSnapshot.remaining,
    pro_generations_used: proGenerationSnapshot.used,
    pro_generations_cap: proGenerationSnapshot.cap,
    credit_balance: profile.credit_balance,
    is_premium: profile.is_premium,
    premium_expires_at: profile.premium_expires_at,
  };
}

function resolveDenyReason(
  profile: ProfileEntitlementRow,
  requiredCredits: 1 | 2,
  nowMs: number
): EntitlementDenyReason {
  const proGenerationSnapshot = resolveProGenerationSnapshot(profile, nowMs);
  if (
    requiredCredits === 2 &&
    !isPremiumActive(profile, nowMs) &&
    proGenerationSnapshot.remaining < requiredCredits &&
    profile.trial_generations_remaining <= 0 &&
    profile.credit_balance < requiredCredits
  ) {
    return "not_premium";
  }

  if (proGenerationSnapshot.remaining <= 0 && profile.trial_generations_remaining <= 0 && profile.credit_balance <= 0) {
    return "no_trial";
  }

  return "no_credits";
}

async function incrementTrialGenerations(
  authContext: AuthContext,
  incrementBy: number,
  requestId: string,
  request: Request
): Promise<true | Response> {
  if (incrementBy <= 0) {
    return true;
  }

  const { data: quota, error: quotaError } = await authContext.serviceClient
    .from("user_quotas")
    .select("user_id, trial_generations_remaining")
    .eq("user_id", authContext.userId)
    .limit(1)
    .maybeSingle<Pick<UserQuotaEntitlementRow, "user_id" | "trial_generations_remaining">>();

  if (quotaError) {
    return problem(
      {
        type: "urn:parsecast:problems:user-quota-query-failed",
        title: "User quota query failed",
        status: 500,
        detail: quotaError.message,
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  if (!quota) {
    return problem(
      {
        type: "urn:parsecast:problems:user-quota-not-found",
        title: "User quota not found",
        status: 404,
        detail: "No user quota row exists for the authenticated user.",
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  const currentTrialRemaining = Math.max(Math.floor(quota.trial_generations_remaining), 0);
  const nextTrialRemaining = currentTrialRemaining + incrementBy;
  const { error: updateError } = await authContext.serviceClient
    .from("user_quotas")
    .update({
      trial_generations_remaining: nextTrialRemaining,
    })
    .eq("user_id", authContext.userId)
    .eq("trial_generations_remaining", quota.trial_generations_remaining);

  if (updateError) {
    return problem(
      {
        type: "urn:parsecast:problems:user-quota-update-failed",
        title: "User quota update failed",
        status: 500,
        detail: updateError.message,
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  return true;
}

async function clearSmallTrialBalance(
  authContext: AuthContext,
  requestId: string,
  request: Request
): Promise<true | Response> {
  const { error: updateError } = await authContext.serviceClient
    .from("user_quotas")
    .update({
      trial_generations_remaining: 0,
    })
    .eq("user_id", authContext.userId)
    .lte("trial_generations_remaining", INSTALL_BONUS_GENERATIONS + SIGNUP_BONUS_GENERATIONS);

  if (updateError) {
    return problem(
      {
        type: "urn:parsecast:problems:user-quota-update-failed",
        title: "User quota update failed",
        status: 500,
        detail: updateError.message,
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  return true;
}

async function syncDeviceGenerationRewards(
  authContext: AuthContext,
  deviceId: string | null,
  requestId: string,
  request: Request
): Promise<true | Response> {
  if (!deviceId) {
    return true;
  }

  const { data: deviceTrial, error: readError } = await authContext.serviceClient
    .from("device_trials")
    .select("device_id, user_id, signup_bonus_awarded_user_id")
    .eq("device_id", deviceId)
    .limit(1)
    .maybeSingle<DeviceTrialRow>();

  if (readError) {
    return problem(
      {
        type: "urn:parsecast:problems:device-trial-query-failed",
        title: "Device trial query failed",
        status: 500,
        detail: readError.message,
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  if (!deviceTrial) {
    const nowIso = new Date().toISOString();
    const { error: insertError } = await authContext.serviceClient.from("device_trials").insert({
      device_id: deviceId,
      user_id: authContext.userId,
      signup_bonus_awarded_user_id: authContext.isAnonymous ? null : authContext.userId,
      signup_bonus_awarded_at: authContext.isAnonymous ? null : nowIso,
    });

    if (insertError && insertError.code !== "23505") {
      return problem(
        {
          type: "urn:parsecast:problems:device-trial-insert-failed",
          title: "Device trial insert failed",
          status: 500,
          detail: insertError.message,
          instance: `urn:parsecast:req:${requestId}`,
        },
        request
      );
    }

    if (authContext.isAnonymous) {
      const clearResult = await clearSmallTrialBalance(authContext, requestId, request);
      if (clearResult instanceof Response) {
        return clearResult;
      }
      return await incrementTrialGenerations(authContext, INSTALL_BONUS_GENERATIONS, requestId, request);
    }

    return await incrementTrialGenerations(authContext, SIGNUP_BONUS_GENERATIONS, requestId, request);
  }

  if (authContext.isAnonymous) {
    if (deviceTrial.user_id && deviceTrial.user_id !== authContext.userId) {
      return await clearSmallTrialBalance(authContext, requestId, request);
    }

    return true;
  }

  if (deviceTrial.signup_bonus_awarded_user_id === authContext.userId) {
    if (deviceTrial.user_id !== authContext.userId) {
      const { error: updateError } = await authContext.serviceClient
        .from("device_trials")
        .update({ user_id: authContext.userId })
        .eq("device_id", deviceId)
        .eq("signup_bonus_awarded_user_id", authContext.userId);

      if (updateError) {
        return problem(
          {
            type: "urn:parsecast:problems:device-trial-update-failed",
            title: "Device trial update failed",
            status: 500,
            detail: updateError.message,
            instance: `urn:parsecast:req:${requestId}`,
          },
          request
        );
      }
    }
    return true;
  }

  if (deviceTrial.signup_bonus_awarded_user_id === null) {
    const nowIso = new Date().toISOString();
    const { data: claimedRow, error: claimError } = await authContext.serviceClient
      .from("device_trials")
      .update({
        user_id: authContext.userId,
        signup_bonus_awarded_user_id: authContext.userId,
        signup_bonus_awarded_at: nowIso,
      })
      .eq("device_id", deviceId)
      .is("signup_bonus_awarded_user_id", null)
      .select("device_id")
      .limit(1)
      .maybeSingle<{ device_id: string }>();

    if (claimError) {
      return problem(
        {
          type: "urn:parsecast:problems:device-trial-update-failed",
          title: "Device trial update failed",
          status: 500,
          detail: claimError.message,
          instance: `urn:parsecast:req:${requestId}`,
        },
        request
      );
    }

    if (claimedRow) {
      return await incrementTrialGenerations(authContext, SIGNUP_BONUS_GENERATIONS, requestId, request);
    }
  }

  return await clearSmallTrialBalance(authContext, requestId, request);
}

async function loadProfile(
  authContext: AuthContext,
  requestId: string,
  request: Request
): Promise<ProfileEntitlementRow | Response> {
  const { data: quota, error: quotaError } = await authContext.serviceClient
    .from("user_quotas")
    .select("user_id, subscription_credits, trial_generations_remaining, credit_balance, pro_generations_used")
    .eq("user_id", authContext.userId)
    .limit(1)
    .maybeSingle<UserQuotaEntitlementRow>();

  if (quotaError) {
    return problem(
      {
        type: "urn:parsecast:problems:user-quota-query-failed",
        title: "User quota query failed",
        status: 500,
        detail: quotaError.message,
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  if (!quota) {
    return problem(
      {
        type: "urn:parsecast:problems:user-quota-not-found",
        title: "User quota not found",
        status: 404,
        detail: "No user quota row exists for the authenticated user.",
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  const { data, error } = await authContext.serviceClient
    .from("profiles")
    .select("id, is_premium, premium_expires_at")
    .eq("id", authContext.userId)
    .limit(1)
    .maybeSingle<ProfilePremiumRow>();

  if (error) {
    return problem(
      {
        type: "urn:parsecast:problems:profile-query-failed",
        title: "Profile query failed",
        status: 500,
        detail: error.message,
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  if (!data && !authContext.isAnonymous) {
    return problem(
      {
        type: "urn:parsecast:problems:profile-not-found",
        title: "Profile not found",
        status: 404,
        detail: "No profile row exists for the authenticated user.",
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  return {
    id: authContext.userId,
    subscription_credits: quota.subscription_credits,
    trial_generations_remaining: quota.trial_generations_remaining,
    credit_balance: quota.credit_balance,
    pro_generations_used: quota.pro_generations_used,
    is_premium: data?.is_premium ?? false,
    premium_expires_at: data?.premium_expires_at ?? null,
  };
}

async function ensureProfileExists(
  authContext: AuthContext,
  deviceId: string | null,
  requestId: string,
  request: Request
): Promise<true | Response> {
  if (!authContext.isAnonymous) {
    const { error: insertError } = await authContext.serviceClient.from("profiles").upsert(
      {
        id: authContext.userId,
      },
      {
        onConflict: "id",
      }
    );

    if (insertError) {
      return problem(
        {
          type: "urn:parsecast:problems:profile-create-failed",
          title: "Profile create failed",
          status: 500,
          detail: insertError.message,
          instance: `urn:parsecast:req:${requestId}`,
        },
        request
      );
    }
  }

  const { error: quotaInsertError } = await authContext.serviceClient.from("user_quotas").upsert(
    {
      user_id: authContext.userId,
      trial_generations_remaining: authContext.isAnonymous ? INSTALL_BONUS_GENERATIONS : 0,
    },
    {
      onConflict: "user_id",
      ignoreDuplicates: true,
    }
  );

  if (quotaInsertError) {
    return problem(
      {
        type: "urn:parsecast:problems:user-quota-create-failed",
        title: "User quota create failed",
        status: 500,
        detail: quotaInsertError.message,
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  const rewardSyncResult = await syncDeviceGenerationRewards(authContext, deviceId, requestId, request);
  if (rewardSyncResult instanceof Response) {
    return rewardSyncResult;
  }

  return true;
}

async function consumeRewardedGrant(
  authContext: AuthContext,
  requestId: string,
  request: Request
): Promise<boolean | Response> {
  const { data: grant, error: grantError } = await authContext.serviceClient
    .from("rewarded_ad_grants")
    .select("id")
    .eq("user_id", authContext.userId)
    .eq("consumed", false)
    .order("granted_at", { ascending: true })
    .limit(1)
    .maybeSingle<RewardedGrantRow>();

  if (grantError) {
    return problem(
      {
        type: "urn:parsecast:problems:rewarded-grant-query-failed",
        title: "Rewarded grant query failed",
        status: 500,
        detail: grantError.message,
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  if (!grant) {
    return false;
  }

  const { data: consumedGrant, error: consumeError } = await authContext.serviceClient
    .from("rewarded_ad_grants")
    .update({ consumed: true })
    .eq("id", grant.id)
    .eq("consumed", false)
    .select("id")
    .limit(1)
    .maybeSingle<RewardedGrantRow>();

  if (consumeError) {
    return problem(
      {
        type: "urn:parsecast:problems:rewarded-grant-consume-failed",
        title: "Rewarded grant consume failed",
        status: 500,
        detail: consumeError.message,
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  return Boolean(consumedGrant);
}

async function tryConsumeSubscriptionCredits(
  authContext: AuthContext,
  profile: ProfileEntitlementRow,
  availableSubscriptionCredits: number,
  requiredCredits: 1 | 2,
  requestId: string,
  request: Request
): Promise<boolean | Response> {
  const cappedAvailableCredits = Math.min(
    toNonNegativeWholeNumber(profile.subscription_credits),
    Math.max(Math.floor(availableSubscriptionCredits), 0)
  );
  const nextSubscriptionCredits = cappedAvailableCredits - requiredCredits;
  const nextProGenerationsUsed = toNonNegativeWholeNumber(profile.pro_generations_used) + requiredCredits;
  if (nextSubscriptionCredits < 0) {
    return false;
  }

  const { data, error } = await authContext.serviceClient
    .from("user_quotas")
    .update({
      subscription_credits: nextSubscriptionCredits,
      pro_generations_used: nextProGenerationsUsed,
    })
    .eq("user_id", authContext.userId)
    .eq("subscription_credits", profile.subscription_credits)
    .eq("pro_generations_used", profile.pro_generations_used)
    .select("user_id")
    .limit(1)
    .maybeSingle<{ user_id: string }>();

  if (error) {
    return problem(
      {
        type: "urn:parsecast:problems:subscription-credit-decrement-failed",
        title: "Subscription credit decrement failed",
        status: 500,
        detail: error.message,
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  return Boolean(data);
}

async function tryConsumeTrial(
  authContext: AuthContext,
  profile: ProfileEntitlementRow,
  requestId: string,
  request: Request
): Promise<boolean | Response> {
  const nextTrialRemaining = profile.trial_generations_remaining - 1;
  if (nextTrialRemaining < 0) {
    return false;
  }

  const { data, error } = await authContext.serviceClient
    .from("user_quotas")
    .update({
      trial_generations_remaining: nextTrialRemaining,
    })
    .eq("user_id", authContext.userId)
    .eq("trial_generations_remaining", profile.trial_generations_remaining)
    .select("user_id")
    .limit(1)
    .maybeSingle<{ user_id: string }>();

  if (error) {
    return problem(
      {
        type: "urn:parsecast:problems:trial-decrement-failed",
        title: "Trial decrement failed",
        status: 500,
        detail: error.message,
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  return Boolean(data);
}

async function tryConsumeCredits(
  authContext: AuthContext,
  profile: ProfileEntitlementRow,
  requiredCredits: 1 | 2,
  requestId: string,
  request: Request
): Promise<boolean | Response> {
  const nextCreditBalance = profile.credit_balance - requiredCredits;
  if (nextCreditBalance < 0) {
    return false;
  }

  const { data, error } = await authContext.serviceClient
    .from("user_quotas")
    .update({
      credit_balance: nextCreditBalance,
    })
    .eq("user_id", authContext.userId)
    .eq("credit_balance", profile.credit_balance)
    .select("user_id")
    .limit(1)
    .maybeSingle<{ user_id: string }>();

  if (error) {
    return problem(
      {
        type: "urn:parsecast:problems:credit-decrement-failed",
        title: "Credit decrement failed",
        status: 500,
        detail: error.message,
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  return Boolean(data);
}

async function enforceDeviceTrial(
  authContext: AuthContext,
  deviceId: string,
  requestId: string,
  request: Request
): Promise<"allowed" | "retry" | "device_trial_exhausted" | Response> {
  const { data: deviceTrial, error: readError } = await authContext.serviceClient
    .from("device_trials")
    .select("device_id, user_id")
    .eq("device_id", deviceId)
    .limit(1)
    .maybeSingle<DeviceTrialRow>();

  if (readError) {
    return problem(
      {
        type: "urn:parsecast:problems:device-trial-query-failed",
        title: "Device trial query failed",
        status: 500,
        detail: readError.message,
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  if (deviceTrial && deviceTrial.user_id && deviceTrial.user_id !== authContext.userId) {
    return "device_trial_exhausted";
  }

  if (deviceTrial) {
    return "allowed";
  }

  const { data: insertedTrial, error: insertError } = await authContext.serviceClient
    .from("device_trials")
    .insert({
      device_id: deviceId,
      user_id: authContext.userId,
    })
    .select("device_id")
    .limit(1)
    .maybeSingle<{ device_id: string }>();

  if (insertError) {
    return problem(
      {
        type: "urn:parsecast:problems:device-trial-insert-failed",
        title: "Device trial insert failed",
        status: 500,
        detail: insertError.message,
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  return insertedTrial ? "allowed" : "retry";
}

async function readIdempotentLedgerResult(
  authContext: AuthContext,
  requiredCredits: 1 | 2,
  resolvedRequestId: string,
  requestId: string,
  request: Request
): Promise<EntitlementResponse | Response | null> {
  if (authContext.isAnonymous) {
    const anonymousDeviceId = parseDeviceId(authContext.anonymousDeviceId);
    if (!anonymousDeviceId) {
      return null;
    }

    const { data, error } = await authContext.serviceClient
      .from(ANONYMOUS_ENTITLEMENT_LEDGER_TABLE)
      .select("allowed, denial_reason")
      .eq("device_id", anonymousDeviceId)
      .eq("request_id", resolvedRequestId)
      .limit(1)
      .maybeSingle<IdempotencyLedgerRow>();

    if (error) {
      return problem(
        {
          type: "urn:parsecast:problems:idempotency-lookup-failed",
          title: "Idempotency lookup failed",
          status: 500,
          detail: error.message,
          instance: `urn:parsecast:req:${requestId}`,
        },
        request
      );
    }

    if (!data) {
      return null;
    }

    const fallbackProfile = await loadProfile(authContext, requestId, request);
    if (fallbackProfile instanceof Response) {
      return fallbackProfile;
    }

    if (data.allowed) {
      const source = data.denial_reason?.startsWith(IDEMPOTENCY_ALLOWED_PREFIX)
        ? data.denial_reason.slice(IDEMPOTENCY_ALLOWED_PREFIX.length)
        : null;
      if (source === "subscription_credit" || source === "trial" || source === "credit" || source === "rewarded_ad") {
        return toAllowedResponse(fallbackProfile, source, requiredCredits);
      }

      return toAllowedResponse(fallbackProfile, "trial", requiredCredits);
    }

    const reason = toDenyReasonFromLedger(data.denial_reason) ?? "no_credits";
    return toDeniedResponse(fallbackProfile, reason, requiredCredits);
  }

  const { data, error } = await authContext.serviceClient
    .from(USER_ENTITLEMENT_LEDGER_TABLE)
    .select("allowed, denial_reason")
    .eq("user_id", authContext.userId)
    .eq("request_id", resolvedRequestId)
    .limit(1)
    .maybeSingle<IdempotencyLedgerRow>();

  if (error) {
    return problem(
      {
        type: "urn:parsecast:problems:idempotency-lookup-failed",
        title: "Idempotency lookup failed",
        status: 500,
        detail: error.message,
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  if (!data) {
    return null;
  }

  const fallbackProfile = await loadProfile(authContext, requestId, request);
  if (fallbackProfile instanceof Response) {
    return fallbackProfile;
  }

  if (data.allowed) {
    const source = data.denial_reason?.startsWith(IDEMPOTENCY_ALLOWED_PREFIX)
      ? data.denial_reason.slice(IDEMPOTENCY_ALLOWED_PREFIX.length)
      : null;
    if (source === "subscription_credit" || source === "trial" || source === "credit" || source === "rewarded_ad") {
      return toAllowedResponse(fallbackProfile, source, requiredCredits);
    }

    return toAllowedResponse(fallbackProfile, "credit", requiredCredits);
  }

  const reason = toDenyReasonFromLedger(data.denial_reason) ?? "no_credits";
  return toDeniedResponse(fallbackProfile, reason, requiredCredits);
}

async function writeIdempotentLedgerResult(params: {
  authContext: AuthContext;
  requestId: string;
  resolvedRequestId: string;
  requiredCredits: 1 | 2;
  result: EntitlementResponse;
  redditUrlHash: string;
  request: Request;
}): Promise<Response | null> {
  const denialReason = params.result.allowed
    ? `${IDEMPOTENCY_ALLOWED_PREFIX}${params.result.source}`
    : params.result.reason;

  if (params.authContext.isAnonymous) {
    const anonymousDeviceId = parseDeviceId(params.authContext.anonymousDeviceId);
    if (!anonymousDeviceId) {
      return null;
    }

    const { error } = await params.authContext.serviceClient
      .from(ANONYMOUS_ENTITLEMENT_LEDGER_TABLE)
      .insert({
        device_id: anonymousDeviceId,
        request_id: params.resolvedRequestId,
        reddit_url_hash: params.redditUrlHash,
        input_chars: 0,
        is_cache_hit: false,
        counted_as_usage: params.result.allowed,
        allowed: params.result.allowed,
        chars_used_today: 0,
        char_limit: params.requiredCredits,
        ad_reward_chars: 0,
        total_budget: params.requiredCredits,
        remaining: 0,
        denial_reason: denialReason,
      });

    if (!error || error.code === "23505") {
      return null;
    }

    return problem(
      {
        type: "urn:parsecast:problems:idempotency-write-failed",
        title: "Idempotency write failed",
        status: 500,
        detail: error.message,
        instance: `urn:parsecast:req:${params.requestId}`,
      },
      params.request
    );
  }

  const { error } = await params.authContext.serviceClient
    .from(USER_ENTITLEMENT_LEDGER_TABLE)
    .insert({
      user_id: params.authContext.userId,
      request_id: params.resolvedRequestId,
      reddit_url_hash: params.redditUrlHash,
      input_chars: 0,
      is_cache_hit: false,
      counted_as_usage: params.result.allowed,
      allowed: params.result.allowed,
      chars_used_today: 0,
      char_limit: params.requiredCredits,
      ad_reward_chars: 0,
      total_budget: params.requiredCredits,
      remaining: 0,
      denial_reason: denialReason,
    });

  if (!error || error.code === "23505") {
    return null;
  }

  return problem(
    {
      type: "urn:parsecast:problems:idempotency-write-failed",
      title: "Idempotency write failed",
      status: 500,
      detail: error.message,
      instance: `urn:parsecast:req:${params.requestId}`,
    },
    params.request
  );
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

  const authContext = await requireAuthContext(request, requestId);
  if (authContext instanceof Response) {
    return authContext;
  }

  const authDeviceId = parseDeviceId(authContext.anonymousDeviceId);
  const profileEnsureResult = await ensureProfileExists(authContext, authDeviceId, requestId, request);
  if (profileEnsureResult instanceof Response) {
    return profileEnsureResult;
  }

  let payload: CheckEntitlementRequest;
  try {
    payload = (await request.json()) as CheckEntitlementRequest;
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

  const requestedRequiredCredits = parseRequiredCredits(payload.required_credits ?? payload.requiredCredits);
  if (!requestedRequiredCredits) {
    return problem(
      {
        type: "urn:parsecast:problems:invalid-request",
        title: "Invalid request",
        status: 400,
        detail: "required_credits must be 1 or 2.",
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }
  const requiredCredits: 1 | 2 = requestedRequiredCredits === 2 ? 1 : requestedRequiredCredits;
  if (requestedRequiredCredits !== requiredCredits) {
    logger.info("entitlement-required-credits-normalized", {
      requestedRequiredCredits,
      normalizedRequiredCredits: requiredCredits,
    });
  }

  const resolvedRequestId = parseRequestId(payload.request_id ?? payload.requestId) ?? requestId;
  const deviceId = parseDeviceId(payload.device_id ?? payload.deviceId ?? authDeviceId);

  const priorResult = await readIdempotentLedgerResult(
    authContext,
    requiredCredits,
    resolvedRequestId,
    requestId,
    request
  );
  if (priorResult instanceof Response) {
    return priorResult;
  }

  if (priorResult) {
    logger.info("entitlement-idempotent-replay", {
      requestId: resolvedRequestId,
      allowed: priorResult.allowed,
      source: priorResult.allowed ? priorResult.source : null,
      reason: priorResult.allowed ? null : priorResult.reason,
    });
    return json(priorResult, 200, { "x-parsecast-request-id": requestId }, request);
  }

  const finalizeResult = async (result: EntitlementResponse): Promise<Response> => {
    const ledgerWrite = await writeIdempotentLedgerResult({
      authContext,
      requestId,
      resolvedRequestId,
      requiredCredits,
      result,
      redditUrlHash: ENTITLEMENT_LEDGER_REDDIT_URL_HASH,
      request,
    });
    if (ledgerWrite instanceof Response) {
      return ledgerWrite;
    }

    return json(result, 200, { "x-parsecast-request-id": requestId }, request);
  };

  for (let attempt = 0; attempt < MAX_CONCURRENCY_RETRIES; attempt += 1) {
    const profileResult = await loadProfile(authContext, requestId, request);
    if (profileResult instanceof Response) {
      return profileResult;
    }
    const profile = profileResult;
    const nowMs = Date.now();
    const proGenerationSnapshot = resolveProGenerationSnapshot(profile, nowMs);

    if (proGenerationSnapshot.remaining >= requiredCredits) {
      const consumed = await tryConsumeSubscriptionCredits(
        authContext,
        profile,
        proGenerationSnapshot.remaining,
        requiredCredits,
        requestId,
        request
      );
      if (consumed instanceof Response) {
        return consumed;
      }

      if (consumed) {
        const refreshedProfile = await loadProfile(authContext, requestId, request);
        if (refreshedProfile instanceof Response) {
          return refreshedProfile;
        }

        const response = toAllowedResponse(refreshedProfile, "subscription_credit", requiredCredits);
        logger.info("entitlement-allowed", {
          source: "subscription_credit",
          requiredCredits,
          attempt,
          durationMs: elapsedMs(startedAt),
        });
        return await finalizeResult(response);
      }

      logger.info("entitlement-subscription-credit-retry", { attempt });
      continue;
    }

    if (profile.trial_generations_remaining > 0) {
      if (!deviceId) {
        const denied = toDeniedResponse(profile, "device_trial_exhausted", requiredCredits, nowMs);
        return await finalizeResult(denied);
      }

      const deviceGate = await enforceDeviceTrial(authContext, deviceId, requestId, request);
      if (deviceGate instanceof Response) {
        return deviceGate;
      }

      if (deviceGate === "device_trial_exhausted") {
        const denied = toDeniedResponse(profile, "device_trial_exhausted", requiredCredits, nowMs);
        logger.info("entitlement-denied", {
          reason: denied.reason,
          requiredCredits,
          attempt,
          durationMs: elapsedMs(startedAt),
        });
        return await finalizeResult(denied);
      }

      if (deviceGate === "retry") {
        logger.info("entitlement-device-trial-retry", { attempt });
        continue;
      }

      const consumed = await tryConsumeTrial(authContext, profile, requestId, request);
      if (consumed instanceof Response) {
        return consumed;
      }

      if (consumed) {
        const refreshedProfile = await loadProfile(authContext, requestId, request);
        if (refreshedProfile instanceof Response) {
          return refreshedProfile;
        }
        const response = toAllowedResponse(refreshedProfile, "trial", requiredCredits);
        logger.info("entitlement-allowed", {
          source: "trial",
          requiredCredits,
          attempt,
          durationMs: elapsedMs(startedAt),
        });
        return await finalizeResult(response);
      }

      logger.info("entitlement-trial-retry", { attempt });
      continue;
    }

    const rewardedGrantConsumed = await consumeRewardedGrant(authContext, requestId, request);
    if (rewardedGrantConsumed instanceof Response) {
      return rewardedGrantConsumed;
    }

    if (rewardedGrantConsumed) {
      const refreshedProfile = await loadProfile(authContext, requestId, request);
      if (refreshedProfile instanceof Response) {
        return refreshedProfile;
      }
      const response = toAllowedResponse(refreshedProfile, "rewarded_ad", requiredCredits);
      logger.info("entitlement-allowed", {
        source: "rewarded_ad",
        requiredCredits,
        attempt,
        durationMs: elapsedMs(startedAt),
      });
      return await finalizeResult(response);
    }

    if (profile.credit_balance >= requiredCredits) {
      const consumed = await tryConsumeCredits(authContext, profile, requiredCredits, requestId, request);
      if (consumed instanceof Response) {
        return consumed;
      }

      if (consumed) {
        const refreshedProfile = await loadProfile(authContext, requestId, request);
        if (refreshedProfile instanceof Response) {
          return refreshedProfile;
        }
        const response = toAllowedResponse(refreshedProfile, "credit", requiredCredits);
        logger.info("entitlement-allowed", {
          source: "credit",
          requiredCredits,
          attempt,
          durationMs: elapsedMs(startedAt),
        });
        return await finalizeResult(response);
      }

      logger.info("entitlement-credit-retry", { attempt });
      continue;
    }

    if (requiredCredits === 2 && !isPremiumActive(profile, nowMs)) {
      const denied = toDeniedResponse(profile, "not_premium", requiredCredits, nowMs);
      return await finalizeResult(denied);
    }

    const denied = toDeniedResponse(profile, resolveDenyReason(profile, requiredCredits, nowMs), requiredCredits, nowMs);
    logger.info("entitlement-denied", {
      reason: denied.reason,
      requiredCredits,
      attempt,
      durationMs: elapsedMs(startedAt),
    });
    return await finalizeResult(denied);
  }

  const finalProfile = await loadProfile(authContext, requestId, request);
  if (finalProfile instanceof Response) {
    return finalProfile;
  }

  const denied = toDeniedResponse(
    finalProfile,
    resolveDenyReason(finalProfile, requiredCredits, Date.now()),
    requiredCredits
  );
  logger.warn("entitlement-conflict-exhausted", {
    retries: MAX_CONCURRENCY_RETRIES,
    requiredCredits,
  });
  return await finalizeResult(denied);
});
