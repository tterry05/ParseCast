import type {
  ApiResult,
  CheckEntitlementResponse,
  EntitlementDenialReason,
  EntitlementSnapshot,
  EntitlementSource,
  GrantRewardedGenerationResponse,
  PlaybackAdDecisionResponse,
  PlaybackAdEventRequest,
  PlaybackAdEventResponse,
  PrerollDecisionRequest,
  ProblemDetails,
} from "@/src/types";
import {
  invokeEdgeFunction,
  mapFunctionError as mapSharedFunctionError,
  mapProblem,
} from "@/src/services/edge-function.service";

function parseFiniteNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      return null;
    }

    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }

  return null;
}

function parseNonNegativeNumber(value: unknown, fallback = 0): number {
  const parsed = parseFiniteNumber(value);
  if (parsed === null) {
    return fallback;
  }

  return Math.max(parsed, 0);
}

function parseOptionalIsoTimestamp(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseEntitlementSource(value: unknown): EntitlementSource | null {
  if (
    value === "premium" ||
    value === "trial" ||
    value === "credit" ||
    value === "rewarded_ad" ||
    value === "subscription_credit"
  ) {
    return value;
  }

  return null;
}

function parseEntitlementReason(value: unknown): EntitlementDenialReason | null {
  if (value === "no_trial" || value === "no_credits" || value === "not_premium" || value === "device_trial_exhausted") {
    return value;
  }

  return null;
}

function parseRequiredCredits(value: unknown): number | null {
  const parsed = parseFiniteNumber(value);
  if (parsed === null) {
    return null;
  }

  const normalized = Math.floor(parsed);
  return normalized > 0 ? normalized : null;
}

function extractEntitlementSnapshot(record: Record<string, unknown>): EntitlementSnapshot {
  const subscriptionCreditsCandidate = record.subscriptionCredits ?? record.subscription_credits;
  const trialRemainingCandidate = record.trialRemaining ?? record.trial_remaining;
  const creditBalanceCandidate = record.creditBalance ?? record.credit_balance;
  const rewardedGrantCountCandidate = record.rewardedGrantCount ?? record.rewarded_grant_count;
  const isPremiumCandidate = record.isPremium ?? record.is_premium;
  const premiumExpiresAtCandidate = record.premiumExpiresAt ?? record.premium_expires_at;

  return {
    subscriptionCredits: parseNonNegativeNumber(subscriptionCreditsCandidate),
    trialRemaining: parseNonNegativeNumber(trialRemainingCandidate),
    creditBalance: parseNonNegativeNumber(creditBalanceCandidate),
    rewardedGrantCount: parseNonNegativeNumber(rewardedGrantCountCandidate),
    isPremium: Boolean(isPremiumCandidate),
    premiumExpiresAt: parseOptionalIsoTimestamp(premiumExpiresAtCandidate),
  };
}

function parseCheckEntitlementResponse(payload: unknown): CheckEntitlementResponse | null {
  if (!payload || typeof payload !== "object") {
    return null;
  }

  const record = payload as Record<string, unknown>;
  const allowed = record.allowed;
  if (typeof allowed !== "boolean") {
    return null;
  }

  const requiredCredits = parseRequiredCredits(record.requiredCredits ?? record.required_credits);
  if (requiredCredits === null) {
    return null;
  }

  const snapshot = extractEntitlementSnapshot(record);

  if (allowed) {
    const source = parseEntitlementSource(record.source);
    if (!source) {
      return null;
    }

    return {
      allowed: true,
      source,
      requiredCredits,
      ...snapshot,
    };
  }

  const reason = parseEntitlementReason(record.reason);
  if (!reason) {
    return null;
  }

  return {
    allowed: false,
    reason,
    requiredCredits,
    ...snapshot,
  };
}

function parseGrantRewardedGenerationResponse(payload: unknown): GrantRewardedGenerationResponse | null {
  if (!payload || typeof payload !== "object") {
    return null;
  }

  const record = payload as Record<string, unknown>;
  if (typeof record.granted !== "boolean") {
    return null;
  }

  const adImpressionIdCandidate = record.adImpressionId ?? record.ad_impression_id;
  const grantIdCandidate = record.grantId ?? record.grant_id;
  if (typeof adImpressionIdCandidate !== "string" || adImpressionIdCandidate.trim().length === 0) {
    return null;
  }
  if (typeof grantIdCandidate !== "string" || grantIdCandidate.trim().length === 0) {
    return null;
  }

  const snapshot = extractEntitlementSnapshot(record);

  return {
    granted: record.granted,
    source: "rewarded_ad",
    adImpressionId: adImpressionIdCandidate,
    grantId: grantIdCandidate,
    ...snapshot,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object";
}

function extractEntitlementProblemMetadata(payload: unknown): ProblemDetails["entitlement"] | null {
  if (!payload || typeof payload !== "object") {
    return null;
  }

  const record = payload as Record<string, unknown>;
  const entitlementRecord = isRecord(record.entitlement) ? record.entitlement : record;
  const reason = parseEntitlementReason(entitlementRecord.reason);
  if (!reason) {
    return null;
  }

  const requiredCreditsCandidate = entitlementRecord.requiredCredits ?? entitlementRecord.required_credits;
  const subscriptionCreditsCandidate = entitlementRecord.subscriptionCredits ?? entitlementRecord.subscription_credits;
  const trialRemainingCandidate = entitlementRecord.trialRemaining ?? entitlementRecord.trial_remaining;
  const creditBalanceCandidate = entitlementRecord.creditBalance ?? entitlementRecord.credit_balance;
  const rewardedGrantCountCandidate = entitlementRecord.rewardedGrantCount ?? entitlementRecord.rewarded_grant_count;
  const premiumRequiredCandidate = entitlementRecord.premiumRequired ?? entitlementRecord.premium_required;
  const requiredCredits = parseFiniteNumber(requiredCreditsCandidate);
  const subscriptionCredits = parseFiniteNumber(subscriptionCreditsCandidate);
  const trialRemaining = parseFiniteNumber(trialRemainingCandidate);
  const creditBalance = parseFiniteNumber(creditBalanceCandidate);
  const rewardedGrantCount = parseFiniteNumber(rewardedGrantCountCandidate);

  return {
    reason,
    ...(requiredCredits !== null ? { requiredCredits } : {}),
    ...(subscriptionCredits !== null ? { subscriptionCredits } : {}),
    ...(trialRemaining !== null ? { trialRemaining } : {}),
    ...(creditBalance !== null ? { creditBalance } : {}),
    ...(rewardedGrantCount !== null ? { rewardedGrantCount } : {}),
    ...(typeof premiumRequiredCandidate === "boolean" ? { premiumRequired: premiumRequiredCandidate } : {}),
  };
}

async function mapFunctionError(error: unknown): Promise<ProblemDetails> {
  return mapSharedFunctionError(error, {
    metadataExtractor: (payload) => {
      const entitlement = extractEntitlementProblemMetadata(payload);
      return entitlement ? { entitlement } : null;
    },
  });
}

export interface IMonetizationService {
  checkEntitlement(requiredCredits: number, requestId?: string): Promise<ApiResult<CheckEntitlementResponse>>;
  grantRewardedGeneration(
    adImpressionId: string,
    adNetwork?: string,
    adUnitId?: string,
    placement?: string
  ): Promise<ApiResult<GrantRewardedGenerationResponse>>;
  requestPlaybackAdDecision(request: PrerollDecisionRequest): Promise<ApiResult<PlaybackAdDecisionResponse>>;
  trackPlaybackAdEvent(request: PlaybackAdEventRequest): Promise<ApiResult<PlaybackAdEventResponse>>;
  claimGenerationReward(request: {
    rewardRequestId: string;
    rewardChars: number;
    adNetwork?: string;
    adUnitId?: string;
    placement?: string;
  }): Promise<ApiResult<PlaybackAdEventResponse>>;
}

export class MonetizationService implements IMonetizationService {
  async checkEntitlement(requiredCredits: number, requestId?: string): Promise<ApiResult<CheckEntitlementResponse>> {
    const { data, error } = await invokeEdgeFunction<CheckEntitlementResponse>("check-entitlement", {
      body: {
        requiredCredits,
        ...(requestId ? { requestId } : {}),
      },
    });

    if (error) {
      return {
        data: null,
        error: await mapFunctionError(error),
      };
    }

    if (!data) {
      return {
        data: null,
        error: mapProblem(
          500,
          "Entitlement check unavailable",
          "The entitlement endpoint returned no data.",
          "urn:parsecast:problems:entitlement-unavailable"
        ),
      };
    }

    const normalized = parseCheckEntitlementResponse(data);
    if (!normalized) {
      return {
        data: null,
        error: mapProblem(
          500,
          "Entitlement response invalid",
          "The entitlement endpoint returned an unexpected payload.",
          "urn:parsecast:problems:entitlement-invalid-response"
        ),
      };
    }

    return { data: normalized, error: null };
  }

  async grantRewardedGeneration(
    adImpressionId: string,
    adNetwork?: string,
    adUnitId?: string,
    placement?: string
  ): Promise<ApiResult<GrantRewardedGenerationResponse>> {
    const { data, error } = await invokeEdgeFunction<GrantRewardedGenerationResponse>("grant-rewarded-generation", {
      body: {
        adImpressionId,
        ...(adNetwork ? { adNetwork } : {}),
        ...(adUnitId ? { adUnitId } : {}),
        ...(placement ? { placement } : {}),
      },
    });

    if (error) {
      return {
        data: null,
        error: await mapFunctionError(error),
      };
    }

    if (!data) {
      return {
        data: null,
        error: mapProblem(
          500,
          "Reward grant unavailable",
          "The rewarded generation endpoint returned no data.",
          "urn:parsecast:problems:reward-grant-unavailable"
        ),
      };
    }

    const normalized = parseGrantRewardedGenerationResponse(data);
    if (!normalized) {
      return {
        data: null,
        error: mapProblem(
          500,
          "Reward grant invalid",
          "The rewarded generation endpoint returned an unexpected payload.",
          "urn:parsecast:problems:reward-grant-invalid-response"
        ),
      };
    }

    return { data: normalized, error: null };
  }

  async requestPlaybackAdDecision(request: PrerollDecisionRequest): Promise<ApiResult<PlaybackAdDecisionResponse>> {
    const { data, error } = await invokeEdgeFunction<PlaybackAdDecisionResponse>("playback-ad-decision", {
      body: request,
    });

    if (error) {
      return {
        data: null,
        error: await mapFunctionError(error),
      };
    }

    if (!data) {
      return {
        data: null,
        error: mapProblem(
          500,
          "Playback ad decision unavailable",
          "The playback ad decision endpoint returned no data.",
          "urn:parsecast:problems:playback-ad-decision-unavailable"
        ),
      };
    }

    return { data, error: null };
  }

  async trackPlaybackAdEvent(request: PlaybackAdEventRequest): Promise<ApiResult<PlaybackAdEventResponse>> {
    const requestWithId: PlaybackAdEventRequest = {
      ...request,
      requestId: request.requestId ?? crypto.randomUUID(),
    };

    const { data, error } = await invokeEdgeFunction<PlaybackAdEventResponse>("playback-ad-event", {
      body: requestWithId,
    });

    if (error) {
      return {
        data: null,
        error: await mapFunctionError(error),
      };
    }

    if (!data) {
      return {
        data: null,
        error: mapProblem(
          500,
          "Playback analytics unavailable",
          "The playback analytics endpoint returned no data.",
          "urn:parsecast:problems:playback-ad-event-unavailable"
        ),
      };
    }

    return { data, error: null };
  }

  async claimGenerationReward(request: {
    rewardRequestId: string;
    rewardChars: number;
    adNetwork?: string;
    adUnitId?: string;
    placement?: string;
  }): Promise<ApiResult<PlaybackAdEventResponse>> {
    const payload: PlaybackAdEventRequest = {
      eventName: "generation_reward_ad_completed",
      rewardRequestId: request.rewardRequestId,
      rewardChars: request.rewardChars,
      reason: "rewarded-ad-completed",
    };
    if (request.adNetwork) {
      payload.adNetwork = request.adNetwork;
    }
    if (request.adUnitId) {
      payload.adUnitId = request.adUnitId;
    }
    if (request.placement) {
      payload.placement = request.placement;
    }

    return this.trackPlaybackAdEvent(payload);
  }
}

export const monetizationService = new MonetizationService();
