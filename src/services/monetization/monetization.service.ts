import type {
  ApiResult,
  CheckEntitlementResponse,
  EntitlementDenialReason,
  EntitlementSnapshot,
  EntitlementStatus,
  EntitlementSource,
  Entitlements,
  GrantRewardedGenerationResponse,
  PlanTier,
  PremiumAccountPrimaryAction,
  PremiumAccountStatus,
  PremiumAccountSummary,
  PrerollDecisionReason,
  PlaybackAdDecisionResponse,
  PlaybackAdEventRequest,
  PlaybackAdEventResponse,
  PlaybackVideoAdOutcome,
  PrerollDecisionRequest,
  ProblemDetails,
} from "@/src/types";
import {
  invokeEdgeFunction,
  mapFunctionError as mapSharedFunctionError,
  mapProblem,
} from "@/src/services/edge-function.service";
import { PRO_TRIAL_GENERATION_CAP, resolveTrialWindow } from "@/src/services/monetization/trial";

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

function parseBoolean(value: unknown, fallback = false): boolean {
  if (typeof value === "boolean") {
    return value;
  }

  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (normalized === "true") {
      return true;
    }
    if (normalized === "false") {
      return false;
    }
  }

  if (typeof value === "number") {
    if (value === 1) {
      return true;
    }
    if (value === 0) {
      return false;
    }
  }

  return fallback;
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

function parseRequiredString(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export interface PremiumAccountSummaryInput {
  planTier: PlanTier;
  isPremium: boolean;
  premiumExpiresAt: string | null;
  entitlementStatus: EntitlementStatus;
  generationAccess: Entitlements["generationAccess"];
  trialGenerationsRemaining: number;
  subscriptionCredits: number;
  proGenerationsRemaining?: number;
  rewardedGrantCount: number;
}

function toSafeWholeNumber(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }

  return Math.max(Math.round(value), 0);
}

