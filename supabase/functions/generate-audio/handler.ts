import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { requireAnonymousDeviceId, requireAuthContext, type AuthContext } from "../_shared/auth.ts";
import { getConfigValue } from "../_shared/config.ts";
import { handleCors, json, problem, type ProblemDetails } from "../_shared/http.ts";
import {
  createRequestLogger,
  elapsedMs,
  errorToLog,
  sanitizeHeaders,
  sanitizeUrl,
  type RequestLogger,
} from "../_shared/log.ts";
import { normalizeRedditUrl, type NormalizedRedditUrl } from "../_shared/reddit-url.ts";
import { looksLikeRedditShareToken, resolveRedditShareUrlToCanonicalPostUrl } from "../_shared/reddit-share.ts";
import {
  ALLOWED_GEMINI_TEXT_MODELS,
  ALLOWED_GEMINI_TTS_MODELS,
  DEFAULT_GEMINI_TEXT_MODEL,
  DEFAULT_GEMINI_TTS_MODEL,
  resolveGeminiTextModel,
  resolveGeminiTtsModel,
} from "../_shared/gemini-models.ts";
import {
  callGeminiAudio,
  callGeminiTranscript,
  callGeminiTranscriptSafetyAssessment,
  GeminiNsfwBlockedError,
  type GeminiSpeakerVoiceConfig,
  type GeminiTranscriptSafetyAssessment,
} from "../_shared/gemini.ts";
import {
  callLemonfoxAudio,
  LemonfoxApiError,
  getLemonfoxVoiceIds,
  validateLemonfoxVoiceId,
} from "../_shared/lemonfox.ts";
import {
  describeEntitlementRefundResult,
  refundConsumedEntitlement,
  type EntitlementRefundReason,
} from "../_shared/entitlement-refund.ts";
import {
  GenerationEngine,
  GenerationEngineError,
  type GenerationEntitlementAllowed,
  type GenerationEntitlementDenied,
} from "../_shared/generation-engine.ts";
import { z } from "npm:zod@3.24.1";

interface GenerateAudioRequest {
  reddit?: {
    canonicalUrl: string;
    title: string;
    body: string;
    author?: string;
    subreddit?: string;
    sourcePostId?: string;
    mediaHints?: {
      mediaType?: "self" | "image" | "video" | "link" | "gallery" | "unknown";
      hasMedia?: boolean;
      hasImage?: boolean;
      hasVideo?: boolean;
      isNsfw?: boolean;
      domain?: string;
      outboundUrl?: string;
    };
  };
  voiceId?: string;
  mode?: "narration" | "podcast";
  podcastHostVoiceId?: string;
  podcastGuestVoiceId?: string;
  requestId?: string;
}

interface ValidatedRedditPayload {
  canonicalUrl: string;
  title: string;
  body: string;
  author: string;
  subreddit: string;
  sourcePostId: string | null;
  mediaHints: {
    mediaType: "self" | "image" | "video" | "link" | "gallery" | "unknown";
    hasMedia: boolean;
    hasImage: boolean;
    hasVideo: boolean;
    isNsfw: boolean;
    domain: string | null;
    outboundUrl: string | null;
  };
}

type EntitlementSource = "subscription_credit" | "trial" | "credit" | "rewarded_ad";
type EntitlementDenyReason = "no_trial" | "no_credits" | "not_premium" | "device_trial_exhausted";
type EntitlementProblemReason = "no_trial" | "no_credits" | "not_premium";

interface EntitlementAllowedResponse {
  allowed: true;
  source: EntitlementSource;
  required_credits: 1 | 2;
  subscription_credits: number;
  trial_remaining: number;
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
  credit_balance: number;
  is_premium: boolean;
  premium_expires_at: string | null;
}

type EntitlementCheckResponse = EntitlementAllowedResponse | EntitlementDeniedResponse;

interface UsageQuotaSnapshot {
  charsUsedToday: number;
  baseCharLimit: number;
  adRewardChars: number;
  totalBudgetChars: number;
  remainingChars: number;
  resetAt: string;
}

interface UsageQuotaCounterRow {
  chars_used_today?: number;
  char_limit?: number;
  daily_chars_used?: number;
  daily_char_limit?: number;
  ad_reward_chars?: number;
  total_budget?: number;
  remaining?: number;
  reset_at?: string;
  last_reset_at?: string;
}

type CacheProvenance =
  | "exact_voice_hit"
  | "fallback_voice_hit"
  | "variant_generated"
  | "canonical_generated"
  | "archive_miss_regenerated";

type CacheHitRefundReason = EntitlementRefundReason | "entitlement_source_invalid" | "refund_failed";
type CacheHitLibraryAddReason = "saved" | "anonymous" | "save_failed";

interface CacheHitRefundResolution {
  attempted: boolean;
  refunded: boolean;
  reason: CacheHitRefundReason;
  message: string;
}

interface CacheHitLibraryAddResolution {
  attempted: boolean;
  addedToLibrary: boolean;
  reason: CacheHitLibraryAddReason;
  message: string;
}

interface CacheHitResolutionMetadata {
  detail: string;
  refund: CacheHitRefundResolution;
  libraryAdd: CacheHitLibraryAddResolution;
}

interface EpisodeSuccessResponse {
  success: true;
  cache: "hit" | "miss";
  resolvedReddit: {
    canonicalUrl: string;
    redditUrlHash: string;
  };
  episode: {
    id: string;
    title: string;
    subreddit: string;
    audioUrl: string;
    audioMimeType: string;
    durationSeconds: number | null;
    voiceId: string;
    generationMode: "narration" | "podcast";
    podcastHostVoiceId: string | null;
    podcastGuestVoiceId: string | null;
    generationModel: string;
    generationPromptVersion: string;
    createdAt: string;
  };
  usage: {
    charsUsedToday: number;
    baseCharLimit: number;
    adRewardChars: number;
    totalBudgetChars: number;
    remainingChars: number;
    resetAt: string;
  };
  cachePolicy: {
    mode: "return_cached_any_voice" | "match_requested_voice" | "prefer_requested_voice_with_budget_guard";
    requestedVoiceId: string;
    selectedVoiceId: string;
    voiceOverriddenByCache: boolean;
  };
  cacheProvenance: {
    result: CacheProvenance;
    requestedVoiceId: string;
    selectedVoiceId: string;
    hadExistingStory: boolean;
    storageBucket: string;
    storagePath: string | null;
  };
  cacheHit?: CacheHitResolutionMetadata;
}

interface EpisodeRecord {
  id: string;
  reddit_url: string;
  reddit_url_hash: string;
  subreddit: string;
  title: string;
  source_post_id: string | null;
  source_author: string | null;
  audio_url: string;
  audio_mime_type: string;
  duration_seconds: number | null;
  voice_id: string;
  generation_mode: "narration" | "podcast";
  podcast_host_voice_id: string | null;
  podcast_guest_voice_id: string | null;
  generation_model: string;
  generation_prompt_version: string;
  content_fingerprint: string | null;
  storage_bucket: string;
  storage_path: string | null;
  cache_provenance: CacheProvenance;
  variant_generation_reason: string | null;
  cache_hit_count: number;
  last_accessed_at: string;
  last_cache_hit_at: string | null;
  contains_swearing?: boolean | null;
  contains_nsfw?: boolean | null;
  created_at: string;
}

interface EnginePersistedEpisode {
  episode: EpisodeRecord;
  generationStorageBucket: string;
  generationStoragePath: string;
  generationProvenance: CacheProvenance;
  generationStartedAt: number;
  recoveredFromHashCollision: boolean;
}

interface EngineQuotaCommitResult {
  cacheResult: "hit" | "miss";
  selectedVoiceId: string;
  voiceOverriddenByCache: boolean;
  storageBucket: string;
  storagePath: string | null;
  cacheProvenance: CacheProvenance;
  latencyMs: number;
  cacheHitRefund?: CacheHitRefundResolution;
  cacheHitLibraryAdd?: CacheHitLibraryAddResolution;
}

class GenerateAudioResponseError extends Error {
  readonly response: Response;

  constructor(response: Response) {
    super(`GenerateAudioResponseError:${response.status}`);
    this.name = "GenerateAudioResponseError";
    this.response = response;
  }
}

interface CacheSelectionState {
  cacheMode: "return_cached_any_voice" | "match_requested_voice" | "prefer_requested_voice_with_budget_guard";
  cacheCandidates: EpisodeRecord[];
  selectedCachedEpisode: EpisodeRecord | null;
  hasAnyCache: boolean;
  cacheHit: boolean;
  selectedVoiceId: string;
  voiceOverriddenByCache: boolean;
  shouldGenerateRequestedVariant: boolean;
  variantGenerationReason: string | null;
  archiveMissRegeneration: boolean;
}

function toEpisodeSummaryRecord(params: {
  canonicalUrl: string;
  redditUrlHash: string;
  subreddit: string;
  title: string;
  sourcePostId: string | null;
  sourceAuthor: string | null;
  audioUrl: string;
  audioMimeType: string;
  durationSeconds: number | null;
  voiceId: string;
  generationMode: "narration" | "podcast";
  podcastHostVoiceId: string | null;
  podcastGuestVoiceId: string | null;
  generationModel: string;
  generationPromptVersion: string;
  contentFingerprint: string | null;
  storageBucket: string;
  storagePath: string | null;
  cacheProvenance: CacheProvenance;
  variantGenerationReason: string | null;
  cacheHitCount: number;
  lastAccessedAt: string;
  lastCacheHitAt: string | null;
  createdAt: string;
  id: string;
}): EpisodeRecord {
  return {
    id: params.id,
    reddit_url: params.canonicalUrl,
    reddit_url_hash: params.redditUrlHash,
    subreddit: params.subreddit,
    title: params.title,
    source_post_id: params.sourcePostId,
    source_author: params.sourceAuthor,
    audio_url: params.audioUrl,
    audio_mime_type: params.audioMimeType,
    duration_seconds: params.durationSeconds,
    voice_id: params.voiceId,
    generation_mode: params.generationMode,
    podcast_host_voice_id: params.podcastHostVoiceId,
    podcast_guest_voice_id: params.podcastGuestVoiceId,
    generation_model: params.generationModel,
    generation_prompt_version: params.generationPromptVersion,
    content_fingerprint: params.contentFingerprint,
    storage_bucket: params.storageBucket,
    storage_path: params.storagePath,
    cache_provenance: params.cacheProvenance,
    variant_generation_reason: params.variantGenerationReason,
    cache_hit_count: params.cacheHitCount,
    last_accessed_at: params.lastAccessedAt,
    last_cache_hit_at: params.lastCacheHitAt,
    created_at: params.createdAt,
  };
}

function buildSuccessResponse(params: {
  cache: "hit" | "miss";
  canonicalUrl: string;
  redditUrlHash: string;
  episode: EpisodeRecord;
  usage: {
    charsUsedToday: number;
    baseCharLimit: number;
    adRewardChars: number;
    totalBudgetChars: number;
    remainingChars: number;
    resetAt: string;
  };
  cachePolicy: {
    mode: "return_cached_any_voice" | "match_requested_voice" | "prefer_requested_voice_with_budget_guard";
    requestedVoiceId: string;
    selectedVoiceId: string;
    voiceOverriddenByCache: boolean;
  };
  cacheProvenance: {
    result: CacheProvenance;
    requestedVoiceId: string;
    selectedVoiceId: string;
    hadExistingStory: boolean;
    storageBucket: string;
    storagePath: string | null;
  };
  cacheHit?: CacheHitResolutionMetadata;
}): EpisodeSuccessResponse {
  return {
    success: true,
    cache: params.cache,
    resolvedReddit: {
      canonicalUrl: params.canonicalUrl,
      redditUrlHash: params.redditUrlHash,
    },
    episode: {
      id: params.episode.id,
      title: params.episode.title,
      subreddit: params.episode.subreddit,
      audioUrl: params.episode.audio_url,
      audioMimeType: params.episode.audio_mime_type,
      durationSeconds: params.episode.duration_seconds,
      voiceId: params.episode.voice_id,
      generationMode: params.episode.generation_mode ?? "narration",
      podcastHostVoiceId: params.episode.podcast_host_voice_id ?? null,
      podcastGuestVoiceId: params.episode.podcast_guest_voice_id ?? null,
      generationModel: params.episode.generation_model,
      generationPromptVersion: params.episode.generation_prompt_version,
      createdAt: params.episode.created_at,
    },
    usage: params.usage,
    cachePolicy: params.cachePolicy,
    cacheProvenance: params.cacheProvenance,
    ...(params.cacheHit
      ? {
          cacheHit: params.cacheHit,
        }
      : {}),
  };
}

const FUNCTION_NAME = "generate-audio";
const PROMPT_VERSION = "v3-lemonfox-cleanup";
const PODCAST_PROMPT_VERSION = "v3-podcast";
const GEMINI_VOICE_IDS = ["Puck", "Kore", "Iapetus", "Sulafat", "Umbriel", "Laomedeia", "Leda", "Pulcherrima", "Zephyr"] as const;
type GeminiVoiceId = (typeof GEMINI_VOICE_IDS)[number];
const GEMINI_VOICE_ID_SET = new Set<string>(GEMINI_VOICE_IDS);
const GEMINI_VOICE_ID_LIST = GEMINI_VOICE_IDS.join(", ");
const DEFAULT_GEMINI_VOICE: GeminiVoiceId = "Puck";
const DEFAULT_STORAGE_BUCKET = "audio_cache";
const STORAGE_PATH_PREFIX = "hot";
const REDDIT_SHARE_RESOLUTION_ERROR_DETAIL =
  "Could not resolve this Reddit share link. Open the post in Reddit, copy the full /comments/... URL, and try again.";

