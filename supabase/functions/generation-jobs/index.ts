import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import type { AuthContext } from "../_shared/auth.ts";
import { requireAnonymousDeviceId, requireAuthContext } from "../_shared/auth.ts";
import { getConfigValue } from "../_shared/config.ts";
import {
  ALLOWED_GEMINI_TEXT_MODELS,
  ALLOWED_GEMINI_TTS_MODELS,
  DEFAULT_GEMINI_TEXT_MODEL,
  DEFAULT_GEMINI_TTS_MODEL,
  resolveGeminiTextModel,
  resolveGeminiTtsModel,
} from "../_shared/gemini-models.ts";
import {
  GenerationEngine,
  GenerationEngineError,
  type GenerationCacheLookupResult,
  type GenerationEntitlementDecision,
  type GenerationEngineInput,
  type GenerationEngineResult,
  type GenerationQuotaSnapshot,
} from "../_shared/generation-engine.ts";
import {
  callGeminiAudio,
  GeminiNsfwBlockedError,
  type GeminiRedditPayload,
  type GeminiSpeakerVoiceConfig,
  type GeminiTranscriptSafetyAssessment,
} from "../_shared/gemini.ts";
import { refundConsumedEntitlement } from "../_shared/entitlement-refund.ts";
import { handleCors, json, problem } from "../_shared/http.ts";
import { normalizeRedditUrl } from "../_shared/reddit-url.ts";
import { looksLikeRedditShareToken, resolveRedditShareUrlToCanonicalPostUrl } from "../_shared/reddit-share.ts";
import { initSentry, serveWithSentry } from "../_shared/sentry.ts";
import { createRequestLogger, elapsedMs, errorToLog, sanitizeUrl } from "../_shared/log.ts";
import { z } from "npm:zod@3.24.1";

type GenerationMode = "narration" | "podcast";
type GenerationJobStatus = "pending" | "in_progress" | "succeeded" | "failed";
type GenerationJobTriggerSource = "home" | "search";

interface GenerationJobCreateResponse {
  requestId: string;
  accepted: boolean;
  job: {
    id: string;
    status: GenerationJobStatus;
    generationMode: GenerationMode;
    requestedVoiceId: string;
    podcastHostVoiceId: string | null;
    podcastGuestVoiceId: string | null;
    createdAt: string;
  };
}

interface GenerationJobListResponse {
  fetchedAt: string;
  jobs: Array<{
    id: string;
    status: GenerationJobStatus;
    generationMode: GenerationMode;
    requestedVoiceId: string;
    podcastHostVoiceId: string | null;
    podcastGuestVoiceId: string | null;
    canonicalUrl: string;
    redditUrlHash: string;
    triggerSource: GenerationJobTriggerSource;
    requestId: string | null;
    episodeId: string | null;
    errorMessage: string | null;
    retryable: boolean;
    createdAt: string;
    startedAt: string | null;
    completedAt: string | null;
  }>;
}

interface GenerationJobRow {
  id: string;
  actor_type: "user" | "anonymous";
  actor_key: string;
  user_id: string | null;
  anonymous_device_id: string | null;
  request_id: string;
  canonical_url: string;
  reddit_url_hash: string;
  requested_voice_id: string;
  generation_mode: GenerationMode;
  podcast_host_voice_id: string | null;
  podcast_guest_voice_id: string | null;
  trigger_source: GenerationJobTriggerSource;
  status: GenerationJobStatus;
  episode_id: string | null;
  error_message: string | null;
  retryable: boolean;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
  updated_at: string;
}

type EntitlementSource = "subscription_credit" | "trial" | "credit" | "rewarded_ad";
type EntitlementDenyReason = "no_trial" | "no_credits" | "not_premium" | "device_trial_exhausted";
type CachePolicyMode = "return_cached_any_voice" | "match_requested_voice" | "prefer_requested_voice_with_budget_guard";
type StorageTier = "hot" | "warm" | "archive";
type CacheProvenance =
  | "exact_voice_hit"
  | "fallback_voice_hit"
  | "variant_generated"
  | "canonical_generated"
  | "archive_miss_regenerated";

interface EntitlementAllowedPayload {
  allowed: true;
  source: EntitlementSource;
  required_credits: 1 | 2;
  subscription_credits: number;
  trial_remaining: number;
  credit_balance: number;
  is_premium: boolean;
}

interface EntitlementDeniedPayload {
  allowed: false;
  reason: EntitlementDenyReason;
  required_credits: 1 | 2;
  subscription_credits: number;
  trial_remaining: number;
  credit_balance: number;
  is_premium: boolean;
}

type EntitlementCheckPayload = EntitlementAllowedPayload | EntitlementDeniedPayload;

interface RedditGenerationPayload extends GeminiRedditPayload {
  sourcePostId: string | null;
}

interface UsageQuotaCounterRow {
  daily_chars_used?: number;
  daily_char_limit?: number;
  ad_reward_chars?: number;
  last_reset_at?: string;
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
  generation_mode?: GenerationMode | null;
  podcast_host_voice_id?: string | null;
  podcast_guest_voice_id?: string | null;
  generation_model: string;
  generation_prompt_version: string;
  content_fingerprint?: string | null;
  storage_tier?: StorageTier;
  storage_bucket?: string;
  storage_path?: string | null;
  cache_provenance?: CacheProvenance;
  variant_generation_reason?: string | null;
  cache_hit_count?: number;
  last_accessed_at?: string;
  last_cache_hit_at?: string | null;
  contains_swearing?: boolean | null;
  contains_nsfw?: boolean | null;
  created_at: string;
}

interface PersistedEpisodeResult {
  episode: EpisodeRecord;
  cacheResult: "hit" | "miss";
  storageTier: StorageTier;
  storageBucket: string;
  storagePath: string | null;
}

interface QuotaCommitResult {
  insertedGenerationEvent: boolean;
}

interface GenerationRuntimeConfig {
  cacheMode: CachePolicyMode;
  requestedVoiceVariantGenerationEnabled: boolean;
  voiceGenerationAllowedOnCacheHit: boolean;
  nsfwAllowed: boolean;
  maxVoiceVariantsPerStory: number;
  storageGenerationTier: StorageTier;
  storageHotBucket: string;
  storageWarmBucket: string;
  storageArchiveBucket: string;
  geminiTextModel: string;
  geminiTtsModel: string;
  generationModelId: string;
  promptVersion: string;
  speakerVoiceConfigs: GeminiSpeakerVoiceConfig[] | null;
  requiredCredits: 1 | 2;
}

interface ActorContext {
  actorType: "user" | "anonymous";
  actorKey: string;
  userId: string | null;
  anonymousDeviceId: string | null;
}

const FUNCTION_NAME = "generation-jobs";
const DEFAULT_VOICE = "Puck";
const DEFAULT_LIST_LIMIT = 20;
const MAX_LIST_LIMIT = 50;
const DEFAULT_STORAGE_BUCKET = "audio_cache";
const PROMPT_VERSION = "v2";
const PODCAST_PROMPT_VERSION = "v3-podcast";
const ENTITLEMENT_CHECK_TIMEOUT_MS = 8_000;
const REDDIT_FETCH_TIMEOUT_MS = 10_000;
const REDDIT_SHARE_RESOLUTION_ERROR_DETAIL =
  "Could not resolve this Reddit share link. Open the post in Reddit, copy the full /comments/... URL, and try again.";
const GENERATION_JOB_STATUSES = ["pending", "in_progress", "succeeded", "failed"] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object";
}

function readOptionalString(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseGenerationMode(value: unknown): GenerationMode {
  return value === "podcast" ? "podcast" : "narration";
}

function parseTriggerSource(value: unknown): GenerationJobTriggerSource {
  return value === "search" ? "search" : "home";
}

function toGenerationJobCreateResponse(job: GenerationJobRow): GenerationJobCreateResponse {
  return {
    requestId: job.request_id,
    accepted: true,
    job: {
      id: job.id,
      status: job.status,
      generationMode: job.generation_mode,
      requestedVoiceId: job.requested_voice_id,
      podcastHostVoiceId: job.podcast_host_voice_id,
      podcastGuestVoiceId: job.podcast_guest_voice_id,
      createdAt: job.created_at,
    },
  };
}

function toGenerationJobListItem(job: GenerationJobRow): GenerationJobListResponse["jobs"][number] {
  return {
    id: job.id,
    status: job.status,
    generationMode: job.generation_mode,
    requestedVoiceId: job.requested_voice_id,
    podcastHostVoiceId: job.podcast_host_voice_id,
    podcastGuestVoiceId: job.podcast_guest_voice_id,
    canonicalUrl: job.canonical_url,
    redditUrlHash: job.reddit_url_hash,
    triggerSource: job.trigger_source,
    requestId: job.request_id,
    episodeId: job.episode_id,
    errorMessage: job.error_message,
    retryable: job.retryable,
    createdAt: job.created_at,
    startedAt: job.started_at,
    completedAt: job.completed_at,
  };
}

function parseListLimit(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return DEFAULT_LIST_LIMIT;
  }

  const rounded = Math.round(value);
  if (rounded < 1) {
    return 1;
  }

  return Math.min(rounded, MAX_LIST_LIMIT);
}