function formatPremiumExpiry(value: string | null): string | null {
  if (!value) {
    return null;
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  return parsed.toLocaleDateString();
}

function resolvePremiumAccountStatus(input: PremiumAccountSummaryInput): PremiumAccountStatus {
  const hasPremiumSignal = input.planTier === "pro" || input.isPremium;

  if (input.entitlementStatus === "active") {
    return "premium";
  }

  if (input.entitlementStatus === "inactive") {
    return hasPremiumSignal ? "pending" : "free";
  }

  return hasPremiumSignal ? "pending" : "unknown";
}

function resolvePrimaryAction(
  status: PremiumAccountStatus,
  hasPremiumSignal: boolean
): PremiumAccountPrimaryAction {
  if (status === "premium") {
    return "manage";
  }

  if (status === "pending" && hasPremiumSignal) {
    return "manage";
  }

  return "purchase";
}

function resolveEntitlementDetail(input: PremiumAccountSummaryInput): string {
  const trialRemaining = toSafeWholeNumber(input.trialGenerationsRemaining);
  const subscriptionCredits = toSafeWholeNumber(input.subscriptionCredits);
  const creditBalance = toSafeWholeNumber(input.creditBalance);
  const rewardedGrantCount = toSafeWholeNumber(input.rewardedGrantCount);
  const trialWindow = resolveTrialWindow({
    isPremium: input.isPremium,
    trialGenerationsRemaining: trialRemaining,
    premiumExpiresAt: input.premiumExpiresAt,
  });

  let accessMessage = "Generation entitlement status is syncing.";
  if (input.generationAccess === "allowed") {
    if (input.entitlementStatus === "active" && input.isPremium) {
      accessMessage = "Generation access is unlocked by your premium entitlement.";
    } else if (subscriptionCredits > 0) {
      accessMessage = "Generation access is currently using subscription credits.";
    } else if (creditBalance > 0) {
      accessMessage = "Generation access is currently using purchased credits.";
    } else if (trialRemaining > 0) {
      accessMessage = trialWindow.isActive
        ? "Generation access is unlocked by your Pro trial."
        : "Generation access is currently using your free trial.";
    } else {
      accessMessage = "Generation access is available.";
    }
  } else if (input.generationAccess === "blocked") {
    if (subscriptionCredits === 0 && creditBalance === 0 && trialRemaining === 0) {
      accessMessage = "Generation is blocked because no trial or credits remain.";
    } else {
      accessMessage = "Generation is blocked for this request. Check your plan and credits.";
    }
  }

  const trialSummary = trialWindow.isActive
    ? `Trial ${trialRemaining}/${trialWindow.generationCap || PRO_TRIAL_GENERATION_CAP}`
    : `Trial ${trialRemaining}`;
  const balanceSummary = `${trialSummary} • Subscription credits ${subscriptionCredits} • Purchased credits ${creditBalance}`;
  const rewardedSummary =
    rewardedGrantCount > 0
      ? ` Rewarded grants used: ${rewardedGrantCount}.`
      : "";

  return `${accessMessage} ${balanceSummary}.${rewardedSummary}`;
}

export function resolvePremiumAccountSummary(input: PremiumAccountSummaryInput): PremiumAccountSummary {
  const hasPremiumSignal = input.planTier === "pro" || input.isPremium;
  const status = resolvePremiumAccountStatus(input);
  const primaryAction = resolvePrimaryAction(status, hasPremiumSignal);
  const premiumExpiry = formatPremiumExpiry(input.premiumExpiresAt);
  const trialWindow = resolveTrialWindow({
    isPremium: input.isPremium,
    trialGenerationsRemaining: input.trialGenerationsRemaining,
    premiumExpiresAt: input.premiumExpiresAt,
  });

  if (status === "premium") {
    if (trialWindow.isActive) {
      const trialExpiry = formatPremiumExpiry(trialWindow.endsAt);
      const dayLabel = trialWindow.daysRemaining === 1 ? "day" : "days";
      const trialDetail = trialExpiry
        ? `Your Pro trial ends on ${trialExpiry}.` +
          (trialWindow.daysRemaining > 0 ? ` (${trialWindow.daysRemaining} ${dayLabel} left)` : "")
        : "Your Pro trial is currently active.";
      return {
        status,
        statusLabel: "Trial active",
        statusDetail: trialDetail,
        entitlementDetail: resolveEntitlementDetail(input),
        primaryAction,
        primaryActionLabel: "Manage Subscription",
        showManageAction: false,
      };
    }

    return {
      status,
      statusLabel: "Premium active",
      statusDetail: premiumExpiry
        ? `Your subscription is active through ${premiumExpiry}.`
        : "Your subscription is currently active.",
      entitlementDetail: resolveEntitlementDetail(input),
      primaryAction,
      primaryActionLabel: "Manage Subscription",
      showManageAction: false,
    };
  }

  if (status === "free") {
    return {
      status,
      statusLabel: "Free plan",
      statusDetail: "Upgrade to Premium for ad-free playback, downloads, and premium voices.",
      entitlementDetail: resolveEntitlementDetail(input),
      primaryAction,
      primaryActionLabel: "Upgrade to Premium",
      showManageAction: false,
    };
  }

  if (status === "pending") {
    const isManagePrimary = primaryAction === "manage";
    return {
      status,
      statusLabel: "Premium status pending",
      statusDetail: isManagePrimary
        ? "We detected premium plan signals, but entitlement confirmation is still syncing."
        : "We're still verifying your latest entitlement update.",
      entitlementDetail: resolveEntitlementDetail(input),
      primaryAction,
      primaryActionLabel: isManagePrimary ? "Manage Subscription" : "View Premium Plans",
      showManageAction: !isManagePrimary,
    };
  }

  return {
    status: "unknown",
    statusLabel: "Plan status unavailable",
    statusDetail: "We couldn't verify premium entitlement yet. You can view plans or manage an existing subscription.",
    entitlementDetail: resolveEntitlementDetail(input),
    primaryAction: "purchase",
    primaryActionLabel: "View Premium Plans",
    showManageAction: true,
  };
}

function extractEntitlementSnapshot(record: Record<string, unknown>): EntitlementSnapshot {
  const subscriptionCreditsCandidate = record.subscriptionCredits ?? record.subscription_credits;
  const trialRemainingCandidate = record.trialRemaining ?? record.trial_remaining;
  const proGenerationsRemainingCandidate =
    record.proGenerationsRemaining ?? record.pro_generations_remaining ?? subscriptionCreditsCandidate;
  const proGenerationsUsedCandidate = record.proGenerationsUsed ?? record.pro_generations_used;
  const proGenerationsCapCandidate = record.proGenerationsCap ?? record.pro_generations_cap;
  const rewardedGrantCountCandidate = record.rewardedGrantCount ?? record.rewarded_grant_count;
  const isPremiumCandidate = record.isPremium ?? record.is_premium;
  const premiumExpiresAtCandidate = record.premiumExpiresAt ?? record.premium_expires_at;
  const proGenerationsCap = Math.max(parseNonNegativeNumber(proGenerationsCapCandidate, PRO_GENERATIONS_CAP), PRO_GENERATIONS_CAP);
  const proGenerationsRemaining = Math.min(parseNonNegativeNumber(proGenerationsRemainingCandidate), proGenerationsCap);
  const parsedProGenerationsUsed = parseFiniteNumber(proGenerationsUsedCandidate);
  const proGenerationsUsed =
    parsedProGenerationsUsed === null
      ? proGenerationsRemaining > 0
        ? Math.max(proGenerationsCap - proGenerationsRemaining, 0)
        : 0
      : Math.min(Math.max(parsedProGenerationsUsed, 0), proGenerationsCap);

  return {
    subscriptionCredits: parseNonNegativeNumber(subscriptionCreditsCandidate),
    trialRemaining: parseNonNegativeNumber(trialRemainingCandidate),
    proGenerationsRemaining,
    proGenerationsUsed,
    proGenerationsCap,
    rewardedGrantCount: parseNonNegativeNumber(rewardedGrantCountCandidate),
    isPremium: parseBoolean(isPremiumCandidate),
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

function parsePrerollDecisionReason(value: unknown): PrerollDecisionReason | null {
  if (
    value === "eligible" ||
    value === "feature_disabled" ||
    value === "pro_entitlement" ||
    value === "initial_grace_period" ||
    value === "signup_grace_period" ||
    value === "frequency_capped" ||
    value === "cooldown_active" ||
    value === "daily_cap_reached" ||
    value === "ad_system_unavailable"
  ) {
    return value;
  }

  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object";
}

function parsePlaybackAdCreative(value: unknown): PlaybackAdDecisionResponse["ad"] | null {
  if (value === null || typeof value === "undefined") {
    return null;
  }

  if (!isRecord(value)) {
    return null;
  }

  const adId = parseRequiredString(value.adId ?? value.ad_id);
  const audioUrl = parseRequiredString(value.audioUrl ?? value.audio_url);
  const audioMimeType = parseRequiredString(value.audioMimeType ?? value.audio_mime_type);
  const durationSeconds = parseFiniteNumber(value.durationSeconds ?? value.duration_seconds);
  const providerCandidate = value.provider;
  const provider =
    providerCandidate === "admob_test" || providerCandidate === "house"
      ? providerCandidate
      : null;

  if (!adId || !audioUrl || !audioMimeType || durationSeconds === null || durationSeconds <= 0 || !provider) {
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

function parsePlaybackAdPolicy(value: unknown): PlaybackAdDecisionResponse["policy"] | null {
  if (!isRecord(value)) {
    return null;
  }

  const cooldownSeconds = parseFiniteNumber(value.cooldownSeconds ?? value.cooldown_seconds);
  const frequencyCap = parseFiniteNumber(value.frequencyCap ?? value.frequency_cap);
  const dailyCap = parseFiniteNumber(value.dailyCap ?? value.daily_cap);
  const timeoutMs = parseFiniteNumber(value.timeoutMs ?? value.timeout_ms);

  if (cooldownSeconds === null || frequencyCap === null || dailyCap === null || timeoutMs === null) {
    return null;
  }

  return {
    cooldownSeconds: Math.max(cooldownSeconds, 0),
    frequencyCap: Math.max(frequencyCap, 1),
    dailyCap: Math.max(dailyCap, 1),
    timeoutMs: Math.max(timeoutMs, 1),
  };
}

function parsePlaybackAdDecisionResponse(payload: unknown): PlaybackAdDecisionResponse | null {
  if (!isRecord(payload)) {
    return null;
  }

  const requestId = parseRequiredString(payload.requestId ?? payload.request_id);
  const shouldPlayPreroll = payload.shouldPlayPreroll ?? payload.should_play_preroll;
  const reason = parsePrerollDecisionReason(payload.reason);
  const policy = parsePlaybackAdPolicy(payload.policy);
  const ad = parsePlaybackAdCreative(payload.ad);
  const adPayload = payload.ad;

  if (!requestId || typeof shouldPlayPreroll !== "boolean" || !reason || !policy) {
    return null;
  }

  if (adPayload !== null && typeof adPayload !== "undefined" && ad === null) {
    return null;
  }

  return {
    requestId,
    shouldPlayPreroll,
    reason,
    ad,
    policy,
  };
}

function parseUsageQuota(value: unknown): PlaybackAdEventResponse["quota"] | null {
  if (!isRecord(value)) {
    return null;
  }

  const charsUsedToday = parseFiniteNumber(value.charsUsedToday ?? value.chars_used_today);
  const baseCharLimit = parseFiniteNumber(value.baseCharLimit ?? value.base_char_limit ?? value.charLimit ?? value.char_limit);
  const adRewardChars = parseFiniteNumber(value.adRewardChars ?? value.ad_reward_chars);
  const totalBudgetChars = parseFiniteNumber(value.totalBudgetChars ?? value.total_budget_chars ?? value.totalBudget ?? value.total_budget);
  const remainingChars = parseFiniteNumber(value.remainingChars ?? value.remaining_chars ?? value.remaining);
  const resetAt = parseOptionalIsoTimestamp(value.resetAt ?? value.reset_at);

  if (
    charsUsedToday === null ||
    baseCharLimit === null ||
    adRewardChars === null ||
    totalBudgetChars === null ||
    remainingChars === null ||
    resetAt === null
  ) {
    return null;
  }

  return {
    charsUsedToday,
    baseCharLimit,
    adRewardChars,
    totalBudgetChars,
    remainingChars,
    resetAt,
  };
}

function parsePlaybackAdEventResponse(payload: unknown): PlaybackAdEventResponse | null {
  if (!isRecord(payload)) {
    return null;
  }

  const requestId = parseRequiredString(payload.requestId ?? payload.request_id);
  if (!requestId || typeof payload.accepted !== "boolean") {
    return null;
  }

  const normalized: PlaybackAdEventResponse = {
    requestId,
    accepted: payload.accepted,
  };

  const rewardApplied = payload.rewardApplied ?? payload.reward_applied;
  if (typeof rewardApplied === "boolean") {
    normalized.rewardApplied = rewardApplied;
  }

  if (typeof payload.quota !== "undefined" && payload.quota !== null) {
    const quota = parseUsageQuota(payload.quota);
    if (!quota) {
      return null;
    }
    normalized.quota = quota;
  }

  return normalized;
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
  const proGenerationsRemainingCandidate =
    entitlementRecord.proGenerationsRemaining ?? entitlementRecord.pro_generations_remaining;
  const proGenerationsUsedCandidate = entitlementRecord.proGenerationsUsed ?? entitlementRecord.pro_generations_used;
  const proGenerationsCapCandidate = entitlementRecord.proGenerationsCap ?? entitlementRecord.pro_generations_cap;
  const rewardedGrantCountCandidate = entitlementRecord.rewardedGrantCount ?? entitlementRecord.rewarded_grant_count;
  const premiumRequiredCandidate = entitlementRecord.premiumRequired ?? entitlementRecord.premium_required;
  const requiredCredits = parseFiniteNumber(requiredCreditsCandidate);
  const subscriptionCredits = parseFiniteNumber(subscriptionCreditsCandidate);
  const trialRemaining = parseFiniteNumber(trialRemainingCandidate);
  const proGenerationsRemaining = parseFiniteNumber(proGenerationsRemainingCandidate);
  const proGenerationsUsed = parseFiniteNumber(proGenerationsUsedCandidate);
  const proGenerationsCap = parseFiniteNumber(proGenerationsCapCandidate);
  const rewardedGrantCount = parseFiniteNumber(rewardedGrantCountCandidate);

  return {
    reason,
    ...(requiredCredits !== null ? { requiredCredits } : {}),
    ...(subscriptionCredits !== null ? { subscriptionCredits } : {}),
    ...(trialRemaining !== null ? { trialRemaining } : {}),
    ...(proGenerationsRemaining !== null ? { proGenerationsRemaining } : {}),
    ...(proGenerationsUsed !== null ? { proGenerationsUsed } : {}),
    ...(proGenerationsCap !== null ? { proGenerationsCap } : {}),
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
  showPlaybackVideoAd(): Promise<PlaybackVideoAdOutcome>;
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

    const normalized = parsePlaybackAdDecisionResponse(data);
    if (!normalized) {
      return {
        data: null,
        error: mapProblem(
          500,
          "Playback ad decision invalid",
          "The playback ad decision endpoint returned an unexpected payload.",
          "urn:parsecast:problems:playback-ad-decision-invalid-response"
        ),
      };
    }

    return { data: normalized, error: null };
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

    const normalized = parsePlaybackAdEventResponse(data);
    if (!normalized) {
      return {
        data: null,
        error: mapProblem(
          500,
          "Playback analytics invalid",
          "The playback analytics endpoint returned an unexpected payload.",
          "urn:parsecast:problems:playback-ad-event-invalid-response"
        ),
      };
    }

    return { data: normalized, error: null };
  }

  async showPlaybackVideoAd(): Promise<PlaybackVideoAdOutcome> {
    return showPlaybackVideoAd();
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