function normalizeGeminiVoiceId(value: string | null | undefined): GeminiVoiceId | null {
  if (!value) {
    return null;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  return GEMINI_VOICE_ID_SET.has(trimmed) ? (trimmed as GeminiVoiceId) : null;
}

function getSupportedVoicesForMode(mode: "narration" | "podcast"): string {
  if (mode === "narration") {
    return Array.from(getLemonfoxVoiceIds()).join(", ");
  } else {
    return GEMINI_VOICE_ID_LIST;
  }
}
const ENTITLEMENT_CHECK_TIMEOUT_MS = 8000;

function normalizeUsageQuotaSnapshot(row: UsageQuotaCounterRow | null): UsageQuotaSnapshot | null {
  if (!row) {
    return null;
  }

  const charsUsedToday =
    typeof row.chars_used_today === "number"
      ? Math.max(row.chars_used_today, 0)
      : typeof row.daily_chars_used === "number"
        ? Math.max(row.daily_chars_used, 0)
        : null;
  const baseCharLimit =
    typeof row.char_limit === "number"
      ? Math.max(row.char_limit, 0)
      : typeof row.daily_char_limit === "number"
        ? Math.max(row.daily_char_limit, 0)
        : null;
  const adRewardChars = typeof row.ad_reward_chars === "number" ? Math.max(row.ad_reward_chars, 0) : 0;
  const totalBudgetChars =
    typeof row.total_budget === "number"
      ? Math.max(row.total_budget, 0)
      : baseCharLimit !== null
        ? Math.max(baseCharLimit + adRewardChars, 0)
        : null;
  const remainingChars =
    typeof row.remaining === "number"
      ? Math.max(row.remaining, 0)
      : totalBudgetChars !== null && charsUsedToday !== null
        ? Math.max(totalBudgetChars - charsUsedToday, 0)
        : null;
  const resetAtRaw = row.reset_at ?? row.last_reset_at;

  if (
    charsUsedToday === null ||
    baseCharLimit === null ||
    totalBudgetChars === null ||
    remainingChars === null ||
    typeof resetAtRaw !== "string"
  ) {
    return null;
  }

  let resetAt = resetAtRaw;
  if (typeof row.reset_at !== "string") {
    const resetAtMs = Date.parse(resetAtRaw);
    resetAt = Number.isFinite(resetAtMs)
      ? new Date(resetAtMs + (24 * 60 * 60 * 1000)).toISOString()
      : new Date().toISOString();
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

function buildFallbackUsageQuotaSnapshot(): UsageQuotaSnapshot {
  return {
    charsUsedToday: 0,
    baseCharLimit: 0,
    adRewardChars: 0,
    totalBudgetChars: 0,
    remainingChars: 0,
    resetAt: new Date().toISOString(),
  };
}

function resolveRequiredCredits(_generationMode: "narration" | "podcast"): 1 | 2 {
  return 1;
}

function parseEntitlementSource(value: string): EntitlementSource | null {
  if (value === "subscription_credit" || value === "trial" || value === "credit" || value === "rewarded_ad") {
    return value;
  }

  return null;
}

async function ensureCacheHitEpisodeInLibrary(params: {
  authContext: AuthContext;
  episodeId: string;
  logger: RequestLogger;
  logEvent: string;
}): Promise<CacheHitLibraryAddResolution> {
  if (params.authContext.isAnonymous) {
    return {
      attempted: false,
      addedToLibrary: false,
      reason: "anonymous",
      message: "Sign in to automatically save cache-hit episodes.",
    };
  }

  const { error: libraryUpsertError } = await params.authContext.serviceClient.from("user_library").upsert(
    {
      user_id: params.authContext.userId,
      episode_id: params.episodeId,
    },
    {
      onConflict: "user_id,episode_id",
    }
  );

  if (libraryUpsertError) {
    params.logger.warn(params.logEvent, {
      episodeId: params.episodeId,
      errorMessage: libraryUpsertError.message,
      errorCode: libraryUpsertError.code ?? null,
      errorDetails: libraryUpsertError.details ?? null,
      errorHint: libraryUpsertError.hint ?? null,
    });
    return {
      attempted: true,
      addedToLibrary: false,
      reason: "save_failed",
      message: "We reused the cached episode, but couldn’t auto-save it to your library.",
    };
  }

  return {
    attempted: true,
    addedToLibrary: true,
    reason: "saved",
    message: "Episode saved to your library.",
  };
}

async function resolveCacheHitRefund(params: {
  authContext: AuthContext;
  canonicalRequestId: string;
  source: EntitlementSource | null;
  requiredCredits: number;
  logger: RequestLogger;
  logEvent: string;
}): Promise<CacheHitRefundResolution> {
  if (!params.source) {
    params.logger.warn(`${params.logEvent}-source-invalid`, {
      canonicalRequestId: params.canonicalRequestId,
      requiredCredits: params.requiredCredits,
    });
    return {
      attempted: false,
      refunded: false,
      reason: "entitlement_source_invalid",
      message: "No credit was consumed for this cache hit.",
    };
  }

  try {
    const refundResult = await refundConsumedEntitlement({
      authContext: params.authContext,
      canonicalRequestId: params.canonicalRequestId,
      source: params.source,
      requiredCredits: params.requiredCredits,
      logger: params.logger,
    });
    return {
      attempted: true,
      refunded: refundResult.refunded,
      reason: refundResult.reason,
      message: describeEntitlementRefundResult(refundResult),
    };
  } catch (error) {
    params.logger.error(params.logEvent, {
      canonicalRequestId: params.canonicalRequestId,
      source: params.source,
      requiredCredits: params.requiredCredits,
      error: errorToLog(error),
    });
    return {
      attempted: true,
      refunded: false,
      reason: "refund_failed",
      message: "Cache hit served, but we couldn’t confirm a credit refund.",
    };
  }
}

function buildCacheHitDetail(params: {
  refund: CacheHitRefundResolution;
  libraryAdd: CacheHitLibraryAddResolution;
}): string {
  return `Cached episode reused. ${params.refund.message} ${params.libraryAdd.message}`;
}

function toEntitlementProblemReason(reason: EntitlementDenyReason): EntitlementProblemReason {
  if (reason === "not_premium") {
    return "not_premium";
  }

  if (reason === "no_credits") {
    return "no_credits";
  }

  return "no_trial";
}

function toGenerationEntitlementAllowed(value: EntitlementAllowedResponse): GenerationEntitlementAllowed {
  return {
    allowed: true,
    source: value.source,
    requiredCredits: value.required_credits,
    isPremium: value.is_premium,
    trialRemaining: value.trial_remaining,
    creditBalance: value.credit_balance,
    subscriptionCredits: value.subscription_credits,
  };
}

function toGenerationEntitlementDenied(value: EntitlementDeniedResponse): GenerationEntitlementDenied {
  return {
    allowed: false,
    reason: value.reason,
    requiredCredits: value.required_credits,
    isPremium: value.is_premium,
    trialRemaining: value.trial_remaining,
    creditBalance: value.credit_balance,
    subscriptionCredits: value.subscription_credits,
  };
}

function toEntitlementDeniedResponseFromEngine(value: GenerationEntitlementDenied): EntitlementDeniedResponse {
  const reason =
    value.reason === "no_trial" ||
    value.reason === "no_credits" ||
    value.reason === "not_premium" ||
    value.reason === "device_trial_exhausted"
      ? value.reason
      : "no_credits";

  const requiredCredits = value.requiredCredits === 2 ? 2 : 1;

  return {
    allowed: false,
    reason,
    required_credits: requiredCredits,
    subscription_credits: value.subscriptionCredits,
    trial_remaining: value.trialRemaining,
    credit_balance: value.creditBalance,
    is_premium: value.isPremium,
    premium_expires_at: null,
  };
}

function createSyntheticCacheHitEntitlement(requiredCredits: 1 | 2): GenerationEntitlementAllowed {
  return {
    allowed: true,
    source: "trial",
    requiredCredits,
    isPremium: false,
    trialRemaining: 0,
    creditBalance: 0,
    subscriptionCredits: 0,
  };
}

function normalizeEntitlementCheckResponse(payload: unknown): EntitlementCheckResponse | null {
  if (!isRecord(payload) || typeof payload.allowed !== "boolean") {
    return null;
  }

  const requiredCreditsRaw = payload.required_credits;
  const requiredCredits = requiredCreditsRaw === 1 || requiredCreditsRaw === 2 ? requiredCreditsRaw : null;
  const subscriptionCredits = typeof payload.subscription_credits === "number" ? payload.subscription_credits : null;
  const trialRemaining = typeof payload.trial_remaining === "number" ? payload.trial_remaining : null;
  const creditBalance = typeof payload.credit_balance === "number" ? payload.credit_balance : null;
  const isPremium = typeof payload.is_premium === "boolean" ? payload.is_premium : null;
  const premiumExpiresAtRaw = payload.premium_expires_at;
  const hasPremiumExpiresAt = typeof premiumExpiresAtRaw === "string" || premiumExpiresAtRaw === null;
  const premiumExpiresAt: string | null = hasPremiumExpiresAt ? (premiumExpiresAtRaw as string | null) : null;

  if (
    requiredCredits === null ||
    subscriptionCredits === null ||
    trialRemaining === null ||
    creditBalance === null ||
    isPremium === null ||
    !hasPremiumExpiresAt
  ) {
    return null;
  }

  if (payload.allowed) {
    const source = payload.source;
    if (source !== "subscription_credit" && source !== "trial" && source !== "credit" && source !== "rewarded_ad") {
      return null;
    }

    return {
      allowed: true,
      source,
      required_credits: requiredCredits,
      subscription_credits: subscriptionCredits,
      trial_remaining: trialRemaining,
      credit_balance: creditBalance,
      is_premium: isPremium,
      premium_expires_at: premiumExpiresAt,
    };
  }

  const reason = payload.reason;
  if (reason !== "no_trial" && reason !== "no_credits" && reason !== "not_premium" && reason !== "device_trial_exhausted") {
    return null;
  }

  return {
    allowed: false,
    reason,
    required_credits: requiredCredits,
    subscription_credits: subscriptionCredits,
    trial_remaining: trialRemaining,
    credit_balance: creditBalance,
    is_premium: isPremium,
    premium_expires_at: premiumExpiresAt,
  };
}

function isProblemPayload(payload: unknown): payload is ProblemDetails {
  if (!isRecord(payload)) {
    return false;
  }

  return (
    typeof payload.type === "string" &&
    typeof payload.title === "string" &&
    typeof payload.status === "number"
  );
}

interface EntitlementDeniedProblemDetails extends ProblemDetails {
  code: "entitlement-denied";
  reason: EntitlementProblemReason;
  raw_reason: EntitlementDenyReason;
  required_credits: 1 | 2;
  trial_remaining: number;
  credit_balance: number;
  subscription_credits: number;
  premium_required: boolean;
}

function createEntitlementDeniedResponse(
  denied: EntitlementDeniedResponse,
  requestId: string,
  request: Request
): Response {
  const reason = toEntitlementProblemReason(denied.reason);
  const premiumRequired = reason === "not_premium";

  const detail =
    reason === "not_premium"
      ? "Premium access is required for this generation request."
      : reason === "no_credits"
        ? "You do not have enough generation credits."
        : "Your free generation entitlement has been exhausted.";

  const payload: EntitlementDeniedProblemDetails = {
    type: "urn:parsecast:problems:entitlement-denied",
    title: "Entitlement required",
    status: 402,
    detail,
    instance: `urn:parsecast:req:${requestId}`,
    code: "entitlement-denied",
    reason,
    raw_reason: denied.reason,
    required_credits: denied.required_credits,
    trial_remaining: denied.trial_remaining,
    credit_balance: denied.credit_balance,
    subscription_credits: denied.subscription_credits,
    premium_required: premiumRequired,
  };

  return problem(payload, request);
}

async function checkGenerationEntitlement(params: {
  request: Request;
  requestId: string;
  canonicalRequestId: string;
  requiredCredits: 1 | 2;
  authContext: AuthContext;
  logger: RequestLogger;
}): Promise<
  | { allowed: true; value: EntitlementAllowedResponse }
  | { allowed: false; response: Response; denied: EntitlementDeniedResponse | null }
> {
  const authorizationHeader = params.request.headers.get("authorization");
  if (!authorizationHeader) {
    return {
      allowed: false,
      denied: null,
      response: problem(
        {
          type: "urn:parsecast:problems:unauthorized",
          title: "Unauthorized",
          status: 401,
          detail: "Missing Authorization header.",
          instance: `urn:parsecast:req:${params.requestId}`,
        },
        params.request
      ),
    };
  }

  const entitlementRequestBody: {
    required_credits: 1 | 2;
    requestId: string;
    device_id?: string;
  } = {
    required_credits: params.requiredCredits,
    requestId: params.canonicalRequestId,
  };

  if (params.authContext.isAnonymous && params.authContext.anonymousDeviceId) {
    entitlementRequestBody.device_id = params.authContext.anonymousDeviceId;
  }

  let response: Response;
  try {
    response = await fetch(`${params.authContext.env.supabaseUrl}/functions/v1/check-entitlement`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: authorizationHeader,
        ...(params.authContext.anonymousDeviceId
          ? {
              "x-parsecast-anonymous-device-id": params.authContext.anonymousDeviceId,
            }
          : {}),
      },
      body: JSON.stringify(entitlementRequestBody),
      signal: AbortSignal.timeout(ENTITLEMENT_CHECK_TIMEOUT_MS),
    });
  } catch (error) {
    params.logger.error("entitlement-check-request-failed", {
      error: errorToLog(error),
    });
    return {
      allowed: false,
      denied: null,
      response: problem(
        {
          type: "urn:parsecast:problems:entitlement-check-failed",
          title: "Entitlement check failed",
          status: 500,
          detail: error instanceof Error ? error.message : "Could not reach entitlement service.",
          instance: `urn:parsecast:req:${params.requestId}`,
        },
        params.request
      ),
    };
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch (error) {
    params.logger.error("entitlement-check-response-parse-failed", {
      status: response.status,
      error: errorToLog(error),
    });
  }

  if (!response.ok) {
    if (isProblemPayload(payload)) {
      return {
        allowed: false,
        denied: null,
        response: problem(
          {
            ...payload,
            instance: payload.instance ?? `urn:parsecast:req:${params.requestId}`,
          },
          params.request
        ),
      };
    }

    return {
      allowed: false,
      denied: null,
      response: problem(
        {
          type: "urn:parsecast:problems:entitlement-check-failed",
          title: "Entitlement check failed",
          status: 500,
          detail: `check-entitlement returned HTTP ${response.status}.`,
          instance: `urn:parsecast:req:${params.requestId}`,
        },
        params.request
      ),
    };
  }

  const normalized = normalizeEntitlementCheckResponse(payload);
  if (!normalized) {
    params.logger.error("entitlement-check-response-invalid", {
      status: response.status,
    });
    return {
      allowed: false,
      denied: null,
      response: problem(
        {
          type: "urn:parsecast:problems:entitlement-check-failed",
          title: "Entitlement check failed",
          status: 500,
          detail: "check-entitlement returned an invalid payload.",
          instance: `urn:parsecast:req:${params.requestId}`,
        },
        params.request
      ),
    };
  }

  if (!normalized.allowed) {
    params.logger.info("entitlement-denied", {
      reason: normalized.reason,
      requiredCredits: normalized.required_credits,
      subscriptionCredits: normalized.subscription_credits,
      trialRemaining: normalized.trial_remaining,
      creditBalance: normalized.credit_balance,
      isPremium: normalized.is_premium,
    });
    return {
      allowed: false,
      denied: normalized,
      response: createEntitlementDeniedResponse(normalized, params.requestId, params.request),
    };
  }

  params.logger.info("entitlement-allowed", {
    source: normalized.source,
    requiredCredits: normalized.required_credits,
    subscriptionCredits: normalized.subscription_credits,
    trialRemaining: normalized.trial_remaining,
    creditBalance: normalized.credit_balance,
    isPremium: normalized.is_premium,
  });
  return {
    allowed: true,
    value: normalized,
  };
}

async function readUsageQuotaSnapshot(params: {
  authContext: AuthContext;
  request: Request;
  requestId: string;
  logger: RequestLogger;
}): Promise<UsageQuotaSnapshot> {
  const quotaLookupStartedAt = performance.now();
  const fallback = buildFallbackUsageQuotaSnapshot();

  if (params.authContext.isAnonymous) {
    const anonymousDeviceId = requireAnonymousDeviceId(params.authContext, params.request);
    if (anonymousDeviceId instanceof Response) {
      params.logger.warn("usage-quota-anonymous-device-missing");
      return fallback;
    }

    const { data, error } = await params.authContext.serviceClient.rpc<UsageQuotaCounterRow>(
      "get_anonymous_generation_char_quota",
      {
        p_device_id: anonymousDeviceId,
      }
    );

    if (error || !data) {
      params.logger.warn("usage-quota-read-failed", {
        durationMs: elapsedMs(quotaLookupStartedAt),
        isAnonymous: true,
        errorMessage: error?.message ?? "Anonymous quota RPC returned no data.",
        errorCode: error?.code ?? null,
        errorDetails: error?.details ?? null,
        errorHint: error?.hint ?? null,
      });
      return fallback;
    }

    const normalized = normalizeUsageQuotaSnapshot(data[0] ?? null);
    if (!normalized) {
      params.logger.warn("usage-quota-read-empty", {
        durationMs: elapsedMs(quotaLookupStartedAt),
        isAnonymous: true,
      });
      return fallback;
    }

    return normalized;
  }

  const { data, error } = await params.authContext.serviceClient.rpc<UsageQuotaCounterRow>(
    "get_generation_char_quota",
    {
      p_user_id: params.authContext.userId,
    }
  );

  if (error || !data) {
    params.logger.warn("usage-quota-read-failed", {
      durationMs: elapsedMs(quotaLookupStartedAt),
      isAnonymous: false,
      errorMessage: error?.message ?? "User quota RPC returned no data.",
      errorCode: error?.code ?? null,
      errorDetails: error?.details ?? null,
      errorHint: error?.hint ?? null,
    });
    return fallback;
  }

  const normalized = normalizeUsageQuotaSnapshot(data[0] ?? null);
  if (!normalized) {
    params.logger.warn("usage-quota-read-empty", {
      durationMs: elapsedMs(quotaLookupStartedAt),
      isAnonymous: false,
    });
    return fallback;
  }

  return normalized;
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function extensionForMimeType(mimeType: string): string {
  const normalizedMimeType = mimeType.trim().toLowerCase();
  if (normalizedMimeType.includes("mpeg") || normalizedMimeType.includes("mp3")) {
    return "mp3";
  }
  if (
    normalizedMimeType.includes("wav") ||
    normalizedMimeType.includes("l16") ||
    normalizedMimeType.includes("pcm")
  ) {
    return "wav";
  }
  if (normalizedMimeType.includes("ogg")) {
    return "ogg";
  }
  return "wav";
}

function normalizeBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function normalizeStorageBucket(value: unknown, fallback = DEFAULT_STORAGE_BUCKET): string {
  if (typeof value !== "string") {
    return fallback;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : fallback;
}

function normalizePositiveInteger(value: unknown, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }

  const floored = Math.floor(value);
  return floored > 0 ? floored : fallback;
}

function sanitizeStorageToken(value: string): string {
  const normalized = value.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, "-");
  return normalized.length > 0 ? normalized : "default";
}

function buildStoragePath(params: {
  redditUrlHash: string;
  voiceId: string;
  modelId: string;
  promptVersion: string;
  extension: string;
}): string {
  const safeVoice = sanitizeStorageToken(params.voiceId);
  const safeModel = sanitizeStorageToken(params.modelId);
  const safePrompt = sanitizeStorageToken(params.promptVersion);
  const safeExtension = sanitizeStorageToken(params.extension);
  return `${STORAGE_PATH_PREFIX}/${params.redditUrlHash}/${safeVoice}-${safeModel}-${safePrompt}.${safeExtension}`;
}

function inferCacheHitProvenance(requestedVoiceId: string, selectedVoiceId: string): CacheProvenance {
  return requestedVoiceId === selectedVoiceId ? "exact_voice_hit" : "fallback_voice_hit";
}

function detectStorageObjectMissing(errorMessage: string | null): boolean {
  if (!errorMessage) {
    return false;
  }

  const normalized = errorMessage.toLowerCase();
  return normalized.includes("not found") || normalized.includes("no object found") || normalized.includes("object does not exist");
}

async function probeStoredAudioUrl(params: {
  audioUrl: string;
  timeoutMs: number;
  logger: RequestLogger;
}): Promise<{ available: boolean; definiteMissing: boolean; status: number | null }> {
  try {
    const response = await fetch(params.audioUrl, {
      method: "HEAD",
      signal: AbortSignal.timeout(params.timeoutMs),
    });

    if (response.ok) {
      return {
        available: true,
        definiteMissing: false,
        status: response.status,
      };
    }

    const definiteMissing = response.status === 404 || response.status === 410;
    return {
      available: false,
      definiteMissing,
      status: response.status,
    };
  } catch (error) {
    params.logger.warn("storage-probe-failed", {
      audioUrl: sanitizeUrl(params.audioUrl),
      timeoutMs: params.timeoutMs,
      error: errorToLog(error),
    });
    return {
      available: false,
      definiteMissing: detectStorageObjectMissing(error instanceof Error ? error.message : null),
      status: null,
    };
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object";
}

function trimOptionalString(value: string | undefined): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeSubredditLabel(raw: string | null): string | null {
  if (!raw) {
    return null;
  }

  const stripped = raw.trim().replace(/^r\//i, "");
  if (!/^[a-z0-9_]{2,32}$/i.test(stripped)) {
    return null;
  }

  return `r/${stripped.toLowerCase()}`;
}

function normalizeSourcePostId(raw: string | null): string | null {
  if (!raw) {
    return null;
  }

  const stripped = raw.trim().replace(/^t3_/i, "");
  if (!/^[a-z0-9]{3,32}$/i.test(stripped)) {
    return null;
  }

  return stripped;
}

function parseGenerationMode(value: unknown): "narration" | "podcast" {
  return value === "podcast" ? "podcast" : "narration";
}

function parseOptionalVoiceId(value: unknown, mode: "narration" | "podcast"): string | null {
  if (typeof value !== "string") {
    return null;
  }

  if (mode === "narration") {
    return validateLemonfoxVoiceId(value) ? value.trim() : null;
  } else {
    return normalizeGeminiVoiceId(value) ? value.trim() : null;
  }
}

function hasInvalidSupportedVoiceInput(value: unknown, parsedVoiceId: string | null): boolean {
  if (value === undefined || value === null) {
    return false;
  }

  if (typeof value !== "string") {
    return true;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 && parsedVoiceId === null;
}

const REDDIT_MEDIA_TYPES = [
  "self",
  "image",
  "video",
  "link",
  "gallery",
  "unknown",
] as const;

const redditPayloadSchema = z.object({
  canonicalUrl: z.string().trim().min(1),
  title: z.string().trim().min(1),
  body: z.string().trim().min(1),
  author: z.string().optional(),
  subreddit: z.string().optional(),
  sourcePostId: z.string().optional(),
  mediaHints: z.object({
    mediaType: z.enum(REDDIT_MEDIA_TYPES).optional(),
    hasMedia: z.boolean().optional(),
    hasImage: z.boolean().optional(),
    hasVideo: z.boolean().optional(),
    isNsfw: z.boolean().optional(),
    domain: z.string().optional(),
    outboundUrl: z.string().optional(),
  }).optional(),
});

function formatRedditPayloadIssue(issue: z.ZodIssue | undefined): string {
  if (!issue) {
    return "reddit payload is invalid.";
  }

  const path = issue.path.join(".");
  switch (path) {
    case "":
      return "reddit payload object is required.";
    case "canonicalUrl":
      return "reddit.canonicalUrl is required and must be a non-empty string.";
    case "title":
      return "reddit.title is required and must be a non-empty string.";
    case "body":
      return "reddit.body is required and must be a non-empty string.";
    case "author":
      return "reddit.author must be a string when provided.";
    case "subreddit":
      return "reddit.subreddit must be a string when provided.";
    case "sourcePostId":
      return "reddit.sourcePostId must be a string when provided.";
    case "mediaHints":
      return "reddit.mediaHints must be an object when provided.";
    case "mediaHints.mediaType":
      return issue.code === "invalid_type"
        ? "reddit.mediaHints.mediaType must be a string when provided."
        : "reddit.mediaHints.mediaType must be one of self, image, video, link, gallery, unknown.";
    case "mediaHints.hasImage":
      return "reddit.mediaHints.hasImage must be boolean when provided.";
    case "mediaHints.hasVideo":
      return "reddit.mediaHints.hasVideo must be boolean when provided.";
    case "mediaHints.hasMedia":
      return "reddit.mediaHints.hasMedia must be boolean when provided.";
    case "mediaHints.isNsfw":
      return "reddit.mediaHints.isNsfw must be boolean when provided.";
    case "mediaHints.domain":
      return "reddit.mediaHints.domain must be a string when provided.";
    case "mediaHints.outboundUrl":
      return "reddit.mediaHints.outboundUrl must be a string when provided.";
    default:
      return issue.message || "reddit payload is invalid.";
  }
}

function invalidPayload(requestId: string, detail: string): { data: null; response: Response } {
  return {
    data: null,
    response: problem({
      type: "urn:parsecast:problems:invalid-request",
      title: "Invalid request",
      status: 400,
      detail,
      instance: `urn:parsecast:req:${requestId}`,
    }),
  };
}

async function validateRedditPayload(
  redditCandidate: unknown,
  requestId: string,
  logger: RequestLogger
): Promise<{ data: ValidatedRedditPayload | null; response: Response | null }> {
  const parsedPayload = redditPayloadSchema.safeParse(redditCandidate);
  if (!parsedPayload.success) {
    return invalidPayload(requestId, formatRedditPayloadIssue(parsedPayload.error.issues[0]));
  }

  const redditPayload = parsedPayload.data;

  const canonicalUrlInput = redditPayload.canonicalUrl;

  let normalizedCanonical: NormalizedRedditUrl;
  try {
    normalizedCanonical = normalizeRedditUrl(canonicalUrlInput);
  } catch (error) {
    logger.warn("invalid-canonical-url", {
      canonicalUrlInput: sanitizeUrl(canonicalUrlInput),
      error: errorToLog(error),
    });
    return invalidPayload(requestId, "reddit.canonicalUrl must be a valid Reddit post URL.");
  }

  const shouldAttemptShareResolution = Boolean(
    normalizedCanonical.postId && (normalizedCanonical.isShareLink || looksLikeRedditShareToken(normalizedCanonical.postId))
  );
  if (shouldAttemptShareResolution && normalizedCanonical.postId) {
    let resolvedCanonicalUrl: string | null = null;
    try {
      resolvedCanonicalUrl = await resolveRedditShareUrlToCanonicalPostUrl({
        postId: normalizedCanonical.postId,
        subreddit: normalizedCanonical.subreddit,
      });
    } catch (error) {
      logger.warn("canonical-share-resolution-failed", {
        canonicalUrlInput: sanitizeUrl(canonicalUrlInput),
        postId: normalizedCanonical.postId,
        subreddit: normalizedCanonical.subreddit,
        error: errorToLog(error),
      });
      return invalidPayload(requestId, REDDIT_SHARE_RESOLUTION_ERROR_DETAIL);
    }

    if (!resolvedCanonicalUrl) {
      if (normalizedCanonical.isShareLink) {
        return invalidPayload(requestId, REDDIT_SHARE_RESOLUTION_ERROR_DETAIL);
      }
    } else {
      try {
        normalizedCanonical = normalizeRedditUrl(resolvedCanonicalUrl);
      } catch (error) {
        logger.warn("canonical-share-resolution-invalid", {
          canonicalUrlInput: sanitizeUrl(canonicalUrlInput),
          resolvedCanonicalUrl: sanitizeUrl(resolvedCanonicalUrl),
          postId: normalizedCanonical.postId,
          subreddit: normalizedCanonical.subreddit,
          error: errorToLog(error),
        });
        return invalidPayload(requestId, REDDIT_SHARE_RESOLUTION_ERROR_DETAIL);
      }
    }
  }

  const title = redditPayload.title;
  const body = redditPayload.body;
  const author = trimOptionalString(redditPayload.author) ?? "unknown";
  const rawSubreddit = trimOptionalString(redditPayload.subreddit);
  const requestedSubreddit = normalizeSubredditLabel(rawSubreddit);
  if (rawSubreddit && !requestedSubreddit) {
    return invalidPayload(requestId, "reddit.subreddit must match r/{name} with 2-32 alphanumeric or underscore chars.");
  }

  const rawSourcePostId = trimOptionalString(redditPayload.sourcePostId);
  const sourcePostId = normalizeSourcePostId(rawSourcePostId);
  if (rawSourcePostId && !sourcePostId) {
    return invalidPayload(requestId, "reddit.sourcePostId must be a valid Reddit post id (e.g. abc123).");
  }

  const resolvedSubreddit = requestedSubreddit ?? normalizedCanonical.subreddit ?? "r/unknown";
  const mediaHints = redditPayload.mediaHints;
  const mediaType = mediaHints?.mediaType ?? "unknown";
  const hasImage = mediaHints?.hasImage ?? false;
  const hasVideo = mediaHints?.hasVideo ?? false;
  const hasMedia = mediaHints?.hasMedia ?? (hasImage || hasVideo || mediaType !== "unknown");
  const isNsfw = mediaHints?.isNsfw ?? false;
  const domain = trimOptionalString(mediaHints?.domain);
  const outboundUrl = trimOptionalString(mediaHints?.outboundUrl);

  return {
    data: {
      canonicalUrl: normalizedCanonical.canonicalUrl,
      title,
      body,
      author,
      subreddit: resolvedSubreddit,
      sourcePostId: sourcePostId ?? normalizedCanonical.postId ?? null,
      mediaHints: {
        mediaType,
        hasMedia,
        hasImage,
        hasVideo,
        isNsfw,
        domain,
        outboundUrl,
      },
    },
    response: null,
  };
}

async function resolveCanonicalUrl(
  payload: GenerateAudioRequest,
  requestId: string,
  logger: RequestLogger
): Promise<{ canonicalUrl: string | null; redditPost: ValidatedRedditPayload | null; response: Response | null }> {
  if (!payload.reddit) {
    return {
      canonicalUrl: null,
      redditPost: null,
      response: problem({
        type: "urn:parsecast:problems:invalid-request",
        title: "Invalid request",
        status: 400,
        detail: "reddit payload object is required. Client must resolve Reddit post content before generation.",
        instance: `urn:parsecast:req:${requestId}`,
      }),
    };
  }

  const validated = await validateRedditPayload(payload.reddit, requestId, logger);
  if (validated.response || !validated.data) {
    return {
      canonicalUrl: null,
      redditPost: null,
      response:
        validated.response ??
        problem({
          type: "urn:parsecast:problems:invalid-request",
          title: "Invalid request",
          status: 400,
          detail: "reddit payload is invalid.",
          instance: `urn:parsecast:req:${requestId}`,
        }),
    };
  }

  return {
    canonicalUrl: validated.data.canonicalUrl,
    redditPost: validated.data,
    response: null,
  };
}

export async function handleGenerateAudioRequest(request: Request): Promise<Response> {
  try {
    return await handleGenerateAudioRequestInternal(request);
  } catch (error) {
    const requestId = crypto.randomUUID();
    const logger = createRequestLogger(FUNCTION_NAME, requestId);
    const detail =
      error instanceof Error && error.message.trim().length > 0
        ? error.message
        : "Unexpected error while processing generate-audio.";
    logger.error("request-unhandled-exception", {
      detail,
      error: errorToLog(error),
    });
    return problem({
      type: "urn:parsecast:problems:generate-audio-unhandled",
      title: "Generate audio failed",
      status: 500,
      detail,
      instance: `urn:parsecast:req:${requestId}`,
    });
  }
}

async function handleGenerateAudioRequestInternal(request: Request): Promise<Response> {
  const requestId = crypto.randomUUID();
  const logger = createRequestLogger(FUNCTION_NAME, requestId);
  const requestStartedAt = performance.now();

  logger.info("request-received", {
    method: request.method,
    url: sanitizeUrl(request.url),
    headers: sanitizeHeaders(request.headers),
  });

  const corsResponse = handleCors(request);
  if (corsResponse) {
    logger.debug("request-cors-preflight");
    return corsResponse;
  }

  if (request.method !== "POST") {
    logger.warn("request-method-not-allowed", {
      method: request.method,
    });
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
    logger.warn("request-auth-failed");
    return authContext;
  }
  logger.info("request-auth-success", {
    userId: authContext.userId,
  });

  const geminiApiKey = Deno.env.get("GEMINI_API_KEY");
  const lemonfoxApiKey = Deno.env.get("LEMONFOX_API_KEY");

  let payload: GenerateAudioRequest;
  try {
    payload = await request.json() as GenerateAudioRequest;
  } catch (error) {
    logger.warn("request-json-parse-failed", {
      error: errorToLog(error),
    });
    return problem({
      type: "urn:parsecast:problems:invalid-request",
      title: "Invalid request",
      status: 400,
      detail: "Request body must be valid JSON.",
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  const { voiceId: requestedVoiceInput, requestId: clientRequestId } = payload;
  const generationMode = parseGenerationMode(payload.mode);
  const requestedVoiceIdFromPayload = parseOptionalVoiceId(requestedVoiceInput, generationMode);
  const podcastHostVoiceId = generationMode === "podcast" ? parseOptionalVoiceId(payload.podcastHostVoiceId, "podcast") : null;
  const podcastGuestVoiceId = generationMode === "podcast" ? parseOptionalVoiceId(payload.podcastGuestVoiceId, "podcast") : null;

  if (hasInvalidSupportedVoiceInput(requestedVoiceInput, requestedVoiceIdFromPayload)) {
    return problem({
      type: "urn:parsecast:problems:invalid-request",
      title: "Invalid request",
      status: 400,
      detail: `voiceId must be one of: ${getSupportedVoicesForMode(generationMode)}.`,
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  if (generationMode === "podcast") {
    if (hasInvalidSupportedVoiceInput(payload.podcastHostVoiceId, podcastHostVoiceId)) {
      return problem({
        type: "urn:parsecast:problems:invalid-request",
        title: "Invalid request",
        status: 400,
        detail: `podcastHostVoiceId must be one of: ${GEMINI_VOICE_ID_LIST}.`,
        instance: `urn:parsecast:req:${requestId}`,
      });
    }

    if (hasInvalidSupportedVoiceInput(payload.podcastGuestVoiceId, podcastGuestVoiceId)) {
      return problem({
        type: "urn:parsecast:problems:invalid-request",
        title: "Invalid request",
        status: 400,
        detail: `podcastGuestVoiceId must be one of: ${GEMINI_VOICE_ID_LIST}.`,
        instance: `urn:parsecast:req:${requestId}`,
      });
    }
  }

  if (generationMode === "podcast") {
    if (!podcastHostVoiceId || !podcastGuestVoiceId) {
      return problem({
        type: "urn:parsecast:problems:invalid-request",
        title: "Invalid request",
        status: 400,
        detail: "podcastHostVoiceId and podcastGuestVoiceId are required for podcast mode.",
        instance: `urn:parsecast:req:${requestId}`,
      });
    }

    if (podcastHostVoiceId === podcastGuestVoiceId) {
      return problem({
        type: "urn:parsecast:problems:invalid-request",
        title: "Invalid request",
        status: 400,
        detail: "podcastHostVoiceId and podcastGuestVoiceId must be different.",
        instance: `urn:parsecast:req:${requestId}`,
      });
    }
  }

  const canonicalResolution = await resolveCanonicalUrl(payload, requestId, logger);
  if (canonicalResolution.response || !canonicalResolution.canonicalUrl) {
    logger.warn("invalid-reddit-input", {
      hasRedditPayload: Boolean(payload.reddit),
      canonicalUrl: payload.reddit && isRecord(payload.reddit) ? sanitizeUrl(String(payload.reddit.canonicalUrl ?? "")) : null,
    });
    return (
      canonicalResolution.response ??
      problem({
        type: "urn:parsecast:problems:invalid-request",
        title: "Invalid request",
        status: 400,
        detail: "Could not resolve canonical Reddit URL.",
        instance: `urn:parsecast:req:${requestId}`,
      })
    );
  }

  const redditPost = canonicalResolution.redditPost;
  if (!redditPost) {
    return problem({
      type: "urn:parsecast:problems:invalid-request",
      title: "Invalid request",
      status: 400,
      detail: "reddit payload object is required.",
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  const canonicalRequestId =
    clientRequestId && clientRequestId.trim().length > 0 ? clientRequestId.trim() : requestId;
  const inputChars = Math.max(1, redditPost.title.length + redditPost.body.length);

  logger.info("received-client-post", {
    canonicalRequestId,
    title: redditPost.title,
    textLength: redditPost.body.length,
    inputChars,
    canonicalUrl: sanitizeUrl(canonicalResolution.canonicalUrl),
    subreddit: redditPost.subreddit,
    sourcePostId: redditPost.sourcePostId,
    mediaType: redditPost.mediaHints.mediaType,
    hasMedia: redditPost.mediaHints.hasMedia,
  });

  const redditUrlHash = await sha256Hex(canonicalResolution.canonicalUrl);
  logger.info("request-reddit-url-hashed", {
    canonicalUrl: sanitizeUrl(canonicalResolution.canonicalUrl),
    subreddit: redditPost.subreddit,
    redditUrlHashPrefix: redditUrlHash.slice(0, 12),
  });

  const cacheMode = await getConfigValue<
    "return_cached_any_voice" | "match_requested_voice" | "prefer_requested_voice_with_budget_guard"
  >(authContext.serviceClient, "cache_precedence_mode", "return_cached_any_voice");
  const storageProbeEnabled = await getConfigValue<boolean>(
    authContext.serviceClient,
    "storage_probe_enabled",
    false
  );
  const requestedVoiceVariantGenerationEnabled = await getConfigValue<boolean>(
    authContext.serviceClient,
    "requested_voice_variant_generation_enabled",
    false
  );
  const configuredDefaultVoice = await getConfigValue<string>(authContext.serviceClient, "default_voice_id", 
    generationMode === "narration" ? "Heart" : DEFAULT_GEMINI_VOICE);
  const normalizedDefaultVoice = generationMode === "narration" 
    ? (validateLemonfoxVoiceId(configuredDefaultVoice) ? configuredDefaultVoice : null)
    : normalizeGeminiVoiceId(configuredDefaultVoice);
  const defaultVoice = normalizedDefaultVoice ?? (generationMode === "narration" ? "Heart" : DEFAULT_GEMINI_VOICE);
  const voiceGenerationAllowedOnCacheHit = await getConfigValue<boolean>(
    authContext.serviceClient,
    "voice_generation_allowed_on_cache_hit",
    false
  );
  const voiceGenerationProOnly = await getConfigValue<boolean>(
    authContext.serviceClient,
    "voice_generation_pro_only",
    false
  );
  const nsfwAllowed = normalizeBoolean(
    await getConfigValue<boolean>(authContext.serviceClient, "nsfw_allowed", false),
    false
  );
  const configuredGeminiTtsModel = await getConfigValue<string>(
    authContext.serviceClient,
    "gemini_tts_model",
    DEFAULT_GEMINI_TTS_MODEL
  );
  const configuredGeminiTextModel = await getConfigValue<string>(
    authContext.serviceClient,
    "gemini_text_model",
    DEFAULT_GEMINI_TEXT_MODEL
  );
  const resolvedGeminiTextModel = resolveGeminiTextModel(configuredGeminiTextModel);
  const resolvedGeminiTtsModel = resolveGeminiTtsModel(configuredGeminiTtsModel);
  const geminiTextModel = resolvedGeminiTextModel.resolvedModel;
  const geminiTtsModel = resolvedGeminiTtsModel.resolvedModel;

  if (!ALLOWED_GEMINI_TEXT_MODELS.has(geminiTextModel)) {
    logger.error("request-invalid-gemini-text-model", {
      configuredGeminiTextModel: resolvedGeminiTextModel.configuredModel,
      resolvedGeminiTextModel: geminiTextModel,
      allowlistedTextModels: Array.from(ALLOWED_GEMINI_TEXT_MODELS),
    });
    return problem({
      type: "urn:parsecast:problems:invalid-gemini-model",
      title: "Invalid Gemini text model configuration",
      status: 500,
      detail:
        `Configured text model '${resolvedGeminiTextModel.configuredModel ?? "null"}' resolves to '${geminiTextModel}', which is not allowlisted. ` +
        `Allowed values: ${Array.from(ALLOWED_GEMINI_TEXT_MODELS).join(", ")}.`,
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  if (!ALLOWED_GEMINI_TTS_MODELS.has(geminiTtsModel)) {
    logger.error("request-invalid-gemini-tts-model", {
      configuredGeminiTtsModel: resolvedGeminiTtsModel.configuredModel,
      resolvedGeminiTtsModel: geminiTtsModel,
      allowlistedTtsModels: Array.from(ALLOWED_GEMINI_TTS_MODELS),
    });
    return problem({
      type: "urn:parsecast:problems:invalid-gemini-model",
      title: "Invalid Gemini TTS model configuration",
      status: 500,
      detail:
        `Configured TTS model '${resolvedGeminiTtsModel.configuredModel ?? "null"}' resolves to '${geminiTtsModel}', which is not allowlisted. ` +
        `Allowed values: ${Array.from(ALLOWED_GEMINI_TTS_MODELS).join(", ")}.`,
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  if (resolvedGeminiTextModel.aliasApplied) {
    logger.warn("request-gemini-text-model-alias-applied", {
      configuredGeminiTextModel: resolvedGeminiTextModel.configuredModel,
      resolvedGeminiTextModel: geminiTextModel,
    });
  }
  if (!normalizedDefaultVoice) {
    logger.warn("request-default-voice-invalid", {
      configuredDefaultVoice,
      fallbackVoice: generationMode === "narration" ? "Heart" : DEFAULT_GEMINI_VOICE,
      supportedVoices: generationMode === "narration" ? Array.from(getLemonfoxVoiceIds()) : GEMINI_VOICE_IDS,
    });
  }
  const generationModelId = generationMode === "narration" ? "lemonfoxai-tts" : `${geminiTextModel}+${geminiTtsModel}`;
  
  // Premium voice allowlist only applies to podcast mode (Gemini)
  const configuredPremiumVoiceAllowlist = generationMode === "podcast" ? await getConfigValue<string[]>(
    authContext.serviceClient,
    "premium_voice_allowlist",
    ["Kore", "Iapetus", "Sulafat", "Umbriel", "Laomedeia", "Leda", "Pulcherrima", "Zephyr"]
  ) : [];
  
  const premiumVoiceAllowlist = generationMode === "podcast" ? Array.from(
    new Set(
      configuredPremiumVoiceAllowlist
        .map((voice) => normalizeGeminiVoiceId(voice))
        .filter((voice): voice is GeminiVoiceId => voice !== null)
    )
  ) : [];
  
  if (generationMode === "podcast" && premiumVoiceAllowlist.length !== configuredPremiumVoiceAllowlist.length) {
    logger.warn("request-premium-voice-allowlist-sanitized", {
      configuredPremiumVoiceAllowlist,
      sanitizedPremiumVoiceAllowlist: premiumVoiceAllowlist,
      supportedVoices: GEMINI_VOICE_IDS,
    });
  }
  const maxVoiceVariantsPerStory = normalizePositiveInteger(
    await getConfigValue<number>(authContext.serviceClient, "max_voice_variants_per_story", 1),
    1
  );
  const storageBucket = normalizeStorageBucket(
    await getConfigValue<string>(authContext.serviceClient, "storage_bucket", DEFAULT_STORAGE_BUCKET),
    DEFAULT_STORAGE_BUCKET
  );
  const storageProbeTimeoutMs = Math.min(
    Math.max(
      normalizePositiveInteger(await getConfigValue<number>(authContext.serviceClient, "storage_probe_timeout_ms", 1500), 1500),
      250
    ),
    5000
  );
  const freePostCharCap = normalizePositiveInteger(
    await getConfigValue<number>(authContext.serviceClient, "free_post_char_cap", 20000),
    20000
  );
  const proPostCharCap = normalizePositiveInteger(
    await getConfigValue<number>(authContext.serviceClient, "pro_post_char_cap", 2147483647),
    2147483647
  );

  const requestedVoiceId = requestedVoiceIdFromPayload ?? defaultVoice;
  logger.info("request-config-resolved", {
    cacheMode,
    storageProbeEnabled,
    requestedVoiceVariantGenerationEnabled,
    defaultVoice,
    requestedVoiceId,
    configuredGeminiTextModel: resolvedGeminiTextModel.configuredModel,
    geminiTextModel,
    geminiTextModelAliasApplied: resolvedGeminiTextModel.aliasApplied,
    configuredGeminiTtsModel: resolvedGeminiTtsModel.configuredModel,
    geminiTtsModel,
    voiceGenerationAllowedOnCacheHit,
    voiceGenerationProOnly,
    nsfwAllowed,
    maxVoiceVariantsPerStory,
    premiumVoiceAllowlistCount: premiumVoiceAllowlist.length,
    storageBucket,
    storageProbeTimeoutMs,
    freePostCharCap,
    proPostCharCap,
    generationMode,
    podcastHostVoiceId: generationMode === "podcast" ? podcastHostVoiceId : null,
    podcastGuestVoiceId: generationMode === "podcast" ? podcastGuestVoiceId : null,
  });

  let activePlanTier: "free" | "pro" = "free";
  let anonymousDeviceId: string | null = null;
  if (authContext.isAnonymous) {
    const requiredAnonymousDeviceId = requireAnonymousDeviceId(authContext);
    if (requiredAnonymousDeviceId instanceof Response) {
      return requiredAnonymousDeviceId;
    }
    anonymousDeviceId = requiredAnonymousDeviceId;
    logger.info("anonymous-session-profile-bypass", {
      userId: authContext.userId,
      hasAnonymousDeviceId: Boolean(anonymousDeviceId),
    });
  } else {
    const profileLookupStartedAt = performance.now();
    const { data: profile, error: profileError } = await authContext.serviceClient
      .from("profiles")
      .select("id, role, plan_tier")
      .eq("id", authContext.userId)
      .limit(1)
      .maybeSingle<{ id: string; role: "user" | "admin" | "owner"; plan_tier: "free" | "pro" }>();

    if (profileError) {
      logger.error("profile-query-failed", {
        durationMs: elapsedMs(profileLookupStartedAt),
        errorMessage: profileError.message,
        errorCode: profileError.code ?? null,
        errorDetails: profileError.details ?? null,
        errorHint: profileError.hint ?? null,
      });
      return problem({
        type: "urn:parsecast:problems:profile-query",
        title: "Profile query failed",
        status: 500,
        detail: profileError.message,
        instance: `urn:parsecast:req:${requestId}`,
      });
    }

    if (!profile) {
      logger.warn("profile-missing-creating-default", {
        userId: authContext.userId,
      });
      const { data: insertedProfile, error: insertProfileError } = await authContext.serviceClient
        .from("profiles")
        .insert({
          id: authContext.userId,
          role: "user",
          plan_tier: "free",
        })
        .select("plan_tier")
        .single<{ plan_tier: "free" | "pro" }>();

      if (insertProfileError || !insertedProfile) {
        logger.error("profile-create-failed", {
          errorMessage: insertProfileError?.message ?? "Unknown profile create error.",
          errorCode: insertProfileError?.code ?? null,
          errorDetails: insertProfileError?.details ?? null,
          errorHint: insertProfileError?.hint ?? null,
        });
        return problem({
          type: "urn:parsecast:problems:profile-create",
          title: "Profile create failed",
          status: 500,
          detail: insertProfileError?.message ?? "Unable to create profile row.",
          instance: `urn:parsecast:req:${requestId}`,
        });
      }

      activePlanTier = insertedProfile.plan_tier;
    } else {
      activePlanTier = profile.plan_tier;
    }
  }

  const maxInputChars = activePlanTier === "pro" ? proPostCharCap : freePostCharCap;
  if (inputChars > maxInputChars) {
    logger.warn("input-char-cap-exceeded", {
      activePlanTier,
      inputChars,
      maxInputChars,
      canonicalUrl: sanitizeUrl(canonicalResolution.canonicalUrl),
    });
    return problem({
      type: "urn:parsecast:problems:input-char-cap-exceeded",
      title: "Post is too long for this plan",
      status: 413,
      detail: `Input is ${inputChars} characters but this plan allows up to ${maxInputChars}.`,
      instance: `urn:parsecast:req:${requestId}`,
      code: "input-char-cap-exceeded",
    });
  }

  const requiredCredits = resolveRequiredCredits(generationMode);
  const isPremiumVoice = premiumVoiceAllowlist.includes(requestedVoiceId);
  logger.info("voice-access-evaluated", {
    activePlanTier,
    requestedVoiceId,
    isPremiumVoice,
    voiceGenerationProOnly,
  });

  if (voiceGenerationProOnly && isPremiumVoice && activePlanTier !== "pro") {
    logger.warn("voice-access-denied", {
      activePlanTier,
      requestedVoiceId,
    });
    return problem({
      type: "urn:parsecast:problems:voice-not-allowed",
      title: "Voice not allowed",
      status: 403,
      detail: "The selected voice requires a Pro entitlement.",
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  logger.info("entitlement-gate-prepared", {
    generationMode,
    requiredCredits,
    requestedVoiceId,
    isPremiumVoice,
    voiceGenerationProOnly,
    activePlanTier,
    inputChars,
  });

  const effectivePromptVersion = generationMode === "podcast" ? PODCAST_PROMPT_VERSION : PROMPT_VERSION;
  const speakerVoiceConfigs: GeminiSpeakerVoiceConfig[] | null =
    generationMode === "podcast"
      ? [
          {
            speaker: "HOST",
            voiceName: podcastHostVoiceId ?? requestedVoiceId,
          },
          {
            speaker: "GUEST",
            voiceName: podcastGuestVoiceId ?? requestedVoiceId,
          },
        ]
      : null;

  const cacheSelectionStatePromise = (async (): Promise<CacheSelectionState> => {
    const cacheLookupStartedAt = performance.now();
    const { data: cacheCandidates, error: cacheError } = await authContext.serviceClient
      .from("episodes")
      .select("*")
      .eq("reddit_url_hash", redditUrlHash)
      .order("created_at", { ascending: false })
      .returns<Array<EpisodeRecord>>();

    if (cacheError) {
      logger.error("cache-query-failed", {
        durationMs: elapsedMs(cacheLookupStartedAt),
        redditUrlHashPrefix: redditUrlHash.slice(0, 12),
        errorMessage: cacheError.message,
        errorCode: cacheError.code ?? null,
        errorDetails: cacheError.details ?? null,
        errorHint: cacheError.hint ?? null,
      });
      throw new GenerateAudioResponseError(problem({
        type: "urn:parsecast:problems:cache-query",
        title: "Cache query failed",
        status: 500,
        detail: cacheError.message,
        instance: `urn:parsecast:req:${requestId}`,
      }));
    }

    const anyCacheEpisode = cacheCandidates?.[0] ?? null;
    const requestedVoiceCacheEpisode = cacheCandidates?.find((row) => row.voice_id === requestedVoiceId) ?? null;
    const hasAnyCache = Boolean(anyCacheEpisode);
    const variantCount = new Set(
      (cacheCandidates ?? []).map((row) => `${row.voice_id}::${row.generation_model}::${row.generation_prompt_version}`)
    ).size;
    const variantGenerationEnabled = requestedVoiceVariantGenerationEnabled;

    let selectedCachedEpisode: EpisodeRecord | null = null;
    let shouldGenerateRequestedVariant = false;
    let variantGenerationReason: string | null = null;
    let archiveMissRegeneration = false;

    if (cacheMode === "return_cached_any_voice") {
      selectedCachedEpisode = anyCacheEpisode;
    } else if (cacheMode === "match_requested_voice") {
      if (requestedVoiceCacheEpisode) {
        selectedCachedEpisode = requestedVoiceCacheEpisode;
      } else if (hasAnyCache && variantGenerationEnabled) {
        shouldGenerateRequestedVariant = true;
        variantGenerationReason = "requested-voice-missing";
      } else {
        selectedCachedEpisode = anyCacheEpisode;
      }
    } else {
      if (requestedVoiceCacheEpisode) {
        selectedCachedEpisode = requestedVoiceCacheEpisode;
      } else if (hasAnyCache && variantGenerationEnabled && voiceGenerationAllowedOnCacheHit) {
        shouldGenerateRequestedVariant = true;
        variantGenerationReason = "requested-voice-missing-budget-guard";
      } else {
        selectedCachedEpisode = anyCacheEpisode;
      }
    }

    if (shouldGenerateRequestedVariant && maxVoiceVariantsPerStory > 0 && variantCount >= maxVoiceVariantsPerStory) {
      if (cacheMode === "prefer_requested_voice_with_budget_guard" && anyCacheEpisode) {
        logger.warn("cache-variant-cap-fallback", {
          requestedVoiceId,
          variantCount,
          maxVoiceVariantsPerStory,
        });
        selectedCachedEpisode = anyCacheEpisode;
        shouldGenerateRequestedVariant = false;
        variantGenerationReason = "variant-cap-fallback";
      } else {
        logger.warn("cache-variant-cap-reached", {
          requestedVoiceId,
          variantCount,
          maxVoiceVariantsPerStory,
        });
        throw new GenerateAudioResponseError(problem({
          type: "urn:parsecast:problems:cache-variant-cap-reached",
          title: "Voice variant limit reached",
          status: 409,
          detail: `Maximum variants per story reached (${maxVoiceVariantsPerStory}).`,
          instance: `urn:parsecast:req:${requestId}`,
        }));
      }
    }

    if (storageProbeEnabled && selectedCachedEpisode?.audio_url) {
      const probe = await probeStoredAudioUrl({
        audioUrl: selectedCachedEpisode.audio_url,
        timeoutMs: storageProbeTimeoutMs,
        logger,
      });
      logger.info("cache-storage-probe-completed", {
        episodeId: selectedCachedEpisode.id,
        storageBucket: selectedCachedEpisode.storage_bucket,
        storagePath: selectedCachedEpisode.storage_path,
        available: probe.available,
        definiteMissing: probe.definiteMissing,
        status: probe.status,
      });

      if (!probe.available && probe.definiteMissing) {
        archiveMissRegeneration = true;
        shouldGenerateRequestedVariant = true;
        variantGenerationReason = "storage-miss-regeneration";
        selectedCachedEpisode = null;
      }
    }

    const cacheHit = Boolean(selectedCachedEpisode);
    const selectedVoiceId = selectedCachedEpisode?.voice_id ?? requestedVoiceId;
    const voiceOverriddenByCache = cacheHit && selectedVoiceId !== requestedVoiceId;
    logger.info("cache-selection-computed", {
      durationMs: elapsedMs(cacheLookupStartedAt),
      cacheMode,
      requestedVoiceVariantGenerationEnabled,
      cacheCandidates: cacheCandidates?.length ?? 0,
      hasAnyCache,
      cacheHit,
      shouldGenerateRequestedVariant,
      requestedVoiceId,
      selectedVoiceId,
      voiceOverriddenByCache,
      variantCount,
      variantGenerationReason,
    });

    return {
      cacheMode,
      cacheCandidates: cacheCandidates ?? [],
      selectedCachedEpisode,
      hasAnyCache,
      cacheHit,
      selectedVoiceId,
      voiceOverriddenByCache,
      shouldGenerateRequestedVariant,
      variantGenerationReason,
      archiveMissRegeneration,
    };
  })();

  let generationStartedAt: number | null = null;
  let transcriptSafetyAssessment: GeminiTranscriptSafetyAssessment = {
    containsSwearing: false,
    isNsfw: false,
  };

  const generationEngine = new GenerationEngine<
    EpisodeRecord,
    EnginePersistedEpisode,
    UsageQuotaSnapshot,
    EngineQuotaCommitResult
  >({
    logger,
    resolveGeminiApiKey: () => geminiApiKey,
    checkEntitlement: async () => {
      const cacheSelectionState = await cacheSelectionStatePromise;
      const shouldRunGeneration = !cacheSelectionState.cacheHit || cacheSelectionState.shouldGenerateRequestedVariant;
      if (!shouldRunGeneration) {
        return createSyntheticCacheHitEntitlement(requiredCredits);
      }

      const entitlementCheck = await checkGenerationEntitlement({
        request,
        requestId,
        canonicalRequestId,
        requiredCredits,
        authContext,
        logger,
      });
      if (!entitlementCheck.allowed) {
        if (entitlementCheck.denied) {
          return toGenerationEntitlementDenied(entitlementCheck.denied);
        }
        throw new GenerateAudioResponseError(entitlementCheck.response);
      }

      return toGenerationEntitlementAllowed(entitlementCheck.value);
    },
    readQuotaSnapshot: async () =>
      await readUsageQuotaSnapshot({
        authContext,
        request,
        requestId,
        logger,
      }),
    lookupCache: async () => {
      const cacheSelectionState = await cacheSelectionStatePromise;
      const shouldRunGeneration = !cacheSelectionState.cacheHit || cacheSelectionState.shouldGenerateRequestedVariant;
      if (!shouldRunGeneration && cacheSelectionState.selectedCachedEpisode) {
        return {
          cache: "hit",
          selectedVoiceId: cacheSelectionState.selectedVoiceId,
          hadExistingStory: cacheSelectionState.hasAnyCache,
          episode: cacheSelectionState.selectedCachedEpisode,
        };
      }

      return {
        cache: "miss",
        selectedVoiceId: requestedVoiceId,
        hadExistingStory: cacheSelectionState.hasAnyCache,
        variantGenerationReason: cacheSelectionState.variantGenerationReason,
      };
    },
    onCacheHit: async (_input, _entitlement, _quota, cacheHit) => {
      const cachedEpisode = cacheHit.episode;
      const cacheProvenanceResult = inferCacheHitProvenance(requestedVoiceId, cachedEpisode.voice_id);
      const accessTimestamp = new Date().toISOString();

      logger.info("cache-hit-returning-cached-episode", {
        selectedEpisodeId: cachedEpisode.id,
        selectedVoiceId: cachedEpisode.voice_id,
        requestedVoiceId,
        cacheProvenance: cacheProvenanceResult,
        storageBucket: cachedEpisode.storage_bucket,
        storagePath: cachedEpisode.storage_path,
      });

      const { error: cacheHitCountUpdateError } = await authContext.serviceClient
        .from("episodes")
        .update({
          cache_hit_count: (cachedEpisode.cache_hit_count ?? 0) + 1,
          last_accessed_at: accessTimestamp,
          last_cache_hit_at: accessTimestamp,
        })
        .eq("id", cachedEpisode.id);

      if (cacheHitCountUpdateError) {
        logger.warn("cache-hit-count-update-failed", {
          episodeId: cachedEpisode.id,
          errorMessage: cacheHitCountUpdateError.message,
          errorCode: cacheHitCountUpdateError.code ?? null,
          errorDetails: cacheHitCountUpdateError.details ?? null,
          errorHint: cacheHitCountUpdateError.hint ?? null,
        });
      } else {
        cachedEpisode.cache_hit_count = (cachedEpisode.cache_hit_count ?? 0) + 1;
        cachedEpisode.last_accessed_at = accessTimestamp;
        cachedEpisode.last_cache_hit_at = accessTimestamp;
      }

      const { error: generationEventError } = authContext.isAnonymous
        ? await authContext.serviceClient.from("anonymous_generation_events").insert({
            device_id: anonymousDeviceId,
            request_id: canonicalRequestId,
            reddit_url_hash: redditUrlHash,
            cache_result: "hit",
            http_status: 200,
            latency_ms: 0,
            model_used: cachedEpisode.generation_model ?? generationModelId,
            cache_provenance: cacheProvenanceResult,
          })
        : await authContext.serviceClient.from("generation_events").insert({
            user_id: authContext.userId,
            request_id: canonicalRequestId,
            reddit_url_hash: redditUrlHash,
            cache_result: "hit",
            http_status: 200,
            latency_ms: 0,
            model_used: cachedEpisode.generation_model ?? generationModelId,
            cache_provenance: cacheProvenanceResult,
          });

      if (generationEventError) {
        logger.warn(authContext.isAnonymous ? "anonymous-generation-event-insert-failed" : "generation-event-insert-failed", {
          cache: "hit",
          errorMessage: generationEventError.message,
          errorCode: generationEventError.code ?? null,
          errorDetails: generationEventError.details ?? null,
          errorHint: generationEventError.hint ?? null,
        });
      }
    },
    generateAudio: async ({ input, selectedVoiceId, geminiApiKey, entitlement }) => {
      generationStartedAt = performance.now();
      const effectiveVoiceId = input.generationMode === "podcast"
        ? input.podcastHostVoiceId ?? selectedVoiceId
        : selectedVoiceId;
      
      // Route to appropriate provider based on generation mode
      if (input.generationMode === "narration") {
        // Use Lemonfox for narration
        if (!lemonfoxApiKey) {
          logger.error("lemonfox-api-key-missing", {
            generationMode: input.generationMode,
          });
          throw new GenerateAudioResponseError(problem({
            type: "urn:parsecast:problems:lemonfox-configuration",
            title: "Lemonfox TTS not configured",
            status: 500,
            detail: "Lemonfox API key is not configured on the server.",
            instance: `urn:parsecast:req:${requestId}`,
          }));
        }

        try {
          const cleanedTranscript = await callGeminiTranscript(
            geminiApiKey,
            input.redditPost,
            input.geminiTextModel,
            input.generationMode,
            logger
          );
          transcriptSafetyAssessment = await callGeminiTranscriptSafetyAssessment(
            geminiApiKey,
            cleanedTranscript,
            input.geminiTextModel,
            logger
          );
          logger.info("generation-audio-lemonfox-transcript-cleaned", {
            voiceId: effectiveVoiceId,
            textModel: input.geminiTextModel,
            transcriptLength: cleanedTranscript.length,
            containsSwearing: transcriptSafetyAssessment.containsSwearing,
            isNsfw: transcriptSafetyAssessment.isNsfw,
          });

          const audioPayload = await callLemonfoxAudio({
            apiKey: lemonfoxApiKey,
            text: cleanedTranscript,
            voiceId: effectiveVoiceId,
            logger,
          });
          
          logger.info("generation-audio-lemonfox-success", {
            voiceId: effectiveVoiceId,
            audioByteLength: audioPayload.bytes.byteLength,
            mimeType: audioPayload.mimeType,
          });
          
          return audioPayload;
        } catch (error) {
          if (error instanceof LemonfoxApiError) {
            logger.error("lemonfoxai-tts-failed", {
              statusCode: error.statusCode,
              responsePreview: error.responsePreview,
              diagnosticHeaders: error.diagnosticHeaders,
            });
            throw new GenerateAudioResponseError(problem({
              type: "urn:parsecast:problems:lemonfox-generation",
              title: "Lemonfox TTS generation failed",
              status: error.statusCode >= 500 ? 502 : error.statusCode,
              detail: `Lemonfox TTS generation failed: ${error.message}`,
              instance: `urn:parsecast:req:${requestId}`,
            }));
          }
          
          logger.error("lemonfox-generation-exception", {
            error: errorToLog(error),
          });
          throw new GenerateAudioResponseError(problem({
            type: "urn:parsecast:problems:lemonfox-generation",
            title: "Lemonfox TTS generation failed",
            status: 500,
            detail: error instanceof Error ? error.message : "Unknown Lemonfox error",
            instance: `urn:parsecast:req:${requestId}`,
          }));
        }
      } else {
        // Use Gemini for podcast
        try {
          return await callGeminiAudio(
            geminiApiKey,
            input.redditPost,
            effectiveVoiceId,
            input.geminiTextModel,
            input.geminiTtsModel,
            input.generationMode,
            input.speakerVoiceConfigs,
            logger,
            undefined,
            {
              nsfwAllowed,
              onTranscriptSafetyAssessed: (assessment) => {
                transcriptSafetyAssessment = assessment;
                logger.info("generation-safety-assessed", {
                  containsSwearing: assessment.containsSwearing,
                  isNsfw: assessment.isNsfw,
                  nsfwAllowed,
                });
              },
            }
          );
        } catch (error) {
          if (error instanceof GeminiNsfwBlockedError) {
            transcriptSafetyAssessment = error.assessment;
            const entitlementSource = parseEntitlementSource(entitlement.source);
            if (!entitlementSource) {
              logger.error("request-content-policy-refund-source-invalid", {
                source: entitlement.source,
                requiredCredits: entitlement.requiredCredits,
                canonicalRequestId: input.canonicalRequestId,
              });
              throw new GenerateAudioResponseError(problem({
                type: "urn:parsecast:problems:nsfw-refund-failed",
                title: "NSFW content blocked",
                status: 500,
                detail: "This content was blocked by safety policy, but refund metadata was invalid.",
                instance: `urn:parsecast:req:${requestId}`,
              }));
            }

            let refundResult: Awaited<ReturnType<typeof refundConsumedEntitlement>>;
            try {
              refundResult = await refundConsumedEntitlement({
                authContext,
                canonicalRequestId: input.canonicalRequestId,
                source: entitlementSource,
                requiredCredits: entitlement.requiredCredits,
                logger,
              });
            } catch (refundError) {
              logger.error("request-content-policy-refund-failed", {
                source: entitlementSource,
                requiredCredits: entitlement.requiredCredits,
                canonicalRequestId: input.canonicalRequestId,
                error: errorToLog(refundError),
              });
              throw new GenerateAudioResponseError(problem({
                type: "urn:parsecast:problems:nsfw-refund-failed",
                title: "NSFW content blocked",
                status: 500,
                detail: "This content was blocked by safety policy, but the entitlement refund failed.",
                instance: `urn:parsecast:req:${requestId}`,
              }));
            }

            logger.warn("request-content-policy-blocked", {
              source: entitlementSource,
              requiredCredits: entitlement.requiredCredits,
              canonicalRequestId: input.canonicalRequestId,
              containsSwearing: error.assessment.containsSwearing,
              isNsfw: error.assessment.isNsfw,
              refundApplied: refundResult.refunded,
              refundReason: refundResult.reason,
            });
            const detail = refundResult.refunded
              ? "This request was blocked for NSFW content. Your credit was refunded."
              : "This request was blocked for NSFW content. No additional credit was consumed.";
            throw new GenerateAudioResponseError(problem({
              type: "urn:parsecast:problems:nsfw-content-blocked",
              title: "NSFW content blocked",
              status: 422,
              detail,
              instance: `urn:parsecast:req:${requestId}`,
              code: "nsfw-content-blocked",
            }));
          }

          const detail = error instanceof Error ? error.message : "Unknown Gemini error.";
          logger.error("request-gemini-failed", {
            detail,
            redditUrlHashPrefix: redditUrlHash.slice(0, 12),
            error: errorToLog(error),
            textModel: geminiTextModel,
            ttsModel: geminiTtsModel,
            requestedVoiceId,
          });
          throw new GenerateAudioResponseError(problem({
            type:
              detail === "upstream-gemini-timeout"
                ? "urn:parsecast:problems:upstream-gemini-timeout"
                : "urn:parsecast:problems:gemini-generation",
            title: "Gemini generation failed",
            status: detail === "upstream-gemini-timeout" ? 504 : 500,
            detail,
            instance: `urn:parsecast:req:${requestId}`,
          }));
        }
      }
    },
    persistEpisode: async ({ input, selectedVoiceId, postProcessedAudio, cache }) => {
      const effectiveVoiceId = input.generationMode === "podcast"
        ? input.podcastHostVoiceId ?? selectedVoiceId
        : selectedVoiceId;
      const generationStorageBucket = storageBucket;

      const cacheSelectionState = await cacheSelectionStatePromise;
      const generationProvenance: CacheProvenance = cacheSelectionState.archiveMissRegeneration
        ? "archive_miss_regenerated"
        : cacheSelectionState.hasAnyCache || cacheSelectionState.shouldGenerateRequestedVariant
          ? "variant_generated"
          : "canonical_generated";
      const resolvedVariantGenerationReason =
        cache.variantGenerationReason ?? (generationProvenance === "canonical_generated" ? null : "requested-voice-missing");

      const extension = extensionForMimeType(postProcessedAudio.mimeType);
      const storagePath = buildStoragePath({
        redditUrlHash,
        voiceId: effectiveVoiceId,
        modelId: generationMode === "narration" ? generationModelId : geminiTtsModel,
        promptVersion: effectivePromptVersion,
        extension,
      });
      logger.info("storage-upload-start", {
        bucket: generationStorageBucket,
        path: storagePath,
        contentType: postProcessedAudio.mimeType,
        byteLength: postProcessedAudio.bytes.byteLength,
      });

      const uploadStartedAt = performance.now();
      const { error: uploadError } = await authContext.serviceClient.storage
        .from(generationStorageBucket)
        .upload(storagePath, postProcessedAudio.bytes, {
          contentType: postProcessedAudio.mimeType,
          upsert: true,
        });

      if (uploadError) {
        logger.error("storage-upload-failed", {
          durationMs: elapsedMs(uploadStartedAt),
          bucket: generationStorageBucket,
          path: storagePath,
          errorMessage: uploadError.message,
        });
        throw new GenerateAudioResponseError(problem({
          type: "urn:parsecast:problems:storage-upload",
          title: "Storage upload failed",
          status: 500,
          detail: uploadError.message,
          instance: `urn:parsecast:req:${requestId}`,
        }));
      }
      logger.info("storage-upload-success", {
        durationMs: elapsedMs(uploadStartedAt),
        path: storagePath,
      });

      const { data: publicUrlData, error: publicUrlError } = await authContext.serviceClient.storage.from(generationStorageBucket).createSignedUrl(storagePath ?? "", 60);
      logger.debug("storage-public-url-created", {
        bucket: generationStorageBucket,
        path: storagePath,
        publicUrl: sanitizeUrl(publicUrlData?.signedUrl ?? publicUrlData?.publicUrl),
      });

      const canonicalUrlForResponse = redditPost.canonicalUrl;
      const episodeInsertStartedAt = performance.now();
      const episodeInsertPayload: Record<string, unknown> = {
        reddit_url: canonicalUrlForResponse,
        reddit_url_hash: redditUrlHash,
        subreddit: redditPost.subreddit,
        title: redditPost.title,
        source_post_id: redditPost.sourcePostId,
        source_author: redditPost.author,
        audio_url: publicUrlData?.signedUrl ?? publicUrlData?.publicUrl,
        audio_mime_type: postProcessedAudio.mimeType,
        duration_seconds: null,
        voice_id: effectiveVoiceId,
        generation_mode: generationMode,
        podcast_host_voice_id: generationMode === "podcast" ? podcastHostVoiceId : null,
        podcast_guest_voice_id: generationMode === "podcast" ? podcastGuestVoiceId : null,
        generation_model: generationModelId,
        generation_prompt_version: effectivePromptVersion,
        content_fingerprint: generationMode === "narration"
          ? `${redditUrlHash}:${effectiveVoiceId}:${generationMode}:${generationModelId}:${effectivePromptVersion}:${geminiTextModel}`
          : `${redditUrlHash}:${effectiveVoiceId}:${generationMode}:${podcastHostVoiceId ?? "none"}:${podcastGuestVoiceId ?? "none"}:${geminiTextModel}:${geminiTtsModel}:${effectivePromptVersion}`,
        contains_swearing: transcriptSafetyAssessment.containsSwearing,
        contains_nsfw: transcriptSafetyAssessment.isNsfw,
        storage_bucket: generationStorageBucket,
        storage_path: storagePath,
        cache_provenance: generationProvenance,
        variant_generation_reason: resolvedVariantGenerationReason,
        cache_hit_count: 0,
        last_accessed_at: new Date().toISOString(),
        last_cache_hit_at: null,
      };
      let { data: insertedEpisode, error: insertEpisodeError } = await authContext.serviceClient
        .from("episodes")
        .insert(episodeInsertPayload)
        .select("*")
        .single<EpisodeRecord>();

      if (insertEpisodeError?.code === "PGRST204") {
        logger.warn("episode-insert-schema-fallback", {
          errorMessage: insertEpisodeError.message,
          errorCode: insertEpisodeError.code ?? null,
          errorDetails: insertEpisodeError.details ?? null,
          errorHint: insertEpisodeError.hint ?? null,
        });
        const legacyPayload: Record<string, unknown> = {
          reddit_url: canonicalUrlForResponse,
          reddit_url_hash: redditUrlHash,
          subreddit: redditPost.subreddit,
          title: redditPost.title,
          source_post_id: redditPost.sourcePostId,
          source_author: redditPost.author,
          audio_url: publicUrlData?.signedUrl ?? publicUrlData?.publicUrl,
          audio_mime_type: postProcessedAudio.mimeType,
          duration_seconds: null,
          voice_id: effectiveVoiceId,
          generation_mode: generationMode,
          podcast_host_voice_id: generationMode === "podcast" ? podcastHostVoiceId : null,
          podcast_guest_voice_id: generationMode === "podcast" ? podcastGuestVoiceId : null,
          generation_model: generationModelId,
          generation_prompt_version: effectivePromptVersion,
          content_fingerprint: generationMode === "narration"
            ? `${redditUrlHash}:${effectiveVoiceId}:${generationMode}:${generationModelId}:${effectivePromptVersion}`
            : `${redditUrlHash}:${effectiveVoiceId}:${generationMode}:${podcastHostVoiceId ?? "none"}:${podcastGuestVoiceId ?? "none"}:${geminiTextModel}:${geminiTtsModel}:${effectivePromptVersion}`,
          cache_hit_count: 0,
        };
        const legacyInsert = await authContext.serviceClient
          .from("episodes")
          .insert(legacyPayload)
          .select("*")
          .single<EpisodeRecord>();
        insertedEpisode = legacyInsert.data ?? null;
        insertEpisodeError = legacyInsert.error;
      }

      let resolvedEpisode = insertedEpisode ?? null;
      if (insertEpisodeError || !insertedEpisode) {
        const collisionDetails = `${insertEpisodeError?.details ?? ""} ${insertEpisodeError?.message ?? ""}`.toLowerCase();
        const isUniqueCollision = insertEpisodeError?.code === "23505";
        if (!isUniqueCollision) {
          logger.error("episode-insert-failed", {
            durationMs: elapsedMs(episodeInsertStartedAt),
            errorMessage: insertEpisodeError?.message ?? "Unknown episode insert error.",
            errorCode: insertEpisodeError?.code ?? null,
            errorDetails: insertEpisodeError?.details ?? null,
            errorHint: insertEpisodeError?.hint ?? null,
          });
          throw new GenerateAudioResponseError(problem({
            type: "urn:parsecast:problems:episode-insert",
            title: "Episode insert failed",
            status: 500,
            detail: insertEpisodeError?.message ?? "Unknown episode insert error.",
            instance: `urn:parsecast:req:${requestId}`,
          }));
        }

        logger.warn("episode-insert-hash-collision", {
          durationMs: elapsedMs(episodeInsertStartedAt),
          redditUrlHashPrefix: redditUrlHash.slice(0, 12),
          errorMessage: insertEpisodeError?.message ?? null,
          errorCode: insertEpisodeError?.code ?? null,
          collisionDetails,
        });

        const cacheLookupAfterCollisionStartedAt = performance.now();
        const { data: variantCollisionEpisode, error: variantCollisionLookupError } = await authContext.serviceClient
          .from("episodes")
          .select("*")
          .eq("reddit_url_hash", redditUrlHash)
          .eq("voice_id", effectiveVoiceId)
          .eq("generation_model", generationModelId)
          .eq("generation_prompt_version", effectivePromptVersion)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle<EpisodeRecord>();

        let collisionEpisode = variantCollisionEpisode ?? null;
        let collisionLookupError = variantCollisionLookupError;
        if (!collisionEpisode) {
          const fallbackLookup = await authContext.serviceClient
            .from("episodes")
            .select("*")
            .eq("reddit_url_hash", redditUrlHash)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle<EpisodeRecord>();
          collisionEpisode = fallbackLookup.data ?? null;
          collisionLookupError = fallbackLookup.error;
        }

        if (collisionLookupError || !collisionEpisode) {
          logger.error("episode-collision-lookup-failed", {
            durationMs: elapsedMs(cacheLookupAfterCollisionStartedAt),
            redditUrlHashPrefix: redditUrlHash.slice(0, 12),
            errorMessage: collisionLookupError?.message ?? "No episode found after collision.",
            errorCode: collisionLookupError?.code ?? null,
            errorDetails: collisionLookupError?.details ?? null,
            errorHint: collisionLookupError?.hint ?? null,
          });
          throw new GenerateAudioResponseError(problem({
            type: "urn:parsecast:problems:episode-insert",
            title: "Episode insert failed",
            status: 500,
            detail: insertEpisodeError?.message ?? "Could not recover from episode insert collision.",
            instance: `urn:parsecast:req:${requestId}`,
          }));
        }

        resolvedEpisode = collisionEpisode;
      }

      if (!resolvedEpisode) {
        throw new GenerateAudioResponseError(problem({
          type: "urn:parsecast:problems:episode-insert",
          title: "Episode insert failed",
          status: 500,
          detail: "Episode insert returned no record.",
          instance: `urn:parsecast:req:${requestId}`,
        }));
      }

      logger.info("episode-persisted-success", {
        durationMs: elapsedMs(episodeInsertStartedAt),
        episodeId: resolvedEpisode.id,
        postId: resolvedEpisode.source_post_id,
        voiceId: resolvedEpisode.voice_id,
        cacheProvenance: resolvedEpisode.cache_provenance,
      });

      return {
        episode: resolvedEpisode,
        generationStorageBucket,
        generationStoragePath: storagePath,
        generationProvenance,
        generationStartedAt: generationStartedAt ?? performance.now(),
        recoveredFromHashCollision: Boolean(insertEpisodeError && !insertedEpisode),
      };
    },
    commitQuotaUsage: async ({ entitlement, persistedEpisode }) => {
      const resolvedEpisode = persistedEpisode.episode;
      const responseCacheResult: "hit" | "miss" = persistedEpisode.recoveredFromHashCollision ? "hit" : "miss";
      const selectedResponseVoiceId = resolvedEpisode.voice_id;
      const voiceOverriddenByRecoveredCache = selectedResponseVoiceId !== requestedVoiceId;
      const responseStorageBucket = resolvedEpisode.storage_bucket ?? persistedEpisode.generationStorageBucket;
      const responseStoragePath = resolvedEpisode.storage_path ?? persistedEpisode.generationStoragePath;
      const responseCacheProvenance: CacheProvenance =
        responseCacheResult === "hit"
          ? inferCacheHitProvenance(requestedVoiceId, selectedResponseVoiceId)
          : resolvedEpisode.cache_provenance ?? persistedEpisode.generationProvenance;

      if (persistedEpisode.recoveredFromHashCollision) {
        const recoveredAccessTimestamp = new Date().toISOString();
        const { error: recoveredCacheHitUpdateError } = await authContext.serviceClient
          .from("episodes")
          .update({
            cache_hit_count: (resolvedEpisode.cache_hit_count ?? 0) + 1,
            last_accessed_at: recoveredAccessTimestamp,
            last_cache_hit_at: recoveredAccessTimestamp,
          })
          .eq("id", resolvedEpisode.id);

        if (recoveredCacheHitUpdateError) {
          logger.warn("recovered-cache-hit-count-update-failed", {
            episodeId: resolvedEpisode.id,
            errorMessage: recoveredCacheHitUpdateError.message,
            errorCode: recoveredCacheHitUpdateError.code ?? null,
            errorDetails: recoveredCacheHitUpdateError.details ?? null,
            errorHint: recoveredCacheHitUpdateError.hint ?? null,
          });
        } else {
          resolvedEpisode.cache_hit_count = (resolvedEpisode.cache_hit_count ?? 0) + 1;
          resolvedEpisode.last_accessed_at = recoveredAccessTimestamp;
          resolvedEpisode.last_cache_hit_at = recoveredAccessTimestamp;
        }
      } else if (!resolvedEpisode.last_accessed_at) {
        resolvedEpisode.last_accessed_at = new Date().toISOString();
      }

      if (
        !resolvedEpisode.cache_provenance ||
        resolvedEpisode.cache_provenance === "canonical_generated" ||
        resolvedEpisode.cache_provenance === "variant_generated" ||
        resolvedEpisode.cache_provenance === "archive_miss_regenerated"
      ) {
        resolvedEpisode.cache_provenance = responseCacheProvenance;
      }

      if (!resolvedEpisode.storage_bucket) {
        resolvedEpisode.storage_bucket = responseStorageBucket;
      }
      if (!resolvedEpisode.storage_path) {
        resolvedEpisode.storage_path = responseStoragePath;
      }

      const cacheHitLibraryAdd = await ensureCacheHitEpisodeInLibrary({
        authContext,
        episodeId: resolvedEpisode.id,
        logger,
        logEvent: "user-library-upsert-failed",
      });

      if (authContext.isAnonymous) {
        logger.debug("profile-backed-postprocess-skipped-anonymous", {
          episodeId: resolvedEpisode.id,
        });
      }

      const cacheHitRefund =
        responseCacheResult === "hit"
          ? await resolveCacheHitRefund({
              authContext,
              canonicalRequestId,
              source: parseEntitlementSource(entitlement.source),
              requiredCredits: entitlement.requiredCredits,
              logger,
              logEvent: "request-cache-hit-refund-failed",
            })
          : undefined;

      const latencyMs = Math.round(performance.now() - persistedEpisode.generationStartedAt);
      const generationEventPayload: Record<string, unknown> = {
        request_id: canonicalRequestId,
        reddit_url_hash: redditUrlHash,
        cache_result: responseCacheResult,
        http_status: 200,
        latency_ms: latencyMs,
        model_used: generationModelId,
        cache_provenance: responseCacheProvenance,
      };
      if (authContext.isAnonymous) {
        generationEventPayload.device_id = anonymousDeviceId;
      } else {
        generationEventPayload.user_id = authContext.userId;
      }
      let { error: generationEventInsertError } = authContext.isAnonymous
        ? await authContext.serviceClient.from("anonymous_generation_events").insert(generationEventPayload)
        : await authContext.serviceClient.from("generation_events").insert(generationEventPayload);

      if (generationEventInsertError?.code === "PGRST204") {
        const legacyGenerationEventPayload: Record<string, unknown> = {
          request_id: canonicalRequestId,
          reddit_url_hash: redditUrlHash,
          cache_result: responseCacheResult,
          http_status: 200,
          latency_ms: latencyMs,
          model_used: generationModelId,
        };
        if (authContext.isAnonymous) {
          legacyGenerationEventPayload.device_id = anonymousDeviceId;
        } else {
          legacyGenerationEventPayload.user_id = authContext.userId;
        }
        logger.warn("generation-event-schema-fallback", {
          errorMessage: generationEventInsertError.message,
          errorCode: generationEventInsertError.code ?? null,
          errorDetails: generationEventInsertError.details ?? null,
          errorHint: generationEventInsertError.hint ?? null,
          isAnonymous: authContext.isAnonymous,
        });
        const legacyInsert = authContext.isAnonymous
          ? await authContext.serviceClient.from("anonymous_generation_events").insert(legacyGenerationEventPayload)
          : await authContext.serviceClient.from("generation_events").insert(legacyGenerationEventPayload);
        generationEventInsertError = legacyInsert.error;
      }

      if (generationEventInsertError) {
        logger.warn(authContext.isAnonymous ? "anonymous-generation-event-insert-failed" : "generation-event-insert-failed", {
          cache: responseCacheResult,
          errorMessage: generationEventInsertError.message,
          errorCode: generationEventInsertError.code ?? null,
          errorDetails: generationEventInsertError.details ?? null,
          errorHint: generationEventInsertError.hint ?? null,
        });
      }

      return {
        cacheResult: responseCacheResult,
        selectedVoiceId: selectedResponseVoiceId,
        voiceOverriddenByCache: voiceOverriddenByRecoveredCache,
        storageBucket: responseStorageBucket,
        storagePath: responseStoragePath ?? null,
        cacheProvenance: responseCacheProvenance,
        latencyMs,
        ...(cacheHitRefund
          ? {
              cacheHitRefund,
              cacheHitLibraryAdd,
            }
          : {}),
      };
    },
  });

  const engineInput = {
    requestId,
    canonicalRequestId,
    canonicalUrl: canonicalResolution.canonicalUrl,
    redditUrlHash,
    redditPost,
    requestedVoiceId,
    generationMode,
    podcastHostVoiceId: generationMode === "podcast" ? podcastHostVoiceId : null,
    podcastGuestVoiceId: generationMode === "podcast" ? podcastGuestVoiceId : null,
    geminiTextModel,
    geminiTtsModel,
    promptVersion: effectivePromptVersion,
    speakerVoiceConfigs,
    requiredCredits,
  };

  let engineResult:
    | Awaited<ReturnType<typeof generationEngine.execute>>
    | null = null;
  try {
    engineResult = await generationEngine.execute(engineInput);
  } catch (error) {
    if (error instanceof GenerationEngineError) {
      if (error.originalError instanceof GenerateAudioResponseError) {
        return error.originalError.response;
      }

      if (error.stage === "ai_generation" && error.message === "GEMINI_API_KEY is missing.") {
        logger.error("request-missing-gemini-key", {
          cacheMode,
          voiceGenerationAllowedOnCacheHit,
        });
        return problem({
          type: "urn:parsecast:problems:server-config",
          title: "Missing server configuration",
          status: 500,
          detail: "GEMINI_API_KEY is missing.",
          instance: `urn:parsecast:req:${requestId}`,
        });
      }

      logger.error("generation-engine-stage-failed", {
        stage: error.stage,
        detail: error.message,
        error: errorToLog(error.originalError),
      });
      return problem({
        type: "urn:parsecast:problems:generation-engine",
        title: "Generation engine failed",
        status: 500,
        detail: error.message,
        instance: `urn:parsecast:req:${requestId}`,
      });
    }

    throw error;
  }

  if (!engineResult) {
    return problem({
      type: "urn:parsecast:problems:generation-engine",
      title: "Generation engine failed",
      status: 500,
      detail: "Generation engine returned no result.",
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  if (engineResult.status === "entitlement_denied") {
    const denied = toEntitlementDeniedResponseFromEngine(engineResult.entitlement);
    return createEntitlementDeniedResponse(denied, requestId, request);
  }

  const cacheSelectionState = await cacheSelectionStatePromise;

  if (engineResult.status === "cache_hit") {
    const cachedEpisode = engineResult.cache.episode;
    const cacheProvenanceResult = inferCacheHitProvenance(requestedVoiceId, cachedEpisode.voice_id);
    const accessTimestamp = new Date().toISOString();
    const canonicalUrlForResponse = redditPost.canonicalUrl;
    const fallbackCreatedAt = new Date().toISOString();

    const responseEpisode = toEpisodeSummaryRecord({
      id: cachedEpisode.id,
      canonicalUrl: canonicalUrlForResponse,
      redditUrlHash,
      subreddit: cachedEpisode.subreddit ?? redditPost.subreddit ?? "r/unknown",
      title: cachedEpisode.title ?? redditPost.title ?? "Unknown",
      sourcePostId: cachedEpisode.source_post_id ?? null,
      sourceAuthor: cachedEpisode.source_author ?? redditPost.author ?? "unknown",
      audioUrl: cachedEpisode.audio_url ?? "",
      audioMimeType: cachedEpisode.audio_mime_type ?? "audio/wav",
      durationSeconds: cachedEpisode.duration_seconds ?? null,
      voiceId: cachedEpisode.voice_id ?? requestedVoiceId,
      generationModel: cachedEpisode.generation_model ?? generationModelId,
      generationMode: cachedEpisode.generation_mode ?? "narration",
      podcastHostVoiceId: cachedEpisode.podcast_host_voice_id ?? null,
      podcastGuestVoiceId: cachedEpisode.podcast_guest_voice_id ?? null,
      generationPromptVersion: cachedEpisode.generation_prompt_version ?? PROMPT_VERSION,
      contentFingerprint: cachedEpisode.content_fingerprint ?? null,
      storageBucket: cachedEpisode.storage_bucket ?? DEFAULT_STORAGE_BUCKET,
      storagePath: cachedEpisode.storage_path ?? null,
      cacheProvenance: cachedEpisode.cache_provenance ?? cacheProvenanceResult,
      variantGenerationReason: cachedEpisode.variant_generation_reason ?? null,
      cacheHitCount: cachedEpisode.cache_hit_count ?? 0,
      lastAccessedAt: cachedEpisode.last_accessed_at ?? accessTimestamp,
      lastCacheHitAt: cachedEpisode.last_cache_hit_at ?? accessTimestamp,
      createdAt: cachedEpisode.created_at ?? fallbackCreatedAt,
    });
    const cacheHitRefund = await resolveCacheHitRefund({
      authContext,
      canonicalRequestId,
      source: parseEntitlementSource(engineResult.entitlement.source),
      requiredCredits: engineResult.entitlement.requiredCredits,
      logger,
      logEvent: "request-cache-hit-refund-failed",
    });
    const cacheHitLibraryAdd = await ensureCacheHitEpisodeInLibrary({
      authContext,
      episodeId: responseEpisode.id,
      logger,
      logEvent: "cache-hit-user-library-upsert-failed",
    });
    const cacheHitDetail = buildCacheHitDetail({
      refund: cacheHitRefund,
      libraryAdd: cacheHitLibraryAdd,
    });

    const response = buildSuccessResponse({
      cache: "hit",
      canonicalUrl: canonicalUrlForResponse,
      redditUrlHash,
      episode: responseEpisode,
      usage: {
        charsUsedToday: engineResult.quota.charsUsedToday,
        baseCharLimit: engineResult.quota.baseCharLimit,
        adRewardChars: engineResult.quota.adRewardChars,
        totalBudgetChars: engineResult.quota.totalBudgetChars,
        remainingChars: engineResult.quota.remainingChars,
        resetAt: engineResult.quota.resetAt,
      },
      cachePolicy: {
        mode: cacheSelectionState.cacheMode,
        requestedVoiceId,
        selectedVoiceId: responseEpisode.voice_id ?? requestedVoiceId,
        voiceOverriddenByCache: responseEpisode.voice_id !== requestedVoiceId,
      },
      cacheProvenance: {
        result: cacheProvenanceResult,
        requestedVoiceId,
        selectedVoiceId: responseEpisode.voice_id,
        hadExistingStory: engineResult.cache.hadExistingStory,
        storageBucket: responseEpisode.storage_bucket,
        storagePath: responseEpisode.storage_path ?? null,
      },
      cacheHit: {
        detail: cacheHitDetail,
        refund: cacheHitRefund,
        libraryAdd: cacheHitLibraryAdd,
      },
    });

    logger.info("request-success", {
      cache: "hit",
      totalDurationMs: elapsedMs(requestStartedAt),
      selectedEpisodeId: response.episode.id,
      requestedVoiceId,
      selectedVoiceId: response.cachePolicy.selectedVoiceId,
      voiceOverriddenByCache: response.cachePolicy.voiceOverriddenByCache,
      cacheProvenance: response.cacheProvenance.result,
      refundApplied: cacheHitRefund.refunded,
      refundReason: cacheHitRefund.reason,
      libraryAddReason: cacheHitLibraryAdd.reason,
    });

    return json(response, 200, {
      "x-parsecast-request-id": requestId,
    });
  }

  const generatedEpisode = engineResult.persistedEpisode.episode;
  if (generatedEpisode.contains_swearing === undefined || generatedEpisode.contains_swearing === null) {
    generatedEpisode.contains_swearing = transcriptSafetyAssessment.containsSwearing;
  }
  if (generatedEpisode.contains_nsfw === undefined || generatedEpisode.contains_nsfw === null) {
    generatedEpisode.contains_nsfw = transcriptSafetyAssessment.isNsfw;
  }
  const quotaCommit = engineResult.quotaCommit;
  const recoveredCacheHitMetadata =
    quotaCommit.cacheResult === "hit" && quotaCommit.cacheHitRefund && quotaCommit.cacheHitLibraryAdd
      ? {
          detail: buildCacheHitDetail({
            refund: quotaCommit.cacheHitRefund,
            libraryAdd: quotaCommit.cacheHitLibraryAdd,
          }),
          refund: quotaCommit.cacheHitRefund,
          libraryAdd: quotaCommit.cacheHitLibraryAdd,
        }
      : undefined;
  const response = buildSuccessResponse({
    cache: quotaCommit.cacheResult,
    canonicalUrl: redditPost.canonicalUrl,
    redditUrlHash,
    episode: generatedEpisode,
    usage: {
      charsUsedToday: engineResult.quota.charsUsedToday,
      baseCharLimit: engineResult.quota.baseCharLimit,
      adRewardChars: engineResult.quota.adRewardChars,
      totalBudgetChars: engineResult.quota.totalBudgetChars,
      remainingChars: engineResult.quota.remainingChars,
      resetAt: engineResult.quota.resetAt,
    },
    cachePolicy: {
      mode: cacheSelectionState.cacheMode,
      requestedVoiceId,
      selectedVoiceId: quotaCommit.selectedVoiceId,
      voiceOverriddenByCache: quotaCommit.voiceOverriddenByCache,
    },
    cacheProvenance: {
      result: quotaCommit.cacheProvenance,
      requestedVoiceId,
      selectedVoiceId: quotaCommit.selectedVoiceId,
      hadExistingStory: cacheSelectionState.hasAnyCache,
      storageBucket: quotaCommit.storageBucket,
      storagePath: quotaCommit.storagePath,
    },
    cacheHit: recoveredCacheHitMetadata,
  });

  logger.info("request-success", {
    cache: quotaCommit.cacheResult,
    totalDurationMs: elapsedMs(requestStartedAt),
    generationDurationMs: quotaCommit.latencyMs,
    episodeId: generatedEpisode.id,
    modelUsed: generationModelId,
    cacheProvenance: response.cacheProvenance.result,
  });

  return json(response, 200, {
    "x-parsecast-request-id": requestId,
  });
}