const generationJobsRequestSchema = z.object({
  mode: z.enum(["submit", "list"], {
    required_error: "mode must be either 'submit' or 'list'.",
    invalid_type_error: "mode must be either 'submit' or 'list'.",
  }),
  statuses: z.array(z.enum(GENERATION_JOB_STATUSES), {
    invalid_type_error: "statuses must contain only pending, in_progress, succeeded, failed.",
  }).optional(),
  limit: z.number().finite().optional(),
  redditUrl: z.unknown().optional(),
  voiceId: z.unknown().optional(),
  generationMode: z.unknown().optional(),
  podcastHostVoiceId: z.unknown().optional(),
  podcastGuestVoiceId: z.unknown().optional(),
  triggerSource: z.unknown().optional(),
  requestId: z.unknown().optional(),
}).superRefine((payload, ctx) => {
  if (payload.mode !== "submit") {
    return;
  }

  if (!readOptionalString(payload.redditUrl)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["redditUrl"],
      message: "redditUrl is required.",
    });
  }

  if (parseGenerationMode(payload.generationMode) !== "podcast") {
    return;
  }

  const podcastHostVoiceId = readOptionalString(payload.podcastHostVoiceId);
  const podcastGuestVoiceId = readOptionalString(payload.podcastGuestVoiceId);
  if (!podcastHostVoiceId || !podcastGuestVoiceId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["podcastHostVoiceId"],
      message: "podcastHostVoiceId and podcastGuestVoiceId are required for podcast mode.",
    });
    return;
  }

  if (podcastHostVoiceId === podcastGuestVoiceId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["podcastGuestVoiceId"],
      message: "podcastHostVoiceId and podcastGuestVoiceId must be different.",
    });
  }
});

function formatGenerationJobsRequestIssue(issue: z.ZodIssue | undefined): string {
  if (!issue) {
    return "Invalid request.";
  }

  const [rootPath] = issue.path;
  if (rootPath === undefined) {
    return "Request body must be an object.";
  }
  if (rootPath === "mode") {
    return "mode must be either 'submit' or 'list'.";
  }
  if (rootPath === "statuses") {
    return "statuses must contain only pending, in_progress, succeeded, failed.";
  }
  if (rootPath === "redditUrl") {
    return "redditUrl is required.";
  }
  if (rootPath === "podcastHostVoiceId" || rootPath === "podcastGuestVoiceId") {
    return issue.message || "podcastHostVoiceId and podcastGuestVoiceId are required for podcast mode.";
  }

  return issue.message || "Invalid request.";
}

function toBoundedErrorMessage(input: string): string {
  const trimmed = input.trim();
  if (trimmed.length <= 600) {
    return trimmed;
  }

  return `${trimmed.slice(0, 600)}…`;
}

function trimTrailingSlash(input: string): string {
  return input.endsWith("/") ? input.slice(0, -1) : input;
}

