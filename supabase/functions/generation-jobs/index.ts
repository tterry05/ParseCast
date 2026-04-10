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
import {
  describeEntitlementRefundResult,
  refundConsumedEntitlement,
  type EntitlementRefundReason,
} from "../_shared/entitlement-refund.ts";
import { handleCors, json, problem } from "../_shared/http.ts";
import { normalizeRedditUrl } from "../_shared/reddit-url.ts";
import { looksLikeRedditShareToken, resolveRedditShareUrlToCanonicalPostUrl } from "../_shared/reddit-share.ts";
import { initSentry, serveWithSentry } from "../_shared/sentry.ts";
import { createRequestLogger, elapsedMs, errorToLog, sanitizeUrl } from "../_shared/log.ts";
import { z } from "npm:zod@3.24.1";

type GenerationMode = "narration" | "podcast";
type GenerationJobStatus = "pending" | "in_progress" | "succeeded" | "failed";
type GenerationJobTriggerSource = "home" | "search";

interface GenerationJobQueuedResponse {
  requestId: string;
  accepted: true;
  outcome: "queued";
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

interface GenerationJobResolvedRedditIdentity {
  canonicalUrl: string;
  redditUrlHash: string;
}

interface GenerationJobCachedEpisodeMetadata {
  id: string;
  canonicalUrl: string;
  redditUrlHash: string;
  title: string;
  subreddit: string;
  sourcePostId: string | null;
  sourceAuthor: string | null;
  audioUrl: string;
  audioMimeType: string;
  durationSeconds: number | null;
  voiceId: string;
  generationMode: GenerationMode;
  podcastHostVoiceId: string | null;
  podcastGuestVoiceId: string | null;
  generationModel: string;
  generationPromptVersion: string;
  createdAt: string;
}

type CacheHitRefundReason =
  | EntitlementRefundReason
  | "entitlement_denied"
  | "entitlement_source_invalid"
  | "entitlement_check_failed"
  | "refund_failed";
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

interface GenerationJobCacheReusedResponse {
  requestId: string;
  accepted: false;
  outcome: "cache_reused";
  resolvedReddit: GenerationJobResolvedRedditIdentity;
  episode: GenerationJobCachedEpisodeMetadata;
  detail: string;
  cacheHit: CacheHitResolutionMetadata;
}

interface GenerationJobVoiceVariantConfirmationRequiredResponse {
  requestId: string;
  accepted: false;
  outcome: "voice_variant_confirmation_required";
  resolvedReddit: GenerationJobResolvedRedditIdentity;
  requestedVoiceId: string;
  existingVoices: string[];
  existingEpisode: GenerationJobCachedEpisodeMetadata;
  detail: string;
}

type GenerationJobCreateResponse =
  | GenerationJobQueuedResponse
  | GenerationJobCacheReusedResponse
  | GenerationJobVoiceVariantConfirmationRequiredResponse;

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
const VOICE_VARIANT_CONFIRMATION_REQUIRED_DETAIL =
  "A cached episode already exists for this story with a different voice. Resubmit with confirmVoiceVariant=true to queue a new voice variant.";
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

interface RequestedGenerationVariant {
  generationMode: GenerationMode;
  requestedVoiceId: string;
  podcastHostVoiceId: string | null;
  podcastGuestVoiceId: string | null;
}

function toRequestedGenerationVariant(params: {
  generationMode: GenerationMode;
  requestedVoiceId: string;
  podcastHostVoiceId: string | null;
  podcastGuestVoiceId: string | null;
}): RequestedGenerationVariant {
  return {
    generationMode: params.generationMode,
    requestedVoiceId: params.requestedVoiceId,
    podcastHostVoiceId: params.generationMode === "podcast" ? params.podcastHostVoiceId ?? params.requestedVoiceId : null,
    podcastGuestVoiceId: params.generationMode === "podcast" ? params.podcastGuestVoiceId ?? params.requestedVoiceId : null,
  };
}

function normalizeEpisodeGenerationMode(mode: GenerationMode | null | undefined): GenerationMode {
  return mode === "podcast" ? "podcast" : "narration";
}

function episodeMatchesRequestedGenerationVariant(
  episode: EpisodeRecord,
  requestedVariant: RequestedGenerationVariant
): boolean {
  const episodeMode = normalizeEpisodeGenerationMode(episode.generation_mode ?? null);

  if (requestedVariant.generationMode === "podcast") {
    if (episodeMode !== "podcast") {
      return false;
    }

    const requestedHostVoice = requestedVariant.podcastHostVoiceId ?? requestedVariant.requestedVoiceId;
    const requestedGuestVoice = requestedVariant.podcastGuestVoiceId ?? requestedVariant.requestedVoiceId;
    const episodeHostVoice = episode.podcast_host_voice_id ?? episode.voice_id;
    const episodeGuestVoice = episode.podcast_guest_voice_id ?? episode.voice_id;
    return episodeHostVoice === requestedHostVoice && episodeGuestVoice === requestedGuestVoice;
  }

  if (episodeMode !== "narration") {
    return false;
  }

  return episode.voice_id === requestedVariant.requestedVoiceId;
}

function toGenerationJobResolvedRedditIdentity(canonicalUrl: string, redditUrlHash: string): GenerationJobResolvedRedditIdentity {
  return {
    canonicalUrl,
    redditUrlHash,
  };
}

function toGenerationJobCachedEpisodeMetadata(episode: EpisodeRecord): GenerationJobCachedEpisodeMetadata {
  return {
    id: episode.id,
    canonicalUrl: episode.reddit_url,
    redditUrlHash: episode.reddit_url_hash,
    title: episode.title,
    subreddit: episode.subreddit,
    sourcePostId: episode.source_post_id,
    sourceAuthor: episode.source_author,
    audioUrl: episode.audio_url,
    audioMimeType: episode.audio_mime_type,
    durationSeconds: episode.duration_seconds,
    voiceId: episode.voice_id,
    generationMode: episode.generation_mode ?? "narration",
    podcastHostVoiceId: episode.podcast_host_voice_id ?? null,
    podcastGuestVoiceId: episode.podcast_guest_voice_id ?? null,
    generationModel: episode.generation_model,
    generationPromptVersion: episode.generation_prompt_version,
    createdAt: episode.created_at,
  };
}

function toGenerationJobCacheReusedResponse(params: {
  requestId: string;
  canonicalUrl: string;
  redditUrlHash: string;
  episode: EpisodeRecord;
  cacheHit: CacheHitResolutionMetadata;
}): GenerationJobCacheReusedResponse {
  return {
    requestId: params.requestId,
    accepted: false,
    outcome: "cache_reused",
    resolvedReddit: toGenerationJobResolvedRedditIdentity(params.canonicalUrl, params.redditUrlHash),
    episode: toGenerationJobCachedEpisodeMetadata(params.episode),
    detail: params.cacheHit.detail,
    cacheHit: params.cacheHit,
  };
}

function toGenerationJobVoiceVariantConfirmationRequiredResponse(params: {
  requestId: string;
  canonicalUrl: string;
  redditUrlHash: string;
  requestedVoiceId: string;
  existingVoices: string[];
  existingEpisode: EpisodeRecord;
}): GenerationJobVoiceVariantConfirmationRequiredResponse {
  return {
    requestId: params.requestId,
    accepted: false,
    outcome: "voice_variant_confirmation_required",
    resolvedReddit: toGenerationJobResolvedRedditIdentity(params.canonicalUrl, params.redditUrlHash),
    requestedVoiceId: params.requestedVoiceId,
    existingVoices: params.existingVoices,
    existingEpisode: toGenerationJobCachedEpisodeMetadata(params.existingEpisode),
    detail: VOICE_VARIANT_CONFIRMATION_REQUIRED_DETAIL,
  };
}

function toGenerationJobCreateResponse(job: GenerationJobRow): GenerationJobQueuedResponse {
  return {
    requestId: job.request_id,
    accepted: true,
    outcome: "queued",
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
  confirmVoiceVariant: z.unknown().optional(),
  triggerSource: z.unknown().optional(),
  requestId: z.unknown().optional(),
  reddit: z.unknown().optional(),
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

  if (payload.confirmVoiceVariant !== undefined && typeof payload.confirmVoiceVariant !== "boolean") {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["confirmVoiceVariant"],
      message: "confirmVoiceVariant must be a boolean when provided.",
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
  if (rootPath === "confirmVoiceVariant") {
    return issue.message || "confirmVoiceVariant must be a boolean when provided.";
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

const REDDIT_FETCH_HEADERS = {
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
} as const;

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

const INLINE_REDDIT_MEDIA_TYPES = ["self", "image", "video", "link", "gallery", "unknown"] as const;
type InlineRedditMediaType = (typeof INLINE_REDDIT_MEDIA_TYPES)[number];

function parseInlineRedditMediaType(value: string | null): InlineRedditMediaType {
  if (!value) {
    return "unknown";
  }

  const normalized = value.toLowerCase();
  if ((INLINE_REDDIT_MEDIA_TYPES as readonly string[]).includes(normalized)) {
    return normalized as InlineRedditMediaType;
  }
  return "unknown";
}

function parseInlineRedditPayload(params: {
  payload: unknown;
  canonicalUrl: string;
  fallbackSubreddit: string | null;
  fallbackSourcePostId: string | null;
}): RedditGenerationPayload | null {
  if (!isRecord(params.payload)) {
    return null;
  }

  const title = readString(params.payload, "title");
  const body = readString(params.payload, "body");
  if (!title || !body) {
    return null;
  }

  const mediaHintsPayload = readRecord(params.payload, "mediaHints");
  const mediaType = parseInlineRedditMediaType(readString(mediaHintsPayload ?? {}, "mediaType"));
  const hasMedia = readBoolean(mediaHintsPayload ?? {}, "hasMedia") ?? false;
  const hasImage = readBoolean(mediaHintsPayload ?? {}, "hasImage") ?? false;
  const hasVideo = readBoolean(mediaHintsPayload ?? {}, "hasVideo") ?? false;
  const isNsfw = readBoolean(mediaHintsPayload ?? {}, "isNsfw") ?? false;
  const domain = readString(mediaHintsPayload ?? {}, "domain");
  const outboundUrl = readString(mediaHintsPayload ?? {}, "outboundUrl");

  const parsedSubreddit =
    normalizeSubreddit(readString(params.payload, "subreddit")) ?? params.fallbackSubreddit ?? "r/unknown";
  const parsedSourcePostId =
    normalizeSourcePostId(readString(params.payload, "sourcePostId")) ?? params.fallbackSourcePostId;
  const author = readString(params.payload, "author") ?? "unknown";

  return {
    canonicalUrl: params.canonicalUrl,
    title,
    body,
    author,
    subreddit: parsedSubreddit,
    sourcePostId: parsedSourcePostId,
    mediaHints: {
      mediaType,
      hasMedia,
      hasImage,
      hasVideo,
      isNsfw,
      domain,
      outboundUrl,
    },
  };
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((part) => part.toString(16).padStart(2, "0")).join("");
}

async function resolveCanonicalRedditUrl(input: string): Promise<string> {
  const normalized = normalizeRedditUrl(input);
  let resolvedCanonicalUrl: string | null = null;
  const shouldAttemptShareResolution = Boolean(
    normalized.postId && (normalized.isShareLink || looksLikeRedditShareToken(normalized.postId))
  );

  if (shouldAttemptShareResolution && normalized.postId) {
    resolvedCanonicalUrl = await resolveRedditShareUrlToCanonicalPostUrl({
      postId: normalized.postId,
      subreddit: normalized.subreddit,
    });

    if (!resolvedCanonicalUrl) {
      // Opaque share tokens should never be treated as stable post ids.
      // For short uppercase ids (for example comments/AbC123), fall back to lowercase.
      const looksLikeOpaqueShareToken = normalized.isShareLink || normalized.postId.length > 8;
      if (looksLikeOpaqueShareToken) {
        throw new Error(REDDIT_SHARE_RESOLUTION_ERROR_DETAIL);
      }
    }
  }

  const normalizedResolved = normalizeRedditUrl(resolvedCanonicalUrl ?? normalized.canonicalUrl);
  const sourcePostId =
    normalizeSourcePostId(normalizedResolved.postId) ??
    (normalizedResolved.postId ? normalizedResolved.postId.toLowerCase() : null);

  if (!sourcePostId) {
    throw new Error("Reddit URL could not be normalized.");
  }

  // Canonicalize hashing identity to /comments/{postId} so id-only and subreddit URLs collapse to one key.
  return `https://www.reddit.com/comments/${sourcePostId.toLowerCase()}/`;
}

function extractFirstRedditPostData(payload: unknown): Record<string, unknown> | null {
  if (Array.isArray(payload)) {
    const listing = payload[0];
    if (!isRecord(listing)) {
      return null;
    }

    const listingData = readRecord(listing, "data");
    if (!listingData) {
      return null;
    }

    const children = listingData.children;
    if (!Array.isArray(children) || children.length === 0 || !isRecord(children[0])) {
      return null;
    }

    return readRecord(children[0], "data");
  }

  if (!isRecord(payload)) {
    return null;
  }

  const listingData = readRecord(payload, "data");
  if (!listingData) {
    return null;
  }

  const children = listingData.children;
  if (!Array.isArray(children) || children.length === 0 || !isRecord(children[0])) {
    return null;
  }

  return readRecord(children[0], "data");
}

async function fetchRedditPayload(canonicalUrl: string): Promise<RedditGenerationPayload> {
  const normalizedCanonical = normalizeRedditUrl(canonicalUrl);
  const sourcePostId = normalizeSourcePostId(normalizedCanonical.postId) ?? normalizedCanonical.postId;
  const redditJsonUrl = `${trimTrailingSlash(canonicalUrl)}.json?raw_json=1`;
  const candidateUrls = new Set<string>([redditJsonUrl]);
  if (sourcePostId) {
    candidateUrls.add(`https://www.reddit.com/by_id/t3_${sourcePostId}.json?raw_json=1`);
    candidateUrls.add(`https://www.reddit.com/api/info.json?id=t3_${sourcePostId}&raw_json=1`);
    candidateUrls.add(`https://api.reddit.com/comments/${sourcePostId}.json?raw_json=1`);
    candidateUrls.add(`https://api.reddit.com/api/info.json?id=t3_${sourcePostId}`);
    candidateUrls.add(`https://old.reddit.com/comments/${sourcePostId}/.json?raw_json=1`);
  }

  let lastHttpStatus: number | null = null;
  const fetchAttemptDiagnostics: string[] = [];
  let firstChildData: Record<string, unknown> | null = null;
  for (const candidateUrl of candidateUrls) {
    const candidateLabel = candidateUrl.replace(/^https?:\/\//, "").replace(/\?.*$/, "");
    let response: Response;
    try {
      response = await fetch(candidateUrl, {
        method: "GET",
        headers: REDDIT_FETCH_HEADERS,
        signal: AbortSignal.timeout(REDDIT_FETCH_TIMEOUT_MS),
      });
    } catch {
      fetchAttemptDiagnostics.push(`${candidateLabel}=network_error`);
      continue;
    }

    if (!response.ok) {
      lastHttpStatus = response.status;
      fetchAttemptDiagnostics.push(`${candidateLabel}=${response.status}`);
      continue;
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      fetchAttemptDiagnostics.push(`${candidateLabel}=invalid_json`);
      continue;
    }

    const extractedPostData = extractFirstRedditPostData(payload);
    if (!extractedPostData) {
      fetchAttemptDiagnostics.push(`${candidateLabel}=payload_missing_post_data`);
      continue;
    }

    firstChildData = extractedPostData;
    fetchAttemptDiagnostics.push(`${candidateLabel}=ok`);
    break;
  }

  if (!firstChildData) {
    const diagnosticsSuffix =
      fetchAttemptDiagnostics.length > 0 ? ` Attempts: ${fetchAttemptDiagnostics.join(", ")}.` : "";
    if (lastHttpStatus !== null) {
      throw new Error(`Reddit fetch failed with HTTP ${lastHttpStatus}.${diagnosticsSuffix}`);
    }
    throw new Error(`Reddit post data was not found.${diagnosticsSuffix}`);
  }

  const title = readString(firstChildData, "title");
  if (!title) {
    throw new Error("Reddit post title was missing.");
  }

  const canonicalSubreddit = normalizedCanonical.subreddit;
  const subredditFromPost = normalizeSubreddit(readString(firstChildData, "subreddit"));
  const subreddit = subredditFromPost ?? canonicalSubreddit ?? "r/unknown";
  const normalizedPostId = normalizeSourcePostId(readString(firstChildData, "id")) ?? normalizedCanonical.postId;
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
    sourcePostId: normalizedPostId ?? null,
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

async function ensureCacheHitEpisodeInLibrary(params: {
  authContext: AuthContext;
  episodeId: string;
  logger: ReturnType<typeof createRequestLogger>;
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

async function resolveSubmitCacheHitRefund(params: {
  authContext: AuthContext;
  authorizationHeader: string;
  canonicalRequestId: string;
  requiredCredits: 1 | 2;
  requestId: string;
  logger: ReturnType<typeof createRequestLogger>;
}): Promise<CacheHitRefundResolution> {
  let entitlementDecision: GenerationEntitlementDecision;
  try {
    entitlementDecision = await checkGenerationEntitlement({
      authContext: params.authContext,
      authorizationHeader: params.authorizationHeader,
      requiredCredits: params.requiredCredits,
      canonicalRequestId: params.canonicalRequestId,
      requestId: params.requestId,
      logger: params.logger,
    });
  } catch (error) {
    params.logger.warn("submit-cache-hit-entitlement-check-failed", {
      canonicalRequestId: params.canonicalRequestId,
      requiredCredits: params.requiredCredits,
      error: errorToLog(error),
    });
    return {
      attempted: false,
      refunded: false,
      reason: "entitlement_check_failed",
      message: "Cache hit served, but we couldn’t verify entitlement refund state.",
    };
  }

  if (!entitlementDecision.allowed) {
    return {
      attempted: false,
      refunded: false,
      reason: "entitlement_denied",
      message: "No additional credit was consumed.",
    };
  }

  const entitlementSource = parseEntitlementSource(entitlementDecision.source);
  if (!entitlementSource) {
    params.logger.warn("submit-cache-hit-refund-source-invalid", {
      canonicalRequestId: params.canonicalRequestId,
      source: entitlementDecision.source,
      requiredCredits: entitlementDecision.requiredCredits,
    });
    return {
      attempted: false,
      refunded: false,
      reason: "entitlement_source_invalid",
      message: "No additional credit was consumed.",
    };
  }

  try {
    const refundResult = await refundConsumedEntitlement({
      authContext: params.authContext,
      canonicalRequestId: params.canonicalRequestId,
      source: entitlementSource,
      requiredCredits: entitlementDecision.requiredCredits,
      logger: params.logger,
    });
    return {
      attempted: true,
      refunded: refundResult.refunded,
      reason: refundResult.reason,
      message: describeEntitlementRefundResult(refundResult),
    };
  } catch (error) {
    params.logger.error("submit-cache-hit-refund-failed", {
      canonicalRequestId: params.canonicalRequestId,
      source: entitlementSource,
      requiredCredits: entitlementDecision.requiredCredits,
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
  return `Cached episode reused for this voice. ${params.refund.message} ${params.libraryAdd.message}`;
}

async function readUsageQuotaSnapshot(params: {
  authContext: AuthContext;
  logger: ReturnType<typeof createRequestLogger>;
}): Promise<GenerationQuotaSnapshot> {
  const fallback = buildFallbackUsageQuotaSnapshot();

  if (params.authContext.isAnonymous) {
    const anonymousDeviceId = requireAnonymousDeviceId(params.authContext);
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
        isAnonymous: true,
        errorMessage: error?.message ?? "Anonymous quota RPC returned no data.",
      });
      return fallback;
    }

    return normalizeUsageQuotaSnapshot(data[0] ?? null) ?? fallback;
  }

  const { data, error } = await params.authContext.serviceClient.rpc<UsageQuotaCounterRow>(
    "get_generation_char_quota",
    {
      p_user_id: params.authContext.userId,
    }
  );

  if (error || !data) {
    params.logger.warn("usage-quota-read-failed", {
      isAnonymous: false,
      errorMessage: error?.message ?? "User quota RPC returned no data.",
    });
    return fallback;
  }

  return normalizeUsageQuotaSnapshot(data[0] ?? null) ?? fallback;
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
}): Promise<GenerationCacheLookupResult<EpisodeRecord>> {
  const { data: hashMatchedEpisodes, error } = await params.authContext.serviceClient
    .from("episodes")
    .select("*")
    .eq("reddit_url_hash", params.input.redditUrlHash)
    .order("created_at", { ascending: false })
    .returns<Array<EpisodeRecord>>();

  if (error) {
    throw new GenerationJobFailure(`Cache query failed: ${error.message}`, true);
  }

  let mergedCacheCandidates = [...(hashMatchedEpisodes ?? [])];
  const sourcePostId = normalizeSourcePostId(params.input.redditPost.sourcePostId);
  if (sourcePostId) {
    const { data: sourcePostMatchedEpisodes, error: sourcePostLookupError } = await params.authContext.serviceClient
      .from("episodes")
      .select("*")
      .eq("source_post_id", sourcePostId)
      .order("created_at", { ascending: false })
      .returns<Array<EpisodeRecord>>();
    if (sourcePostLookupError) {
      throw new GenerationJobFailure(`Cache query by source_post_id failed: ${sourcePostLookupError.message}`, true);
    }

    const mergedByEpisodeId = new Map<string, EpisodeRecord>();
    for (const episode of [...mergedCacheCandidates, ...(sourcePostMatchedEpisodes ?? [])]) {
      mergedByEpisodeId.set(episode.id, episode);
    }
    mergedCacheCandidates = [...mergedByEpisodeId.values()].sort((left, right) =>
      right.created_at.localeCompare(left.created_at)
    );
  }

  const anyCacheEpisode = mergedCacheCandidates[0] ?? null;
  const hasAnyCache = Boolean(anyCacheEpisode);
  const requestedVariant = toRequestedGenerationVariant({
    generationMode: params.input.generationMode,
    requestedVoiceId: params.input.requestedVoiceId,
    podcastHostVoiceId: params.input.podcastHostVoiceId,
    podcastGuestVoiceId: params.input.podcastGuestVoiceId,
  });
  const exactVariantCacheEpisode =
    mergedCacheCandidates.find((row) => episodeMatchesRequestedGenerationVariant(row, requestedVariant)) ?? null;

  if (exactVariantCacheEpisode) {
    return {
      cache: "hit",
      selectedVoiceId: exactVariantCacheEpisode.voice_id,
      hadExistingStory: hasAnyCache,
      episode: exactVariantCacheEpisode,
    };
  }

  return {
    cache: "miss",
    selectedVoiceId: params.input.requestedVoiceId,
    hadExistingStory: hasAnyCache,
    variantGenerationReason: hasAnyCache ? "requested-variant-missing" : null,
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

      await ensureCacheHitEpisodeInLibrary({
        authContext: params.authContext,
        episodeId: normalizedEpisode.id,
        logger: params.logger,
        logEvent: "user-library-upsert-failed",
      });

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
  redditPayloadOverride?: RedditGenerationPayload | null;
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

    const redditPayload = params.redditPayloadOverride ?? await fetchRedditPayload(runningJob.canonical_url);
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
  const confirmVoiceVariant = requestPayload.confirmVoiceVariant === true;
  const triggerSource = parseTriggerSource(requestPayload.triggerSource);
  const canonicalRequestId = readOptionalString(requestPayload.requestId) ?? requestId;

  const requestedVoiceId = generationMode === "podcast" ? podcastHostVoiceId ?? fallbackVoiceId : fallbackVoiceId;
  const requestedVariant = toRequestedGenerationVariant({
    generationMode,
    requestedVoiceId,
    podcastHostVoiceId,
    podcastGuestVoiceId,
  });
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
  const canonicalPostId = normalizeSourcePostId(normalizeRedditUrl(canonicalUrl).postId);
  const fallbackSubreddit = normalizeSubreddit(normalizeRedditUrl(redditUrl).subreddit);
  const hasInlineRedditPayload = requestPayload.reddit !== undefined;
  const inlineRedditPayload = parseInlineRedditPayload({
    payload: requestPayload.reddit,
    canonicalUrl,
    fallbackSubreddit,
    fallbackSourcePostId: canonicalPostId,
  });
  if (hasInlineRedditPayload && !inlineRedditPayload) {
    return problem({
      type: "urn:parsecast:problems:invalid-request",
      title: "Invalid request",
      status: 400,
      detail: "reddit payload is invalid.",
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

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
          redditPayloadOverride: inlineRedditPayload,
        })
      );
    }

    return json(toGenerationJobCreateResponse(existingJob), 202, {
      "x-parsecast-request-id": requestId,
    });
  }

  const { data: hashMatchedEpisodes, error: cacheLookupError } = await authContext.serviceClient
    .from("episodes")
    .select("*")
    .eq("reddit_url_hash", redditUrlHash)
    .order("created_at", { ascending: false })
    .returns<Array<EpisodeRecord>>();

  if (cacheLookupError) {
    return problem({
      type: "urn:parsecast:problems:generation-cache-lookup-failed",
      title: "Generation queue unavailable",
      status: 500,
      detail: cacheLookupError.message,
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  let mergedCacheCandidates = [...(hashMatchedEpisodes ?? [])];
  if (canonicalPostId) {
    const { data: sourcePostMatchedEpisodes, error: sourcePostCacheLookupError } = await authContext.serviceClient
      .from("episodes")
      .select("*")
      .eq("source_post_id", canonicalPostId)
      .order("created_at", { ascending: false })
      .returns<Array<EpisodeRecord>>();
    if (sourcePostCacheLookupError) {
      return problem({
        type: "urn:parsecast:problems:generation-cache-lookup-failed",
        title: "Generation queue unavailable",
        status: 500,
        detail: sourcePostCacheLookupError.message,
        instance: `urn:parsecast:req:${requestId}`,
      });
    }

    const mergedByEpisodeId = new Map<string, EpisodeRecord>();
    for (const episode of [...mergedCacheCandidates, ...(sourcePostMatchedEpisodes ?? [])]) {
      mergedByEpisodeId.set(episode.id, episode);
    }
    mergedCacheCandidates = [...mergedByEpisodeId.values()].sort((left, right) =>
      right.created_at.localeCompare(left.created_at)
    );
  }

  const exactVariantCachedEpisode =
    mergedCacheCandidates.find((episode) => episodeMatchesRequestedGenerationVariant(episode, requestedVariant)) ?? null;
  if (exactVariantCachedEpisode) {
    await updateCachedEpisodeAccess({
      authContext,
      episode: exactVariantCachedEpisode,
      logger,
    });

    const cacheHitLibraryAdd = await ensureCacheHitEpisodeInLibrary({
      authContext,
      episodeId: exactVariantCachedEpisode.id,
      logger,
      logEvent: "submit-cache-hit-user-library-upsert-failed",
    });
    const cacheHitRefund = await resolveSubmitCacheHitRefund({
      authContext,
      authorizationHeader,
      canonicalRequestId,
      requiredCredits: resolveRequiredCredits(generationMode),
      requestId,
      logger,
    });
    const cacheHitDetail = buildCacheHitDetail({
      refund: cacheHitRefund,
      libraryAdd: cacheHitLibraryAdd,
    });

    await recordGenerationEvent({
      authContext,
      canonicalRequestId,
      redditUrlHash,
      cacheResult: "hit",
      modelUsed: exactVariantCachedEpisode.generation_model,
      storageTier: exactVariantCachedEpisode.storage_tier ?? "hot",
      cacheProvenance: inferCacheHitProvenance(requestedVoiceId, exactVariantCachedEpisode.voice_id),
      latencyMs: 0,
      logger,
    });

    return json(
      toGenerationJobCacheReusedResponse({
        requestId: canonicalRequestId,
        canonicalUrl,
        redditUrlHash,
        episode: exactVariantCachedEpisode,
        cacheHit: {
          detail: cacheHitDetail,
          refund: cacheHitRefund,
          libraryAdd: cacheHitLibraryAdd,
        },
      }),
      200,
      {
        "x-parsecast-request-id": requestId,
      }
    );
  }

  const newestVariantEpisode = mergedCacheCandidates[0] ?? null;
  if (newestVariantEpisode && !confirmVoiceVariant) {
    const existingVoices = [...new Set(mergedCacheCandidates.map((episode) => episode.voice_id))];

    return json(
      toGenerationJobVoiceVariantConfirmationRequiredResponse({
        requestId: canonicalRequestId,
        canonicalUrl,
        redditUrlHash,
        requestedVoiceId,
        existingVoices,
        existingEpisode: newestVariantEpisode,
      }),
      200,
      {
        "x-parsecast-request-id": requestId,
      }
    );
  }

  let duplicateVariantJobQuery = authContext.serviceClient
    .from("generation_jobs")
    .select("*")
    .eq("actor_type", actorContext.actorType)
    .eq("actor_key", actorContext.actorKey)
    .eq("reddit_url_hash", redditUrlHash)
    .eq("generation_mode", generationMode)
    .eq("requested_voice_id", requestedVoiceId)
    .in("status", ["pending", "in_progress"])
    .order("created_at", { ascending: false })
    .limit(1);

  if (generationMode === "podcast") {
    duplicateVariantJobQuery = duplicateVariantJobQuery
      .eq("podcast_host_voice_id", requestedVariant.podcastHostVoiceId)
      .eq("podcast_guest_voice_id", requestedVariant.podcastGuestVoiceId);
  } else {
    duplicateVariantJobQuery = duplicateVariantJobQuery.is("podcast_host_voice_id", null).is("podcast_guest_voice_id", null);
  }

  const { data: duplicateVariantJob, error: duplicateVariantJobError } =
    await duplicateVariantJobQuery.maybeSingle<GenerationJobRow>();
  if (duplicateVariantJobError) {
    return problem({
      type: "urn:parsecast:problems:generation-job-read-failed",
      title: "Generation queue unavailable",
      status: 500,
      detail: duplicateVariantJobError.message,
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  if (duplicateVariantJob) {
    if (duplicateVariantJob.status === "pending") {
      runInBackground(
        processGenerationJob({
          authContext,
          authorizationHeader,
          job: duplicateVariantJob,
          requestId,
          redditPayloadOverride: inlineRedditPayload,
        })
      );
    }

    return json(toGenerationJobCreateResponse(duplicateVariantJob), 202, {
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
    podcast_host_voice_id: generationMode === "podcast" ? requestedVariant.podcastHostVoiceId : null,
    podcast_guest_voice_id: generationMode === "podcast" ? requestedVariant.podcastGuestVoiceId : null,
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
      redditPayloadOverride: inlineRedditPayload,
    })
  );

  return json(toGenerationJobCreateResponse(insertedJob), 202, {
    "x-parsecast-request-id": requestId,
  });
});