function normalizeSubreddit(subredditRaw: string | null): string | null {
  if (!subredditRaw) {
    return null;
  }

  const cleaned = subredditRaw.trim().replace(/^r\//i, "");
  if (!/^[a-z0-9_]{2,32}$/i.test(cleaned)) {
    return null;
  }

  return `r/${cleaned.toLowerCase()}`;
}

function normalizeSourcePostId(postIdRaw: string | null): string | null {
  if (!postIdRaw) {
    return null;
  }

  const cleaned = postIdRaw.trim().replace(/^t3_/i, "");
  if (!/^[a-z0-9]{3,32}$/i.test(cleaned)) {
    return null;
  }

  return cleaned;
}

function readBoolean(record: Record<string, unknown>, key: string): boolean | null {
  return typeof record[key] === "boolean" ? (record[key] as boolean) : null;
}

function readString(record: Record<string, unknown>, key: string): string | null {
  const raw = record[key];
  if (typeof raw !== "string") {
    return null;
  }
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function readRecord(record: Record<string, unknown>, key: string): Record<string, unknown> | null {
  const candidate = record[key];
  return isRecord(candidate) ? candidate : null;
}

function parseRedditMediaType(post: Record<string, unknown>): {
  mediaType: "self" | "image" | "video" | "link" | "gallery" | "unknown";
  hasMedia: boolean;
  hasImage: boolean;
  hasVideo: boolean;
} {
  const isSelf = readBoolean(post, "is_self") ?? false;
  const isVideo = readBoolean(post, "is_video") ?? false;
  const isGallery = readBoolean(post, "is_gallery") ?? false;
  const postHint = readString(post, "post_hint")?.toLowerCase() ?? null;
  const preview = readRecord(post, "preview");
  const previewImages = preview?.images;
  const hasPreviewImage = Array.isArray(previewImages) && previewImages.length > 0;
  const mediaMetadata = readRecord(post, "media_metadata");
  const hasMediaMetadata = Boolean(mediaMetadata && Object.keys(mediaMetadata).length > 0);
  const outboundUrl = readString(post, "url_overridden_by_dest") ?? readString(post, "url");

  const hasImage = postHint === "image" || hasPreviewImage;
  const hasVideo = isVideo || postHint === "hosted:video" || postHint === "rich:video";
  const hasGallery = isGallery || hasMediaMetadata;

  if (isSelf) {
    return {
      mediaType: "self",
      hasMedia: false,
      hasImage: false,
      hasVideo: false,
    };
  }

  if (hasVideo) {
    return {
      mediaType: "video",
      hasMedia: true,
      hasImage,
      hasVideo: true,
    };
  }

  if (hasGallery) {
    return {
      mediaType: "gallery",
      hasMedia: true,
      hasImage: true,
      hasVideo: false,
    };
  }

  if (hasImage) {
    return {
      mediaType: "image",
      hasMedia: true,
      hasImage: true,
      hasVideo: false,
    };
  }

  if (postHint === "link" || Boolean(outboundUrl)) {
    return {
      mediaType: "link",
      hasMedia: true,
      hasImage: false,
      hasVideo: false,
    };
  }

  return {
    mediaType: "unknown",
    hasMedia: Boolean(outboundUrl),
    hasImage: false,
    hasVideo: false,
  };
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((part) => part.toString(16).padStart(2, "0")).join("");
}

async function resolveCanonicalRedditUrl(input: string): Promise<string> {
  const normalized = normalizeRedditUrl(input);
  const shouldAttemptShareResolution = Boolean(
    normalized.postId && (normalized.isShareLink || looksLikeRedditShareToken(normalized.postId))
  );
  if (shouldAttemptShareResolution && normalized.postId) {
    const resolvedCanonical = await resolveRedditShareUrlToCanonicalPostUrl({
      postId: normalized.postId,
      subreddit: normalized.subreddit,
    });

    if (resolvedCanonical) {
      return normalizeRedditUrl(resolvedCanonical).canonicalUrl;
    }

    if (normalized.isShareLink) {
      throw new Error(REDDIT_SHARE_RESOLUTION_ERROR_DETAIL);
    }
  }

  return normalized.canonicalUrl;
}

async function fetchRedditPayload(canonicalUrl: string): Promise<RedditGenerationPayload> {
  const redditJsonUrl = `${trimTrailingSlash(canonicalUrl)}.json?raw_json=1`;
  const response = await fetch(redditJsonUrl, {
    method: "GET",
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36",
      Accept: "application/json",
      "Accept-Language": "en-US,en;q=0.9",
      "Cache-Control": "max-age=0",
      "Sec-Ch-Ua": '"Not A(Brand";v="99", "Google Chrome";v="121", "Chromium";v="121"',
      "Sec-Ch-Ua-Mobile": "?0",
      "Sec-Ch-Ua-Platform": '"Windows"',
      "Sec-Fetch-Dest": "empty",
      "Sec-Fetch-Mode": "cors",
      "Sec-Fetch-Site": "none",
    },
    signal: AbortSignal.timeout(REDDIT_FETCH_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`Reddit fetch failed with HTTP ${response.status}.`);
  }

  const payload = await response.json();
  if (!Array.isArray(payload)) {
    throw new Error("Reddit JSON payload shape was unexpected.");
  }

  const listing = payload[0];
  if (!isRecord(listing)) {
    throw new Error("Reddit listing payload was malformed.");
  }

  const listingData = readRecord(listing, "data");
  if (!listingData) {
    throw new Error("Reddit listing data was missing.");
  }

  const children = listingData.children;
  if (!Array.isArray(children) || children.length === 0 || !isRecord(children[0])) {
    throw new Error("Reddit post data was not found.");
  }

  const firstChildData = readRecord(children[0], "data");
  if (!firstChildData) {
    throw new Error("Reddit post record was malformed.");
  }

  const title = readString(firstChildData, "title");
  if (!title) {
    throw new Error("Reddit post title was missing.");
  }

  const normalizedCanonical = normalizeRedditUrl(canonicalUrl);
  const canonicalSubreddit = normalizedCanonical.subreddit;
  const subredditFromPost = normalizeSubreddit(readString(firstChildData, "subreddit"));
  const subreddit = subredditFromPost ?? canonicalSubreddit ?? "r/unknown";
  const sourcePostId = normalizeSourcePostId(readString(firstChildData, "id")) ?? normalizedCanonical.postId;
  const author = readString(firstChildData, "author") ?? "unknown";
  const isNsfw = readBoolean(firstChildData, "over_18") ?? false;
  const domain = readString(firstChildData, "domain");
  const outboundUrl = readString(firstChildData, "url_overridden_by_dest") ?? readString(firstChildData, "url");
  const mediaInfo = parseRedditMediaType(firstChildData);

  const selfText = readString(firstChildData, "selftext");
  const body =
    selfText ??
    `This Reddit post has no text body. Title: ${title}.${outboundUrl ? ` Linked URL: ${outboundUrl}.` : ""}`;

  return {
    canonicalUrl,
    title,
    body,
    author,
    subreddit,
    sourcePostId: sourcePostId ?? null,
    mediaHints: {
      mediaType: mediaInfo.mediaType,
      hasMedia: mediaInfo.hasMedia,
      hasImage: mediaInfo.hasImage,
      hasVideo: mediaInfo.hasVideo,
      isNsfw,
      domain: domain ?? null,
      outboundUrl: outboundUrl ?? null,
    },
  };
}

function resolveActorContext(authContext: AuthContext): ActorContext | Response {
  if (authContext.isAnonymous) {
    const anonymousDeviceId = requireAnonymousDeviceId(authContext);
    if (anonymousDeviceId instanceof Response) {
      return anonymousDeviceId;
    }

    return {
      actorType: "anonymous",
      actorKey: anonymousDeviceId,
      userId: null,
      anonymousDeviceId,
    };
  }

  return {
    actorType: "user",
    actorKey: authContext.userId,
    userId: authContext.userId,
    anonymousDeviceId: null,
  };
}

function getUtcDayStartIso(now: Date = new Date()): string {
  const cloned = new Date(now);
  cloned.setUTCHours(0, 0, 0, 0);
  return cloned.toISOString();
}

function toAnonymousDevicePreview(deviceId: string): string {
  if (deviceId.length <= 12) {
    return deviceId;
  }

  return `${deviceId.slice(0, 8)}...${deviceId.slice(-4)}`;
}

async function ensureAnonymousDeviceRegistration(params: {
  authContext: AuthContext;
  actorContext: ActorContext;
  requestId: string;
  request: Request;
  logger: ReturnType<typeof createRequestLogger>;
}): Promise<Response | null> {
  if (params.actorContext.actorType !== "anonymous") {
    return null;
  }

  const anonymousDeviceId = params.actorContext.anonymousDeviceId;
  if (!anonymousDeviceId) {
    return null;
  }

  params.logger.info("anonymous-device-registration-start", {
    deviceIdPreview: toAnonymousDevicePreview(anonymousDeviceId),
  });

  const { error: registrationError } = await params.authContext.serviceClient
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

  if (registrationError) {
    params.logger.error("anonymous-device-registration-failed", {
      deviceIdPreview: toAnonymousDevicePreview(anonymousDeviceId),
      errorMessage: registrationError.message,
      errorCode: registrationError.code ?? null,
      errorDetails: registrationError.details ?? null,
      errorHint: registrationError.hint ?? null,
    });
    return problem(
      {
        type: "urn:parsecast:problems:anonymous-device-registration-failed",
        title: "Anonymous device registration failed",
        status: 500,
        detail: registrationError.message,
        instance: `urn:parsecast:req:${params.requestId}`,
      },
      params.request
    );
  }

  params.logger.info("anonymous-device-registration-ready", {
    deviceIdPreview: toAnonymousDevicePreview(anonymousDeviceId),
  });
  return null;
}

async function updateJobFailed(params: {
  authContext: AuthContext;
  logger: ReturnType<typeof createRequestLogger>;
  jobId: string;
  message: string;
  retryable: boolean;
}): Promise<void> {
  const boundedErrorMessage = toBoundedErrorMessage(params.message);
  const { error: updateError } = await params.authContext.serviceClient
    .from("generation_jobs")
    .update({
      status: "failed",
      error_message: boundedErrorMessage,
      retryable: params.retryable,
      completed_at: new Date().toISOString(),
    })
    .eq("id", params.jobId);

  if (updateError) {
    params.logger.error("job-mark-failed-update-failed", {
      jobId: params.jobId,
      retryable: params.retryable,
      errorMessage: updateError.message,
      errorCode: updateError.code ?? null,
      errorHint: updateError.hint ?? null,
      errorDetails: updateError.details ?? null,
    });
    return;
  }

  params.logger.info("job-mark-failed", {
    jobId: params.jobId,
    retryable: params.retryable,
  });
}

function normalizeUsageQuotaSnapshot(row: UsageQuotaCounterRow | null): GenerationQuotaSnapshot | null {
  if (!row) {
    return null;
  }

  const charsUsedToday = typeof row.daily_chars_used === "number" ? Math.max(row.daily_chars_used, 0) : null;
  const baseCharLimit = typeof row.daily_char_limit === "number" ? Math.max(row.daily_char_limit, 0) : null;
  const adRewardChars = typeof row.ad_reward_chars === "number" ? Math.max(row.ad_reward_chars, 0) : 0;
  const resetAtRaw = row.last_reset_at;

  if (charsUsedToday === null || baseCharLimit === null || typeof resetAtRaw !== "string") {
    return null;
  }

  const totalBudgetChars = Math.max(baseCharLimit + adRewardChars, 0);
  const remainingChars = Math.max(totalBudgetChars - charsUsedToday, 0);
  const resetAtMs = Date.parse(resetAtRaw);
  const resetAt = Number.isFinite(resetAtMs)
    ? new Date(resetAtMs + (24 * 60 * 60 * 1000)).toISOString()
    : new Date().toISOString();

  return {
    charsUsedToday,
    baseCharLimit,
    adRewardChars,
    totalBudgetChars,
    remainingChars,
    resetAt,
  };
}

function buildFallbackUsageQuotaSnapshot(): GenerationQuotaSnapshot {
  return {
    charsUsedToday: 0,
    baseCharLimit: 0,
    adRewardChars: 0,
    totalBudgetChars: 0,
    remainingChars: 0,
    resetAt: new Date().toISOString(),
  };
}

function normalizeBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function normalizeStorageTier(value: unknown, fallback: StorageTier): StorageTier {
  return value === "hot" || value === "warm" || value === "archive" ? value : fallback;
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
  storageTier: StorageTier;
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
  return `${params.storageTier}/${params.redditUrlHash}/${safeVoice}-${safeModel}-${safePrompt}.${safeExtension}`;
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

function resolveRequiredCredits(_generationMode: GenerationMode): 1 | 2 {
  return 1;
}

function parseEntitlementSource(value: string): EntitlementSource | null {
  if (value === "subscription_credit" || value === "trial" || value === "credit" || value === "rewarded_ad") {
    return value;
  }

  return null;
}

function inferCacheHitProvenance(requestedVoiceId: string, selectedVoiceId: string): CacheProvenance {
  return requestedVoiceId === selectedVoiceId ? "exact_voice_hit" : "fallback_voice_hit";
}

function normalizeEntitlementCheckPayload(payload: unknown): EntitlementCheckPayload | null {
  if (!isRecord(payload) || typeof payload.allowed !== "boolean") {
    return null;
  }

  const requiredCredits =
    payload.required_credits === 1 || payload.required_credits === 2 ? payload.required_credits : null;
  const subscriptionCredits =
    typeof payload.subscription_credits === "number" ? payload.subscription_credits : null;
  const trialRemaining = typeof payload.trial_remaining === "number" ? payload.trial_remaining : null;
  const creditBalance = typeof payload.credit_balance === "number" ? payload.credit_balance : null;
  const isPremium = typeof payload.is_premium === "boolean" ? payload.is_premium : null;

  if (
    requiredCredits === null ||
    subscriptionCredits === null ||
    trialRemaining === null ||
    creditBalance === null ||
    isPremium === null
  ) {
    return null;
  }

  if (payload.allowed) {
    if (
      payload.source !== "subscription_credit" &&
      payload.source !== "trial" &&
      payload.source !== "credit" &&
      payload.source !== "rewarded_ad"
    ) {
      return null;
    }

    return {
      allowed: true,
      source: payload.source,
      required_credits: requiredCredits,
      subscription_credits: subscriptionCredits,
      trial_remaining: trialRemaining,
      credit_balance: creditBalance,
      is_premium: isPremium,
    };
  }

  if (
    payload.reason !== "no_trial" &&
    payload.reason !== "no_credits" &&
    payload.reason !== "not_premium" &&
    payload.reason !== "device_trial_exhausted"
  ) {
    return null;
  }

  return {
    allowed: false,
    reason: payload.reason,
    required_credits: requiredCredits,
    subscription_credits: subscriptionCredits,
    trial_remaining: trialRemaining,
    credit_balance: creditBalance,
    is_premium: isPremium,
  };
}

function toEntitlementDecision(payload: EntitlementCheckPayload): GenerationEntitlementDecision {
  if (payload.allowed) {
    return {
      allowed: true,
      source: payload.source,
      requiredCredits: payload.required_credits,
      isPremium: payload.is_premium,
      trialRemaining: payload.trial_remaining,
      creditBalance: payload.credit_balance,
      subscriptionCredits: payload.subscription_credits,
    };
  }

  return {
    allowed: false,
    reason: payload.reason,
    requiredCredits: payload.required_credits,
    isPremium: payload.is_premium,
    trialRemaining: payload.trial_remaining,
    creditBalance: payload.credit_balance,
    subscriptionCredits: payload.subscription_credits,
  };
}

function toEntitlementDeniedMessage(reason: EntitlementDenyReason): string {
  if (reason === "not_premium") {
    return "Premium access is required for this generation request.";
  }

  if (reason === "no_credits") {
    return "You do not have enough generation credits.";
  }

  if (reason === "device_trial_exhausted") {
    return "Anonymous trial quota has been exhausted for this device.";
  }

  return "Your free generation entitlement has been exhausted.";
}

class GenerationJobFailure extends Error {
  readonly retryable: boolean;

  constructor(message: string, retryable: boolean) {
    super(message);
    this.name = "GenerationJobFailure";
    this.retryable = retryable;
  }
}

function isProblemPayload(value: unknown): value is { detail?: unknown; title?: unknown } {
  return isRecord(value);
}

function mapFailureStatusToRetryable(status: number): boolean {
  return status >= 500 || status === 429;
}

async function checkGenerationEntitlement(params: {
  authContext: AuthContext;
  authorizationHeader: string;
  requiredCredits: 1 | 2;
  canonicalRequestId: string;
  requestId: string;
  logger: ReturnType<typeof createRequestLogger>;
}): Promise<GenerationEntitlementDecision> {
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
        authorization: params.authorizationHeader,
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
    throw new GenerationJobFailure(
      error instanceof Error ? error.message : "Could not reach entitlement service.",
      true
    );
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch (error) {
    params.logger.warn("entitlement-response-parse-failed", {
      status: response.status,
      error: errorToLog(error),
    });
  }

  if (!response.ok) {
    const detail = isProblemPayload(payload)
      ? readOptionalString(payload.detail) ?? readOptionalString(payload.title) ?? `check-entitlement returned HTTP ${response.status}.`
      : `check-entitlement returned HTTP ${response.status}.`;
    throw new GenerationJobFailure(detail, mapFailureStatusToRetryable(response.status));
  }

  const normalized = normalizeEntitlementCheckPayload(payload);
  if (!normalized) {
    throw new GenerationJobFailure("check-entitlement returned an invalid payload.", true);
  }

  return toEntitlementDecision(normalized);
}

async function readUsageQuotaSnapshot(params: {
  authContext: AuthContext;
  logger: ReturnType<typeof createRequestLogger>;
}): Promise<GenerationQuotaSnapshot> {
  const fallback = buildFallbackUsageQuotaSnapshot();

  if (params.authContext.isAnonymous) {
    const anonymousDeviceId = requireAnonymousDeviceId(params.authContext);
    if (anonymousDeviceId instanceof Response) {
      return fallback;
    }

    const { data, error } = await params.authContext.serviceClient
      .from("anonymous_usage_counters")
      .select("daily_chars_used, daily_char_limit, ad_reward_chars, last_reset_at")
      .eq("device_id", anonymousDeviceId)
      .limit(1)
      .maybeSingle<UsageQuotaCounterRow>();

    if (error) {
      params.logger.warn("usage-quota-read-failed", {
        isAnonymous: true,
        errorMessage: error.message,
      });
      return fallback;
    }

    return normalizeUsageQuotaSnapshot(data ?? null) ?? fallback;
  }

  const { data, error } = await params.authContext.serviceClient
    .from("user_quotas")
    .select("daily_chars_used, daily_char_limit, ad_reward_chars, last_reset_at")
    .eq("user_id", params.authContext.userId)
    .limit(1)
    .maybeSingle<UsageQuotaCounterRow>();

  if (error) {
    params.logger.warn("usage-quota-read-failed", {
      isAnonymous: false,
      errorMessage: error.message,
    });
    return fallback;
  }

  return normalizeUsageQuotaSnapshot(data ?? null) ?? fallback;
}

function resolveStorageBucket(config: GenerationRuntimeConfig, tier: StorageTier): string {
  if (tier === "warm") {
    return config.storageWarmBucket;
  }

  if (tier === "archive") {
    return config.storageArchiveBucket;
  }

  return config.storageHotBucket;
}

async function loadRuntimeConfig(params: {
  authContext: AuthContext;
  job: GenerationJobRow;
}): Promise<GenerationRuntimeConfig> {
  const cacheModeRaw = await getConfigValue<string>(
    params.authContext.serviceClient,
    "cache_precedence_mode",
    "return_cached_any_voice"
  );
  const cacheMode: CachePolicyMode =
    cacheModeRaw === "match_requested_voice" || cacheModeRaw === "prefer_requested_voice_with_budget_guard"
      ? cacheModeRaw
      : "return_cached_any_voice";

  const requestedVoiceVariantGenerationEnabled = normalizeBoolean(
    await getConfigValue<boolean>(params.authContext.serviceClient, "requested_voice_variant_generation_enabled", false),
    false
  );
  const voiceGenerationAllowedOnCacheHit = normalizeBoolean(
    await getConfigValue<boolean>(params.authContext.serviceClient, "voice_generation_allowed_on_cache_hit", false),
    false
  );
  const nsfwAllowed = normalizeBoolean(
    await getConfigValue<boolean>(params.authContext.serviceClient, "nsfw_allowed", false),
    false
  );
  const maxVoiceVariantsPerStory = normalizePositiveInteger(
    await getConfigValue<number>(params.authContext.serviceClient, "max_voice_variants_per_story", 1),
    1
  );
  const storageGenerationTier = normalizeStorageTier(
    await getConfigValue<string>(params.authContext.serviceClient, "storage_generation_tier", "hot"),
    "hot"
  );
  const storageHotBucket = normalizeStorageBucket(
    await getConfigValue<string>(params.authContext.serviceClient, "storage_tier_hot_bucket", DEFAULT_STORAGE_BUCKET),
    DEFAULT_STORAGE_BUCKET
  );
  const storageWarmBucket = normalizeStorageBucket(
    await getConfigValue<string>(params.authContext.serviceClient, "storage_tier_warm_bucket", storageHotBucket),
    storageHotBucket
  );
  const storageArchiveBucket = normalizeStorageBucket(
    await getConfigValue<string>(params.authContext.serviceClient, "storage_tier_archive_bucket", storageWarmBucket),
    storageWarmBucket
  );

  const resolvedGeminiTextModel = resolveGeminiTextModel(
    await getConfigValue<string>(params.authContext.serviceClient, "gemini_text_model", DEFAULT_GEMINI_TEXT_MODEL)
  );
  const resolvedGeminiTtsModel = resolveGeminiTtsModel(
    await getConfigValue<string>(params.authContext.serviceClient, "gemini_tts_model", DEFAULT_GEMINI_TTS_MODEL)
  );

  if (!ALLOWED_GEMINI_TEXT_MODELS.has(resolvedGeminiTextModel.resolvedModel)) {
    throw new GenerationJobFailure(
      `Configured text model '${resolvedGeminiTextModel.resolvedModel}' is not allowlisted.`,
      false
    );
  }

  if (!ALLOWED_GEMINI_TTS_MODELS.has(resolvedGeminiTtsModel.resolvedModel)) {
    throw new GenerationJobFailure(
      `Configured TTS model '${resolvedGeminiTtsModel.resolvedModel}' is not allowlisted.`,
      false
    );
  }

  const speakerVoiceConfigs: GeminiSpeakerVoiceConfig[] | null =
    params.job.generation_mode === "podcast"
      ? [
          {
            speaker: "HOST",
            voiceName: params.job.podcast_host_voice_id ?? params.job.requested_voice_id,
          },
          {
            speaker: "GUEST",
            voiceName: params.job.podcast_guest_voice_id ?? params.job.requested_voice_id,
          },
        ]
      : null;

  return {
    cacheMode,
    requestedVoiceVariantGenerationEnabled,
    voiceGenerationAllowedOnCacheHit,
    nsfwAllowed,
    maxVoiceVariantsPerStory,
    storageGenerationTier,
    storageHotBucket,
    storageWarmBucket,
    storageArchiveBucket,
    geminiTextModel: resolvedGeminiTextModel.resolvedModel,
    geminiTtsModel: resolvedGeminiTtsModel.resolvedModel,
    generationModelId: `${resolvedGeminiTextModel.resolvedModel}+${resolvedGeminiTtsModel.resolvedModel}`,
    promptVersion: params.job.generation_mode === "podcast" ? PODCAST_PROMPT_VERSION : PROMPT_VERSION,
    speakerVoiceConfigs,
    requiredCredits: resolveRequiredCredits(params.job.generation_mode),
  };
}

async function recordGenerationEvent(params: {
  authContext: AuthContext;
  canonicalRequestId: string;
  redditUrlHash: string;
  cacheResult: "hit" | "miss";
  modelUsed: string;
  storageTier: StorageTier;
  cacheProvenance: CacheProvenance;
  latencyMs: number;
  logger: ReturnType<typeof createRequestLogger>;
}): Promise<boolean> {
  const basePayload: Record<string, unknown> = {
    request_id: params.canonicalRequestId,
    reddit_url_hash: params.redditUrlHash,
    cache_result: params.cacheResult,
    http_status: 200,
    latency_ms: params.latencyMs,
    model_used: params.modelUsed,
    storage_tier: params.storageTier,
    cache_provenance: params.cacheProvenance,
  };

  if (params.authContext.isAnonymous) {
    basePayload.device_id = params.authContext.anonymousDeviceId;
  } else {
    basePayload.user_id = params.authContext.userId;
  }

  let insertResult = params.authContext.isAnonymous
    ? await params.authContext.serviceClient.from("anonymous_generation_events").insert(basePayload)
    : await params.authContext.serviceClient.from("generation_events").insert(basePayload);

  if (insertResult.error?.code === "PGRST204") {
    const legacyPayload: Record<string, unknown> = {
      request_id: params.canonicalRequestId,
      reddit_url_hash: params.redditUrlHash,
      cache_result: params.cacheResult,
      http_status: 200,
      latency_ms: params.latencyMs,
      model_used: params.modelUsed,
    };
    if (params.authContext.isAnonymous) {
      legacyPayload.device_id = params.authContext.anonymousDeviceId;
    } else {
      legacyPayload.user_id = params.authContext.userId;
    }

    insertResult = params.authContext.isAnonymous
      ? await params.authContext.serviceClient.from("anonymous_generation_events").insert(legacyPayload)
      : await params.authContext.serviceClient.from("generation_events").insert(legacyPayload);
  }

  if (insertResult.error) {
    params.logger.warn("generation-event-insert-failed", {
      cacheResult: params.cacheResult,
      errorMessage: insertResult.error.message,
      errorCode: insertResult.error.code ?? null,
      isAnonymous: params.authContext.isAnonymous,
    });
    return false;
  }

  return true;
}

async function updateCachedEpisodeAccess(params: {
  authContext: AuthContext;
  episode: EpisodeRecord;
  logger: ReturnType<typeof createRequestLogger>;
}): Promise<void> {
  const accessTimestamp = new Date().toISOString();
  const { error } = await params.authContext.serviceClient
    .from("episodes")
    .update({
      cache_hit_count: (params.episode.cache_hit_count ?? 0) + 1,
      last_accessed_at: accessTimestamp,
      last_cache_hit_at: accessTimestamp,
    })
    .eq("id", params.episode.id);

  if (error) {
    params.logger.warn("cache-hit-count-update-failed", {
      episodeId: params.episode.id,
      errorMessage: error.message,
      errorCode: error.code ?? null,
    });
    return;
  }

  params.episode.cache_hit_count = (params.episode.cache_hit_count ?? 0) + 1;
  params.episode.last_accessed_at = accessTimestamp;
  params.episode.last_cache_hit_at = accessTimestamp;
}

async function lookupCacheCandidate(params: {
  authContext: AuthContext;
  input: GenerationEngineInput;
  runtimeConfig: GenerationRuntimeConfig;
}): Promise<GenerationCacheLookupResult<EpisodeRecord>> {
  const { data: cacheCandidates, error } = await params.authContext.serviceClient
    .from("episodes")
    .select("*")
    .eq("reddit_url_hash", params.input.redditUrlHash)
    .order("created_at", { ascending: false })
    .returns<Array<EpisodeRecord>>();

  if (error) {
    throw new GenerationJobFailure(`Cache query failed: ${error.message}`, true);
  }

  const anyCacheEpisode = cacheCandidates?.[0] ?? null;
  const requestedVoiceCacheEpisode =
    cacheCandidates?.find((row) => row.voice_id === params.input.requestedVoiceId) ?? null;
  const hasAnyCache = Boolean(anyCacheEpisode);
  const variantCount = new Set(
    (cacheCandidates ?? []).map((row) => `${row.voice_id}::${row.generation_model}::${row.generation_prompt_version}`)
  ).size;

  let selectedCachedEpisode: EpisodeRecord | null = null;
  let shouldGenerateRequestedVariant = false;
  let variantGenerationReason: string | null = null;

  if (params.runtimeConfig.cacheMode === "return_cached_any_voice") {
    selectedCachedEpisode = anyCacheEpisode;
  } else if (params.runtimeConfig.cacheMode === "match_requested_voice") {
    if (requestedVoiceCacheEpisode) {
      selectedCachedEpisode = requestedVoiceCacheEpisode;
    } else if (hasAnyCache && params.runtimeConfig.requestedVoiceVariantGenerationEnabled) {
      shouldGenerateRequestedVariant = true;
      variantGenerationReason = "requested-voice-missing";
    } else {
      selectedCachedEpisode = anyCacheEpisode;
    }
  } else {
    if (requestedVoiceCacheEpisode) {
      selectedCachedEpisode = requestedVoiceCacheEpisode;
    } else if (
      hasAnyCache &&
      params.runtimeConfig.requestedVoiceVariantGenerationEnabled &&
      params.runtimeConfig.voiceGenerationAllowedOnCacheHit
    ) {
      shouldGenerateRequestedVariant = true;
      variantGenerationReason = "requested-voice-missing-budget-guard";
    } else {
      selectedCachedEpisode = anyCacheEpisode;
    }
  }

  if (
    shouldGenerateRequestedVariant &&
    params.runtimeConfig.maxVoiceVariantsPerStory > 0 &&
    variantCount >= params.runtimeConfig.maxVoiceVariantsPerStory
  ) {
    if (params.runtimeConfig.cacheMode === "prefer_requested_voice_with_budget_guard" && anyCacheEpisode) {
      selectedCachedEpisode = anyCacheEpisode;
      shouldGenerateRequestedVariant = false;
      variantGenerationReason = "variant-cap-fallback";
    } else {
      throw new GenerationJobFailure(
        `Maximum variants per story reached (${params.runtimeConfig.maxVoiceVariantsPerStory}).`,
        false
      );
    }
  }

  if (selectedCachedEpisode && !shouldGenerateRequestedVariant) {
    return {
      cache: "hit",
      selectedVoiceId: selectedCachedEpisode.voice_id,
      hadExistingStory: hasAnyCache,
      episode: selectedCachedEpisode,
    };
  }

  return {
    cache: "miss",
    selectedVoiceId: params.input.requestedVoiceId,
    hadExistingStory: hasAnyCache,
    variantGenerationReason,
  };
}

async function executeGenerationJob(params: {
  authContext: AuthContext;
  authorizationHeader: string;
  job: GenerationJobRow;
  redditPayload: RedditGenerationPayload;
  requestId: string;
  logger: ReturnType<typeof createRequestLogger>;
}): Promise<{ episodeId: string; cacheResult: "hit" | "miss" }> {
  const runtimeConfig = await loadRuntimeConfig({
    authContext: params.authContext,
    job: params.job,
  });

  const engineInput: GenerationEngineInput = {
    requestId: params.requestId,
    canonicalRequestId: params.job.request_id,
    canonicalUrl: params.job.canonical_url,
    redditUrlHash: params.job.reddit_url_hash,
    redditPost: params.redditPayload,
    requestedVoiceId: params.job.requested_voice_id,
    generationMode: params.job.generation_mode,
    podcastHostVoiceId: params.job.podcast_host_voice_id,
    podcastGuestVoiceId: params.job.podcast_guest_voice_id,
    geminiTextModel: runtimeConfig.geminiTextModel,
    geminiTtsModel: runtimeConfig.geminiTtsModel,
    promptVersion: runtimeConfig.promptVersion,
    speakerVoiceConfigs: runtimeConfig.speakerVoiceConfigs,
    requiredCredits: runtimeConfig.requiredCredits,
  };

  let cachedLookupDecision: GenerationCacheLookupResult<EpisodeRecord> | null = null;
  const getCacheDecision = async (input: GenerationEngineInput): Promise<GenerationCacheLookupResult<EpisodeRecord>> => {
    if (cachedLookupDecision) {
      return cachedLookupDecision;
    }

    cachedLookupDecision = await lookupCacheCandidate({
      authContext: params.authContext,
      input,
      runtimeConfig,
    });

    return cachedLookupDecision;
  };

  let transcriptSafetyAssessment: GeminiTranscriptSafetyAssessment = {
    containsSwearing: false,
    isNsfw: false,
  };

  const generationEngine = new GenerationEngine<
    EpisodeRecord,
    PersistedEpisodeResult,
    GenerationQuotaSnapshot,
    QuotaCommitResult
  >({
    logger: params.logger,
    resolveGeminiApiKey: () => Deno.env.get("GEMINI_API_KEY"),
    checkEntitlement: async (input) => {
      const preflightCacheDecision = await getCacheDecision(input);
      if (preflightCacheDecision.cache === "hit") {
        return {
          allowed: true,
          source: "trial",
          requiredCredits: input.requiredCredits,
          isPremium: false,
          trialRemaining: 0,
          creditBalance: 0,
          subscriptionCredits: 0,
        };
      }

      return await checkGenerationEntitlement({
        authContext: params.authContext,
        authorizationHeader: params.authorizationHeader,
        requiredCredits: input.requiredCredits as 1 | 2,
        canonicalRequestId: input.canonicalRequestId,
        requestId: params.requestId,
        logger: params.logger,
      });
    },
    readQuotaSnapshot: async () =>
      await readUsageQuotaSnapshot({
        authContext: params.authContext,
        logger: params.logger,
      }),
    lookupCache: async (input) => await getCacheDecision(input),
    onCacheHit: async (input, _entitlement, _quota, cacheHit) => {
      await updateCachedEpisodeAccess({
        authContext: params.authContext,
        episode: cacheHit.episode,
        logger: params.logger,
      });

      const cacheProvenance = inferCacheHitProvenance(input.requestedVoiceId, cacheHit.episode.voice_id);
      await recordGenerationEvent({
        authContext: params.authContext,
        canonicalRequestId: input.canonicalRequestId,
        redditUrlHash: input.redditUrlHash,
        cacheResult: "hit",
        modelUsed: cacheHit.episode.generation_model ?? runtimeConfig.generationModelId,
        storageTier: cacheHit.episode.storage_tier ?? runtimeConfig.storageGenerationTier,
        cacheProvenance,
        latencyMs: 0,
        logger: params.logger,
      });
    },
    generateAudio: async ({ input, selectedVoiceId, geminiApiKey, logger, entitlement }) => {
      try {
        return await callGeminiAudio(
          geminiApiKey,
          input.redditPost,
          selectedVoiceId,
          input.geminiTextModel,
          input.geminiTtsModel,
          input.generationMode,
          input.speakerVoiceConfigs,
          logger,
          undefined,
          {
            nsfwAllowed: runtimeConfig.nsfwAllowed,
            onTranscriptSafetyAssessed: (assessment) => {
              transcriptSafetyAssessment = assessment;
              logger.info("generation-job-safety-assessed", {
                containsSwearing: assessment.containsSwearing,
                isNsfw: assessment.isNsfw,
                nsfwAllowed: runtimeConfig.nsfwAllowed,
              });
            },
          }
        );
      } catch (error) {
        if (error instanceof GeminiNsfwBlockedError) {
          transcriptSafetyAssessment = error.assessment;
          const entitlementSource = parseEntitlementSource(entitlement.source);
          if (!entitlementSource) {
            throw new GenerationJobFailure(
              "NSFW content blocked by policy, but entitlement refund metadata was invalid.",
              false
            );
          }

          let refundResult: Awaited<ReturnType<typeof refundConsumedEntitlement>>;
          try {
            refundResult = await refundConsumedEntitlement({
              authContext: params.authContext,
              canonicalRequestId: input.canonicalRequestId,
              source: entitlementSource,
              requiredCredits: entitlement.requiredCredits,
              logger,
            });
          } catch (refundError) {
            logger.error("generation-job-refund-failed", {
              canonicalRequestId: input.canonicalRequestId,
              source: entitlementSource,
              requiredCredits: entitlement.requiredCredits,
              error: errorToLog(refundError),
            });
            throw new GenerationJobFailure(
              "NSFW content blocked by policy, but the entitlement refund failed.",
              false
            );
          }

          logger.warn("generation-job-content-policy-blocked", {
            canonicalRequestId: input.canonicalRequestId,
            containsSwearing: error.assessment.containsSwearing,
            isNsfw: error.assessment.isNsfw,
            source: entitlementSource,
            requiredCredits: entitlement.requiredCredits,
            refundApplied: refundResult.refunded,
            refundReason: refundResult.reason,
          });
          const refundDetail = refundResult.refunded
            ? "Credit refunded."
            : "No additional credit was consumed.";
          throw new GenerationJobFailure(`NSFW content blocked by policy. ${refundDetail}`, false);
        }

        throw error;
      }
    },
    persistEpisode: async ({ input, cache, selectedVoiceId, postProcessedAudio }) => {
      const generationStorageTier = runtimeConfig.storageGenerationTier;
      const generationStorageBucket = resolveStorageBucket(runtimeConfig, generationStorageTier);
      const extension = extensionForMimeType(postProcessedAudio.mimeType);
      const storagePath = buildStoragePath({
        storageTier: generationStorageTier,
        redditUrlHash: input.redditUrlHash,
        voiceId: selectedVoiceId,
        modelId: input.geminiTtsModel,
        promptVersion: input.promptVersion,
        extension,
      });

      const { error: uploadError } = await params.authContext.serviceClient.storage
        .from(generationStorageBucket)
        .upload(storagePath, postProcessedAudio.bytes, {
          contentType: postProcessedAudio.mimeType,
          upsert: true,
        });

      if (uploadError) {
        throw new GenerationJobFailure(`Storage upload failed: ${uploadError.message}`, true);
      }

      const { data: publicUrlData } = params.authContext.serviceClient.storage
        .from(generationStorageBucket)
        .getPublicUrl(storagePath);

      const generationProvenance: CacheProvenance = cache.hadExistingStory
        ? "variant_generated"
        : "canonical_generated";
      const insertPayload: Record<string, unknown> = {
        reddit_url: input.canonicalUrl,
        reddit_url_hash: input.redditUrlHash,
        subreddit: input.redditPost.subreddit,
        title: input.redditPost.title,
        source_post_id: params.redditPayload.sourcePostId,
        source_author: input.redditPost.author,
        audio_url: publicUrlData.publicUrl,
        audio_mime_type: postProcessedAudio.mimeType,
        duration_seconds: null,
        voice_id: selectedVoiceId,
        generation_mode: input.generationMode,
        podcast_host_voice_id: input.generationMode === "podcast" ? input.podcastHostVoiceId : null,
        podcast_guest_voice_id: input.generationMode === "podcast" ? input.podcastGuestVoiceId : null,
        generation_model: runtimeConfig.generationModelId,
        generation_prompt_version: input.promptVersion,
        content_fingerprint: `${input.redditUrlHash}:${selectedVoiceId}:${input.generationMode}:${input.podcastHostVoiceId ?? "none"}:${input.podcastGuestVoiceId ?? "none"}:${input.geminiTextModel}:${input.geminiTtsModel}:${input.promptVersion}`,
        contains_swearing: transcriptSafetyAssessment.containsSwearing,
        contains_nsfw: transcriptSafetyAssessment.isNsfw,
        storage_tier: generationStorageTier,
        storage_bucket: generationStorageBucket,
        storage_path: storagePath,
        cache_provenance: generationProvenance,
        variant_generation_reason: cache.variantGenerationReason,
        cache_hit_count: 0,
        last_accessed_at: new Date().toISOString(),
        last_cache_hit_at: null,
      };

      let { data: insertedEpisode, error: insertEpisodeError } = await params.authContext.serviceClient
        .from("episodes")
        .insert(insertPayload)
        .select("*")
        .single<EpisodeRecord>();

      if (insertEpisodeError?.code === "PGRST204") {
        const legacyPayload: Record<string, unknown> = {
          reddit_url: input.canonicalUrl,
          reddit_url_hash: input.redditUrlHash,
          subreddit: input.redditPost.subreddit,
          title: input.redditPost.title,
          source_post_id: params.redditPayload.sourcePostId,
          source_author: input.redditPost.author,
          audio_url: publicUrlData.publicUrl,
          audio_mime_type: postProcessedAudio.mimeType,
          duration_seconds: null,
          voice_id: selectedVoiceId,
          generation_mode: input.generationMode,
          podcast_host_voice_id: input.generationMode === "podcast" ? input.podcastHostVoiceId : null,
          podcast_guest_voice_id: input.generationMode === "podcast" ? input.podcastGuestVoiceId : null,
          generation_model: runtimeConfig.generationModelId,
          generation_prompt_version: input.promptVersion,
          content_fingerprint: `${input.redditUrlHash}:${selectedVoiceId}:${input.generationMode}:${input.podcastHostVoiceId ?? "none"}:${input.podcastGuestVoiceId ?? "none"}:${input.geminiTextModel}:${input.geminiTtsModel}:${input.promptVersion}`,
          cache_hit_count: 0,
        };

        const legacyInsert = await params.authContext.serviceClient
          .from("episodes")
          .insert(legacyPayload)
          .select("*")
          .single<EpisodeRecord>();

        insertedEpisode = legacyInsert.data ?? null;
        insertEpisodeError = legacyInsert.error;
      }

      let resolvedEpisode = insertedEpisode ?? null;
      let cacheResult: "hit" | "miss" = "miss";

      if (!resolvedEpisode || insertEpisodeError) {
        if (insertEpisodeError?.code !== "23505") {
          throw new GenerationJobFailure(
            insertEpisodeError?.message ?? "Episode insert returned no record.",
            true
          );
        }

        const { data: variantCollisionEpisode, error: variantLookupError } = await params.authContext.serviceClient
          .from("episodes")
          .select("*")
          .eq("reddit_url_hash", input.redditUrlHash)
          .eq("voice_id", selectedVoiceId)
          .eq("generation_model", runtimeConfig.generationModelId)
          .eq("generation_prompt_version", input.promptVersion)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle<EpisodeRecord>();

        let collisionEpisode = variantCollisionEpisode ?? null;
        let collisionLookupError = variantLookupError;
        if (!collisionEpisode) {
          const fallbackLookup = await params.authContext.serviceClient
            .from("episodes")
            .select("*")
            .eq("reddit_url_hash", input.redditUrlHash)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle<EpisodeRecord>();

          collisionEpisode = fallbackLookup.data ?? null;
          collisionLookupError = fallbackLookup.error;
        }

        if (collisionLookupError || !collisionEpisode) {
          throw new GenerationJobFailure(
            collisionLookupError?.message ?? "Could not recover from episode insert collision.",
            true
          );
        }

        resolvedEpisode = collisionEpisode;
        cacheResult = "hit";
        await updateCachedEpisodeAccess({
          authContext: params.authContext,
          episode: resolvedEpisode,
          logger: params.logger,
        });
      }

      if (!resolvedEpisode) {
        throw new GenerationJobFailure("Episode insert returned no record.", true);
      }

      const normalizedEpisode: EpisodeRecord = {
        ...resolvedEpisode,
        generation_mode: resolvedEpisode.generation_mode ?? input.generationMode,
        podcast_host_voice_id:
          resolvedEpisode.podcast_host_voice_id ?? (input.generationMode === "podcast" ? input.podcastHostVoiceId : null),
        podcast_guest_voice_id:
          resolvedEpisode.podcast_guest_voice_id ?? (input.generationMode === "podcast" ? input.podcastGuestVoiceId : null),
        content_fingerprint: resolvedEpisode.content_fingerprint ?? null,
        storage_tier: resolvedEpisode.storage_tier ?? generationStorageTier,
        storage_bucket: resolvedEpisode.storage_bucket ?? generationStorageBucket,
        storage_path: resolvedEpisode.storage_path ?? storagePath,
        cache_provenance:
          resolvedEpisode.cache_provenance ??
          (cacheResult === "hit"
            ? inferCacheHitProvenance(input.requestedVoiceId, resolvedEpisode.voice_id)
            : generationProvenance),
        variant_generation_reason: resolvedEpisode.variant_generation_reason ?? cache.variantGenerationReason ?? null,
        cache_hit_count: resolvedEpisode.cache_hit_count ?? 0,
        last_accessed_at: resolvedEpisode.last_accessed_at ?? new Date().toISOString(),
        last_cache_hit_at: resolvedEpisode.last_cache_hit_at ?? null,
        contains_swearing: resolvedEpisode.contains_swearing ?? transcriptSafetyAssessment.containsSwearing,
        contains_nsfw: resolvedEpisode.contains_nsfw ?? transcriptSafetyAssessment.isNsfw,
      };

      if (!params.authContext.isAnonymous) {
        const { error: libraryUpsertError } = await params.authContext.serviceClient.from("user_library").upsert({
          user_id: params.authContext.userId,
          episode_id: normalizedEpisode.id,
        });

        if (libraryUpsertError) {
          params.logger.warn("user-library-upsert-failed", {
            episodeId: normalizedEpisode.id,
            errorMessage: libraryUpsertError.message,
            errorCode: libraryUpsertError.code ?? null,
          });
        }
      }

      return {
        episode: normalizedEpisode,
        cacheResult,
        storageTier: normalizedEpisode.storage_tier ?? generationStorageTier,
        storageBucket: normalizedEpisode.storage_bucket ?? generationStorageBucket,
        storagePath: normalizedEpisode.storage_path ?? storagePath,
      };
    },
    commitQuotaUsage: async ({ input, persistedEpisode }) => {
      const cacheProvenance: CacheProvenance =
        persistedEpisode.episode.cache_provenance ??
        (persistedEpisode.cacheResult === "hit"
          ? inferCacheHitProvenance(input.requestedVoiceId, persistedEpisode.episode.voice_id)
          : "canonical_generated");

      const insertedGenerationEvent = await recordGenerationEvent({
        authContext: params.authContext,
        canonicalRequestId: input.canonicalRequestId,
        redditUrlHash: input.redditUrlHash,
        cacheResult: persistedEpisode.cacheResult,
        modelUsed: runtimeConfig.generationModelId,
        storageTier: persistedEpisode.storageTier,
        cacheProvenance,
        latencyMs: 0,
        logger: params.logger,
      });

      return {
        insertedGenerationEvent,
      };
    },
  });

  const result: GenerationEngineResult<
    EpisodeRecord,
    PersistedEpisodeResult,
    GenerationQuotaSnapshot,
    QuotaCommitResult
  > = await generationEngine.execute(engineInput);

  if (result.status === "entitlement_denied") {
    throw new GenerationJobFailure(toEntitlementDeniedMessage(result.entitlement.reason as EntitlementDenyReason), false);
  }

  if (result.status === "cache_hit") {
    return {
      episodeId: result.cache.episode.id,
      cacheResult: "hit",
    };
  }

  return {
    episodeId: result.persistedEpisode.episode.id,
    cacheResult: result.persistedEpisode.cacheResult,
  };
}

function classifyGenerationJobFailure(error: unknown): {
  detail: string;
  retryable: boolean;
  stage: string | null;
} {
  if (error instanceof GenerationJobFailure) {
    return {
      detail: error.message,
      retryable: error.retryable,
      stage: null,
    };
  }

  if (error instanceof GenerationEngineError) {
    if (error.originalError instanceof GenerationJobFailure) {
      return {
        detail: error.originalError.message,
        retryable: error.originalError.retryable,
        stage: error.stage,
      };
    }

    return {
      detail: error.message,
      retryable: true,
      stage: error.stage,
    };
  }

  if (error instanceof Error) {
    return {
      detail: error.message,
      retryable: true,
      stage: null,
    };
  }

  return {
    detail: "Unexpected generation job failure.",
    retryable: true,
    stage: null,
  };
}

async function processGenerationJob(params: {
  authContext: AuthContext;
  authorizationHeader: string;
  job: GenerationJobRow;
  requestId: string;
}): Promise<void> {
  const logger = createRequestLogger(FUNCTION_NAME, params.requestId);
  const processStartedAt = performance.now();

  const startedAtIso = new Date().toISOString();
  const { data: runningJob, error: markRunningError } = await params.authContext.serviceClient
    .from("generation_jobs")
    .update({
      status: "in_progress",
      started_at: startedAtIso,
      error_message: null,
      retryable: true,
    })
    .eq("id", params.job.id)
    .eq("status", "pending")
    .select("*")
    .limit(1)
    .maybeSingle<GenerationJobRow>();

  if (markRunningError) {
    logger.error("job-mark-running-failed", {
      jobId: params.job.id,
      errorMessage: markRunningError.message,
    });
    return;
  }

  if (!runningJob) {
    logger.info("job-not-pending-anymore", {
      jobId: params.job.id,
    });
    return;
  }

  try {
    logger.info("job-processing-start", {
      jobId: runningJob.id,
      canonicalUrl: sanitizeUrl(runningJob.canonical_url),
      generationMode: runningJob.generation_mode,
      voiceId: runningJob.requested_voice_id,
    });

    const redditPayload = await fetchRedditPayload(runningJob.canonical_url);
    const execution = await executeGenerationJob({
      authContext: params.authContext,
      authorizationHeader: params.authorizationHeader,
      job: runningJob,
      redditPayload,
      requestId: params.requestId,
      logger,
    });

    const { error: markSucceededError } = await params.authContext.serviceClient
      .from("generation_jobs")
      .update({
        status: "succeeded",
        episode_id: execution.episodeId,
        error_message: null,
        retryable: false,
        completed_at: new Date().toISOString(),
      })
      .eq("id", runningJob.id);

    if (markSucceededError) {
      logger.error("job-mark-succeeded-failed", {
        jobId: runningJob.id,
        episodeId: execution.episodeId,
        errorMessage: markSucceededError.message,
      });
      return;
    }

    logger.info("job-processing-succeeded", {
      jobId: runningJob.id,
      episodeId: execution.episodeId,
      cacheResult: execution.cacheResult,
      durationMs: elapsedMs(processStartedAt),
    });
  } catch (error) {
    const classified = classifyGenerationJobFailure(error);
    await updateJobFailed({
      authContext: params.authContext,
      logger,
      jobId: runningJob.id,
      message: classified.detail,
      retryable: classified.retryable,
    });
    logger.error("job-processing-exception", {
      jobId: runningJob.id,
      detail: classified.detail,
      retryable: classified.retryable,
      stage: classified.stage,
      error: errorToLog(error),
    });
  }
}

function runInBackground(task: Promise<void>): void {
  const edgeRuntime = (globalThis as { EdgeRuntime?: { waitUntil?: (promise: Promise<unknown>) => void } }).EdgeRuntime;
  if (edgeRuntime?.waitUntil) {
    edgeRuntime.waitUntil(task);
    return;
  }

  void task;
}

initSentry();

serveWithSentry(FUNCTION_NAME, async (request) => {
  const requestId = crypto.randomUUID();
  const logger = createRequestLogger(FUNCTION_NAME, requestId);

  const corsResponse = handleCors(request);
  if (corsResponse) {
    return corsResponse;
  }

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

  const actorContext = resolveActorContext(authContext);
  if (actorContext instanceof Response) {
    return actorContext;
  }

  const authorizationHeader = request.headers.get("authorization");
  if (!authorizationHeader) {
    return problem({
      type: "urn:parsecast:problems:unauthorized",
      title: "Unauthorized",
      status: 401,
      detail: "Missing Authorization header.",
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  let payloadUnknown: unknown;
  try {
    payloadUnknown = await request.json();
  } catch {
    return problem({
      type: "urn:parsecast:problems:invalid-request",
      title: "Invalid request",
      status: 400,
      detail: "Request body must be valid JSON.",
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  const parsedRequest = generationJobsRequestSchema.safeParse(payloadUnknown);
  if (!parsedRequest.success) {
    return problem({
      type: "urn:parsecast:problems:invalid-request",
      title: "Invalid request",
      status: 400,
      detail: formatGenerationJobsRequestIssue(parsedRequest.error.issues[0]),
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  const requestPayload = parsedRequest.data;
  if (requestPayload.mode === "list") {
    const statuses = requestPayload.statuses;
    const limit = parseListLimit(requestPayload.limit);
    let query = authContext.serviceClient
      .from("generation_jobs")
      .select("*")
      .eq("actor_type", actorContext.actorType)
      .eq("actor_key", actorContext.actorKey)
      .order("created_at", { ascending: false })
      .limit(limit);

    if (statuses && statuses.length > 0) {
      query = query.in("status", statuses);
    }

    const { data: jobs, error: jobsError } = await query.returns<Array<GenerationJobRow>>();
    if (jobsError) {
      return problem({
        type: "urn:parsecast:problems:generation-job-list-failed",
        title: "Generation jobs unavailable",
        status: 500,
        detail: jobsError.message,
        instance: `urn:parsecast:req:${requestId}`,
      });
    }

    const response: GenerationJobListResponse = {
      fetchedAt: new Date().toISOString(),
      jobs: (jobs ?? []).map(toGenerationJobListItem),
    };

    return json(response, 200, {
      "x-parsecast-request-id": requestId,
    });
  }

  const redditUrl = readOptionalString(requestPayload.redditUrl);
  if (!redditUrl) {
    return problem({
      type: "urn:parsecast:problems:invalid-request",
      title: "Invalid request",
      status: 400,
      detail: "redditUrl is required.",
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  const defaultVoiceId = await getConfigValue<string>(authContext.serviceClient, "default_voice_id", DEFAULT_VOICE);
  const fallbackVoiceId = readOptionalString(requestPayload.voiceId) ?? defaultVoiceId;
  const generationMode = parseGenerationMode(requestPayload.generationMode);
  const podcastHostVoiceId = readOptionalString(requestPayload.podcastHostVoiceId);
  const podcastGuestVoiceId = readOptionalString(requestPayload.podcastGuestVoiceId);
  const triggerSource = parseTriggerSource(requestPayload.triggerSource);
  const canonicalRequestId = readOptionalString(requestPayload.requestId) ?? requestId;

  const requestedVoiceId = generationMode === "podcast" ? podcastHostVoiceId ?? fallbackVoiceId : fallbackVoiceId;
  let canonicalUrlErrorDetail: string | null = null;
  const canonicalUrl = await resolveCanonicalRedditUrl(redditUrl).catch((error: unknown) => {
    logger.warn("submit-invalid-reddit-url", {
      redditUrl: sanitizeUrl(redditUrl),
      error: errorToLog(error),
    });
    canonicalUrlErrorDetail = error instanceof Error ? error.message : null;
    return null;
  });

  if (!canonicalUrl) {
    return problem({
      type: "urn:parsecast:problems:invalid-request",
      title: "Invalid request",
      status: 400,
      detail: canonicalUrlErrorDetail ?? "Reddit URL could not be normalized.",
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  const redditUrlHash = await sha256Hex(canonicalUrl);
  const { data: existingJob, error: existingJobError } = await authContext.serviceClient
    .from("generation_jobs")
    .select("*")
    .eq("actor_type", actorContext.actorType)
    .eq("actor_key", actorContext.actorKey)
    .eq("request_id", canonicalRequestId)
    .limit(1)
    .maybeSingle<GenerationJobRow>();

  if (existingJobError) {
    return problem({
      type: "urn:parsecast:problems:generation-job-read-failed",
      title: "Generation queue unavailable",
      status: 500,
      detail: existingJobError.message,
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  if (existingJob) {
    if (existingJob.status === "pending") {
      runInBackground(
        processGenerationJob({
          authContext,
          authorizationHeader,
          job: existingJob,
          requestId,
        })
      );
    }

    return json(toGenerationJobCreateResponse(existingJob), 202, {
      "x-parsecast-request-id": requestId,
    });
  }

  const anonymousDeviceRegistrationError = await ensureAnonymousDeviceRegistration({
    authContext,
    actorContext,
    requestId,
    request,
    logger,
  });
  if (anonymousDeviceRegistrationError) {
    return anonymousDeviceRegistrationError;
  }

  const insertPayload = {
    actor_type: actorContext.actorType,
    actor_key: actorContext.actorKey,
    user_id: actorContext.userId,
    anonymous_device_id: actorContext.anonymousDeviceId,
    request_id: canonicalRequestId,
    canonical_url: canonicalUrl,
    reddit_url_hash: redditUrlHash,
    requested_voice_id: requestedVoiceId,
    generation_mode: generationMode,
    podcast_host_voice_id: generationMode === "podcast" ? podcastHostVoiceId : null,
    podcast_guest_voice_id: generationMode === "podcast" ? podcastGuestVoiceId : null,
    trigger_source: triggerSource,
    status: "pending" as const,
    episode_id: null,
    error_message: null,
    retryable: true,
  };

  const { data: insertedJob, error: insertError } = await authContext.serviceClient
    .from("generation_jobs")
    .insert(insertPayload)
    .select("*")
    .single<GenerationJobRow>();

  if (insertError || !insertedJob) {
    return problem({
      type: "urn:parsecast:problems:generation-job-create-failed",
      title: "Generation queue unavailable",
      status: 500,
      detail: insertError?.message ?? "Could not create generation job.",
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  runInBackground(
    processGenerationJob({
      authContext,
      authorizationHeader,
      job: insertedJob,
      requestId,
    })
  );

  return json(toGenerationJobCreateResponse(insertedJob), 202, {
    "x-parsecast-request-id": requestId,
  });
});
