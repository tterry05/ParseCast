import type {
  ApiResult,
  ClientConfigResponse,
  EntitlementDenialReason,
  Episode,
  GenerationJobCreateRequest,
  GenerationJobCreateResponse,
  GenerationJobListRequest,
  GenerationJobListResponse,
  EpisodeRow,
  GenerationMode,
  GenerateAudioRequest,
  GenerateAudioInternalRequest,
  GenerateAudioSuccessResponse,
  HotStoriesResponse,
  HotStoriesRequest,
  ProblemDetails,
  RecordPlayResponse,
  ToggleEpisodeLikeRequest,
  ToggleEpisodeLikeResponse,
  UsageQuotaResponse,
  VoiceId,
} from "@/src/types";
import { SUPPORTED_VOICE_IDS, NARRATION_VOICE_IDS, PODCAST_VOICE_IDS } from "@/src/types";
import { runtimeConfig } from "@/src/config/runtime";
import {
  invokeEdgeFunction,
  mapFunctionError as mapSharedFunctionError,
  mapProblem,
} from "@/src/services/edge-function.service";
import { supabase } from "@/src/services/supabase";
import { canonicalizeAndHashRedditUrl } from "@/src/utils";
import { normalizeRedditPostId, normalizeSubredditLabel, UNKNOWN_SUBREDDIT_LABEL } from "@/src/utils/reddit-normalization";
import { createClientLogger } from "@/src/utils/client-logger";
import {
  looksLikeRedditShareToken,
  resolveRedditShareUrlToCanonicalPostUrl,
} from "@/src/utils/reddit-share";

const audioServiceLogger = createClientLogger("audio-service");
const supportedVoiceIdSet = new Set<string>(SUPPORTED_VOICE_IDS);

function toSupportedVoiceId(value: string | null | undefined): VoiceId | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  return supportedVoiceIdSet.has(trimmed) ? (trimmed as VoiceId) : null;
}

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

function parseEntitlementReason(value: unknown): EntitlementDenialReason | null {
  if (value === "no_trial" || value === "no_credits" || value === "not_premium" || value === "device_trial_exhausted") {
    return value;
  }

  return null;
}

function parseToggleEpisodeLikeResponse(payload: unknown): ToggleEpisodeLikeResponse | null {
  if (!payload || typeof payload !== "object") {
    return null;
  }

  const record = payload as Record<string, unknown>;
  const episodeIdCandidate = record.episodeId ?? record.episode_id;
  const likeCountCandidate = record.likeCount ?? record.like_count;
  const updatedAtCandidate = record.updatedAt ?? record.updated_at;

  if (typeof episodeIdCandidate !== "string" || episodeIdCandidate.trim().length === 0) {
    return null;
  }

  if (typeof record.liked !== "boolean" || typeof record.changed !== "boolean") {
    return null;
  }

  const likeCount = parseNonNegativeNumber(likeCountCandidate, Number.NaN);
  if (!Number.isFinite(likeCount)) {
    return null;
  }

  const updatedAt = parseOptionalIsoTimestamp(updatedAtCandidate);
  if (!updatedAt) {
    return null;
  }

  return {
    episodeId: episodeIdCandidate,
    liked: record.liked,
    likeCount,
    changed: record.changed,
    updatedAt,
  };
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

export async function mapFunctionError(error: unknown): Promise<ProblemDetails> {
  return mapSharedFunctionError(error, {
    metadataExtractor: (payload) => {
      const entitlement = extractEntitlementProblemMetadata(payload);
      return entitlement ? { entitlement } : null;
    },
  });
}

export function mapEpisodeRow(row: EpisodeRow): Episode {
  const generationMode: GenerationMode = row.generation_mode === "podcast" ? "podcast" : "narration";
  const voiceId = toSupportedVoiceId(row.voice_id) ?? "Puck";
  return {
    id: row.id,
    redditUrl: row.reddit_url,
    redditUrlHash: row.reddit_url_hash,
    subreddit: row.subreddit,
    title: row.title,
    sourcePostId: row.source_post_id,
    sourceAuthor: row.source_author,
    audioUrl: row.audio_url,
    audioMimeType: row.audio_mime_type,
    durationSeconds: row.duration_seconds,
    voiceId,
    generationMode,
    podcastHostVoiceId: toSupportedVoiceId(row.podcast_host_voice_id),
    podcastGuestVoiceId: toSupportedVoiceId(row.podcast_guest_voice_id),
    generationModel: row.generation_model,
    generationPromptVersion: row.generation_prompt_version,
    createdAt: row.created_at,
    containsSwearing: row.contains_swearing,
    sourceIsNsfw: row.contains_nsfw,
  };
}

export interface IAudioService {
  generateAudio(request: GenerateAudioRequest): Promise<ApiResult<GenerateAudioSuccessResponse>>;
  submitGenerationJob(request: GenerationJobCreateRequest): Promise<ApiResult<GenerationJobCreateResponse>>;
  listGenerationJobs(request?: GenerationJobListRequest): Promise<ApiResult<GenerationJobListResponse>>;
  getUsageQuota(): Promise<ApiResult<UsageQuotaResponse>>;
  recordPlay(episodeId: string, requestId?: string): Promise<ApiResult<RecordPlayResponse>>;
  getClientConfig(): Promise<ApiResult<ClientConfigResponse>>;
  getHotStories(request?: HotStoriesRequest): Promise<ApiResult<HotStoriesResponse>>;
  toggleEpisodeLike(request: ToggleEpisodeLikeRequest): Promise<ApiResult<ToggleEpisodeLikeResponse>>;
}

interface RedditGenerationMediaHints {
  mediaType: "self" | "image" | "video" | "link" | "gallery" | "unknown";
  hasMedia: boolean;
  hasImage: boolean;
  hasVideo: boolean;
  isNsfw: boolean;
  domain?: string | undefined;
  outboundUrl?: string | undefined;
}

interface RedditPostForGeneration {
  title: string;
  body: string;
  author: string;
  subreddit: string;
  sourcePostId?: string | undefined;
  mediaHints: RedditGenerationMediaHints;
}

type RedditMediaType = "self" | "image" | "video" | "link" | "gallery" | "unknown";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object";
}

function sanitizeRedditInputForLog(input: string): {
  inputLength: number;
  host: string | null;
  pathPreview: string | null;
} {
  const trimmed = input.trim();
  if (trimmed.length === 0) {
    return {
      inputLength: 0,
      host: null,
      pathPreview: null,
    };
  }

  try {
    const parsed = new URL(trimmed);
    return {
      inputLength: trimmed.length,
      host: parsed.host,
      pathPreview: parsed.pathname.slice(0, 120),
    };
  } catch {
    const pathLikePreview = trimmed.replace(/^https?:\/\//i, "").slice(0, 120);
    return {
      inputLength: trimmed.length,
      host: null,
      pathPreview: pathLikePreview,
    };
  }
}

function sanitizeAudioUrlForLog(audioUrl: string): {
  host: string | null;
  pathPreview: string | null;
} {
  const trimmed = audioUrl.trim();
  if (trimmed.length === 0) {
    return {
      host: null,
      pathPreview: null,
    };
  }

  try {
    const parsed = new URL(trimmed);
    return {
      host: parsed.host,
      pathPreview: parsed.pathname.slice(0, 160),
    };
  } catch {
    return {
      host: null,
      pathPreview: trimmed.slice(0, 160),
    };
  }
}

function readStringField(record: Record<string, unknown>, key: string): string | null {
  const value = record[key];
  return typeof value === "string" ? value : null;
}

function readBooleanField(record: Record<string, unknown>, key: string): boolean | null {
  const value = record[key];
  return typeof value === "boolean" ? value : null;
}

function resolveMediaType(params: {
  postHint: string | null;
  hasImage: boolean;
  hasVideo: boolean;
  hasGallery: boolean;
  outboundUrl: string | null;
}): RedditMediaType {
  const normalizedHint = params.postHint?.toLowerCase() ?? null;

  if (params.hasGallery) {
    return "gallery";
  }
  if (params.hasVideo || normalizedHint === "hosted:video" || normalizedHint === "rich:video") {
    return "video";
  }
  if (params.hasImage || normalizedHint === "image") {
    return "image";
  }
  if (normalizedHint === "self") {
    return "self";
  }
  if (normalizedHint === "link" || Boolean(params.outboundUrl)) {
    return "link";
  }

  return "unknown";
}

function parseRedditPostRecord(payload: unknown): Record<string, unknown> | null {
  const listingCandidate = Array.isArray(payload) ? payload[0] : payload;
  if (!isRecord(listingCandidate)) {
    return null;
  }

  const listingData = listingCandidate.data;
  if (!isRecord(listingData)) {
    return null;
  }

  const children = listingData.children;
  if (!Array.isArray(children) || children.length === 0) {
    return null;
  }

  const firstChild = children[0];
  if (!isRecord(firstChild) || !isRecord(firstChild.data)) {
    return null;
  }

  return firstChild.data;
}

export class AudioService implements IAudioService {
  private async fetchRedditJson(url: string): Promise<RedditPostForGeneration> {
    const jsonUrl = url.endsWith(".json") ? url : `${url.replace(/\/$/, "")}.json`;
    const response = await fetch(jsonUrl, {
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
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch Reddit data (${response.status} ${response.statusText || "unknown"}).`);
    }

    const payload = await response.json();
    const post = parseRedditPostRecord(payload);
    if (!post) {
      throw new Error("Could not find post data in Reddit JSON response.");
    }

    const title = readStringField(post, "title")?.trim() ?? "";
    const selfText = readStringField(post, "selftext")?.trim() ?? "";
    const author = readStringField(post, "author")?.trim() ?? "";
    const subredditFromPost =
      normalizeSubredditLabel(readStringField(post, "subreddit_name_prefixed")) ??
      normalizeSubredditLabel(readStringField(post, "subreddit"));
    const sourcePostId = normalizeRedditPostId(readStringField(post, "id"));
    const postHint = readStringField(post, "post_hint")?.trim().toLowerCase() ?? null;
    const hasVideo = readBooleanField(post, "is_video") ?? false;
    const hasGallery = readBooleanField(post, "is_gallery") ?? false;
    const isNsfw = readBooleanField(post, "over_18") ?? false;
    const domain = readStringField(post, "domain")?.trim() || null;
    const outboundUrl =
      readStringField(post, "url_overridden_by_dest")?.trim() || readStringField(post, "url")?.trim() || null;

    const preview = post.preview;
    const hasPreviewImage = isRecord(preview) && Array.isArray(preview.images) && preview.images.length > 0;
    const mediaMetadata = post.media_metadata;
    const hasMediaMetadata = isRecord(mediaMetadata) && Object.keys(mediaMetadata).length > 0;
    const hasImage = hasPreviewImage || hasMediaMetadata || postHint === "image";

    const mediaType = resolveMediaType({
      postHint,
      hasImage,
      hasVideo,
      hasGallery,
      outboundUrl,
    });

    return {
      title: title || "Untitled Reddit post",
      body: selfText || title || "",
      author: author || "unknown",
      subreddit: subredditFromPost || UNKNOWN_SUBREDDIT_LABEL,
      sourcePostId: sourcePostId ?? undefined,
      mediaHints: {
        mediaType,
        hasMedia: hasImage || hasVideo || hasGallery || Boolean(outboundUrl),
        hasImage,
        hasVideo,
        isNsfw,
        domain: domain ?? undefined,
        outboundUrl: outboundUrl ?? undefined,
      },
    };
  }

  private async fetchRedditPostForGeneration(params: {
    canonicalUrl: string;
    subreddit: string | null;
    postId: string | null;
    isShareLink: boolean;
  }): Promise<RedditPostForGeneration> {
    const candidateUrls = new Set<string>([params.canonicalUrl]);
    if (params.postId) {
      candidateUrls.add(`https://www.reddit.com/by_id/t3_${params.postId}`);
    }

    const shouldAttemptShareResolution = Boolean(
      params.postId && (params.isShareLink || looksLikeRedditShareToken(params.postId))
    );
    let shareResolvedCanonicalUrl: string | null = null;
    if (shouldAttemptShareResolution && params.postId) {
      shareResolvedCanonicalUrl = await resolveRedditShareUrlToCanonicalPostUrl({
        postId: params.postId,
        subreddit: params.subreddit,
      });
      if (shareResolvedCanonicalUrl) {
        candidateUrls.add(shareResolvedCanonicalUrl);
      }

      candidateUrls.add(
        params.subreddit
          ? `https://www.reddit.com/${params.subreddit}/comments/${params.postId}/`
          : `https://www.reddit.com/comments/${params.postId}/`
      );
    }

    let lastError: Error | null = null;
    for (const candidateUrl of candidateUrls) {
      try {
        const redditPost = await this.fetchRedditJson(candidateUrl);
        return {
          ...redditPost,
          subreddit: redditPost.subreddit || params.subreddit || UNKNOWN_SUBREDDIT_LABEL,
          sourcePostId: redditPost.sourcePostId ?? params.postId ?? undefined,
        };
      } catch (error) {
        lastError = error instanceof Error ? error : new Error("Unknown Reddit fetch error.");
      }
    }

    if (shouldAttemptShareResolution && !shareResolvedCanonicalUrl) {
      throw new Error(
        "Could not resolve this Reddit share link. Open the post in Reddit, copy the full /comments/... URL, and try again."
      );
    }

    throw lastError ?? new Error("Unable to fetch Reddit post content.");
  }

  async generateAudio(request: GenerateAudioRequest): Promise<ApiResult<GenerateAudioSuccessResponse>> {
    const generationStartedAt = Date.now();
    const requestId = request.requestId ?? null;
    const sanitizedInput = sanitizeRedditInputForLog(request.redditUrl);
    audioServiceLogger.info("generate.request.start", {
      requestId,
      voiceId: request.voiceId,
      hasInlineRedditPayload: Boolean(request.reddit),
      redditInputLength: sanitizedInput.inputLength,
      redditInputHost: sanitizedInput.host,
      redditInputPathPreview: sanitizedInput.pathPreview,
    });

    if (!runtimeConfig.supabaseUrl || !runtimeConfig.supabaseAnonKey) {
      audioServiceLogger.warn("generate.request.failed.missing-client-config", {
        requestId,
        hasSupabaseUrl: Boolean(runtimeConfig.supabaseUrl),
        hasSupabaseAnonKey: Boolean(runtimeConfig.supabaseAnonKey),
      });
      return {
        data: null,
        error: mapProblem(
          500,
          "Supabase client is not configured",
          "Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY.",
          "urn:parsecast:problems:client-config"
        ),
      };
    }

    let canonicalized: Awaited<ReturnType<typeof canonicalizeAndHashRedditUrl>>;
    try {
      canonicalized = await canonicalizeAndHashRedditUrl(request.redditUrl);
      audioServiceLogger.debug("generate.request.canonicalized", {
        requestId,
        canonicalUrl: canonicalized.normalized.canonicalUrl,
        redditUrlHashPrefix: canonicalized.hash.value.slice(0, 12),
      });
    } catch (error) {
      audioServiceLogger.warn("generate.request.failed.invalid-reddit-input", {
        requestId,
        errorMessage: error instanceof Error ? error.message : "Could not normalize Reddit input.",
      });
      return {
        data: null,
        error: mapProblem(
          400,
          "Invalid Reddit input",
          error instanceof Error ? error.message : "Could not normalize Reddit input.",
          "urn:parsecast:problems:invalid-request"
        ),
      };
    }

    let redditData: RedditPostForGeneration;
    if (request.reddit) {
      redditData = {
        title: request.reddit.title,
        body: request.reddit.body,
        author: request.reddit.author ?? "unknown",
        subreddit: request.reddit.subreddit ?? canonicalized.normalized.subreddit ?? UNKNOWN_SUBREDDIT_LABEL,
        ...(request.reddit.sourcePostId ? { sourcePostId: request.reddit.sourcePostId } : {}),
        mediaHints: {
          mediaType: request.reddit.mediaHints?.mediaType ?? "unknown",
          hasMedia: request.reddit.mediaHints?.hasMedia ?? false,
          hasImage: request.reddit.mediaHints?.hasImage ?? false,
          hasVideo: request.reddit.mediaHints?.hasVideo ?? false,
          isNsfw: request.reddit.mediaHints?.isNsfw ?? false,
          ...(request.reddit.mediaHints?.domain ? { domain: request.reddit.mediaHints.domain } : {}),
          ...(request.reddit.mediaHints?.outboundUrl ? { outboundUrl: request.reddit.mediaHints.outboundUrl } : {}),
        },
      };
    } else {
      try {
        redditData = await this.fetchRedditPostForGeneration(canonicalized.normalized);
        audioServiceLogger.debug("generate.request.reddit-fetch.success", {
          requestId,
          subreddit: redditData.subreddit,
          sourcePostId: redditData.sourcePostId ?? null,
          mediaType: redditData.mediaHints.mediaType,
          hasMedia: redditData.mediaHints.hasMedia,
        });
      } catch (error) {
        audioServiceLogger.warn("generate.request.failed.reddit-fetch", {
          requestId,
          errorMessage: error instanceof Error ? error.message : "Could not fetch Reddit post content.",
        });
        return {
          data: null,
          error: mapProblem(
            400,
            "Reddit fetch failed",
            error instanceof Error ? error.message : "Could not fetch Reddit post content.",
            "urn:parsecast:problems:upstream-reddit-unavailable"
          ),
        };
      }
    }

    const mediaHints: NonNullable<GenerateAudioInternalRequest["reddit"]["mediaHints"]> = {
      mediaType: redditData.mediaHints.mediaType,
      hasMedia: redditData.mediaHints.hasMedia,
      hasImage: redditData.mediaHints.hasImage,
      hasVideo: redditData.mediaHints.hasVideo,
      isNsfw: redditData.mediaHints.isNsfw,
      ...(redditData.mediaHints.domain ? { domain: redditData.mediaHints.domain } : {}),
      ...(redditData.mediaHints.outboundUrl ? { outboundUrl: redditData.mediaHints.outboundUrl } : {}),
    };

    const internalRequest: GenerateAudioInternalRequest = {
      reddit: {
        canonicalUrl: canonicalized.normalized.canonicalUrl,
        title: redditData.title,
        body: redditData.body,
        author: redditData.author,
        subreddit: redditData.subreddit,
        ...(redditData.sourcePostId ? { sourcePostId: redditData.sourcePostId } : {}),
        mediaHints,
      },
      voiceId: request.voiceId,
      mode: request.mode ?? "narration",
      ...(request.mode === "podcast"
        ? {
            podcastHostVoiceId: request.podcastHostVoiceId,
            podcastGuestVoiceId: request.podcastGuestVoiceId,
          }
        : {}),
      ...(request.requestId ? { requestId: request.requestId } : {}),
    };

    const { data: responseData, error } = await invokeEdgeFunction<GenerateAudioSuccessResponse>(
      "generate-audio",
      {
        body: internalRequest,
      }
    );

    if (error) {
      const mappedError = await mapFunctionError(error);
      audioServiceLogger.warn("generate.request.failed.edge-function", {
        requestId,
        elapsedMs: Date.now() - generationStartedAt,
        status: mappedError.status,
        problemType: mappedError.type,
        title: mappedError.title,
        detail: mappedError.detail ?? null,
      });
      return {
        data: null,
        error: mappedError,
      };
    }

    if (!responseData) {
      audioServiceLogger.error("generate.request.failed.empty-response", new Error("Empty generate-audio payload"), {
        requestId,
        elapsedMs: Date.now() - generationStartedAt,
      });
      return {
        data: null,
        error: mapProblem(
          500,
          "Generate request returned no data",
          "The edge function returned an empty payload.",
          "urn:parsecast:problems:empty-generate-response"
        ),
      };
    }

    const sanitizedAudioUrl = sanitizeAudioUrlForLog(responseData.episode.audioUrl);
    audioServiceLogger.info("generate.request.success", {
      requestId,
      elapsedMs: Date.now() - generationStartedAt,
      cache: responseData.cache,
      episodeId: responseData.episode.id,
      subreddit: responseData.episode.subreddit,
      voiceId: responseData.episode.voiceId,
      durationSeconds: responseData.episode.durationSeconds ?? null,
      audioMimeType: responseData.episode.audioMimeType,
      audioUrlHost: sanitizedAudioUrl.host,
      audioUrlPathPreview: sanitizedAudioUrl.pathPreview,
      resolvedCanonicalUrl: responseData.resolvedReddit?.canonicalUrl ?? null,
      hasResolvedHash: Boolean(responseData.resolvedReddit?.redditUrlHash),
      cacheVoiceOverride: responseData.cachePolicy?.voiceOverriddenByCache ?? false,
    });

    return {
      data: responseData,
      error: null,
    };
  }

  async submitGenerationJob(request: GenerationJobCreateRequest): Promise<ApiResult<GenerationJobCreateResponse>> {
    const requestId = request.requestId ?? null;
    const sanitizedInput = sanitizeRedditInputForLog(request.redditUrl);
    audioServiceLogger.info("generation-job.submit.start", {
      requestId,
      voiceId: request.voiceId,
      mode: request.mode ?? "narration",
      podcastHostVoiceId: request.podcastHostVoiceId ?? null,
      podcastGuestVoiceId: request.podcastGuestVoiceId ?? null,
      confirmVoiceVariant: request.confirmVoiceVariant ?? false,
      triggerSource: request.triggerSource ?? "home",
      hasInlineRedditPayload: Boolean(request.reddit),
      redditInputLength: sanitizedInput.inputLength,
      redditInputHost: sanitizedInput.host,
      redditInputPathPreview: sanitizedInput.pathPreview,
    });

    let canonicalized: Awaited<ReturnType<typeof canonicalizeAndHashRedditUrl>>;
    try {
      canonicalized = await canonicalizeAndHashRedditUrl(request.redditUrl);
      audioServiceLogger.debug("generation-job.submit.canonicalized", {
        requestId,
        canonicalUrl: canonicalized.normalized.canonicalUrl,
        redditUrlHashPrefix: canonicalized.hash.value.slice(0, 12),
      });
    } catch (error) {
      audioServiceLogger.warn("generation-job.submit.failed.invalid-reddit-input", {
        requestId,
        errorMessage: error instanceof Error ? error.message : "Could not normalize Reddit input.",
      });
      return {
        data: null,
        error: mapProblem(
          400,
          "Invalid Reddit input",
          error instanceof Error ? error.message : "Could not normalize Reddit input.",
          "urn:parsecast:problems:invalid-request"
        ),
      };
    }

    let redditPayload: GenerateAudioInternalRequest["reddit"] | undefined;
    if (request.reddit) {
      const redditData: RedditPostForGeneration = {
        title: request.reddit.title,
        body: request.reddit.body,
        author: request.reddit.author ?? "unknown",
        subreddit: request.reddit.subreddit ?? canonicalized.normalized.subreddit ?? UNKNOWN_SUBREDDIT_LABEL,
        ...(request.reddit.sourcePostId ? { sourcePostId: request.reddit.sourcePostId } : {}),
        mediaHints: {
          mediaType: request.reddit.mediaHints?.mediaType ?? "unknown",
          hasMedia: request.reddit.mediaHints?.hasMedia ?? false,
          hasImage: request.reddit.mediaHints?.hasImage ?? false,
          hasVideo: request.reddit.mediaHints?.hasVideo ?? false,
          isNsfw: request.reddit.mediaHints?.isNsfw ?? false,
          ...(request.reddit.mediaHints?.domain ? { domain: request.reddit.mediaHints.domain } : {}),
          ...(request.reddit.mediaHints?.outboundUrl ? { outboundUrl: request.reddit.mediaHints.outboundUrl } : {}),
        },
      };
      redditPayload = {
        canonicalUrl: canonicalized.normalized.canonicalUrl,
        title: redditData.title,
        body: redditData.body,
        author: redditData.author,
        subreddit: redditData.subreddit,
        ...(redditData.sourcePostId ? { sourcePostId: redditData.sourcePostId } : {}),
        mediaHints: {
          mediaType: redditData.mediaHints.mediaType,
          hasMedia: redditData.mediaHints.hasMedia,
          hasImage: redditData.mediaHints.hasImage,
          hasVideo: redditData.mediaHints.hasVideo,
          isNsfw: redditData.mediaHints.isNsfw,
          ...(redditData.mediaHints.domain ? { domain: redditData.mediaHints.domain } : {}),
          ...(redditData.mediaHints.outboundUrl ? { outboundUrl: redditData.mediaHints.outboundUrl } : {}),
        },
      };
    } else {
      try {
        const redditData = await this.fetchRedditPostForGeneration(canonicalized.normalized);
        audioServiceLogger.debug("generation-job.submit.reddit-fetch.success", {
          requestId,
          subreddit: redditData.subreddit,
          sourcePostId: redditData.sourcePostId ?? null,
          mediaType: redditData.mediaHints.mediaType,
          hasMedia: redditData.mediaHints.hasMedia,
        });
        redditPayload = {
          canonicalUrl: canonicalized.normalized.canonicalUrl,
          title: redditData.title,
          body: redditData.body,
          author: redditData.author,
          subreddit: redditData.subreddit,
          ...(redditData.sourcePostId ? { sourcePostId: redditData.sourcePostId } : {}),
          mediaHints: {
            mediaType: redditData.mediaHints.mediaType,
            hasMedia: redditData.mediaHints.hasMedia,
            hasImage: redditData.mediaHints.hasImage,
            hasVideo: redditData.mediaHints.hasVideo,
            isNsfw: redditData.mediaHints.isNsfw,
            ...(redditData.mediaHints.domain ? { domain: redditData.mediaHints.domain } : {}),
            ...(redditData.mediaHints.outboundUrl ? { outboundUrl: redditData.mediaHints.outboundUrl } : {}),
          },
        };
      } catch (error) {
        audioServiceLogger.warn("generation-job.submit.failed.reddit-fetch", {
          requestId,
          errorMessage: error instanceof Error ? error.message : "Could not fetch Reddit post content.",
        });
      }
    }

    const { data, error } = await invokeEdgeFunction<GenerationJobCreateResponse>("generation-jobs", {
      body: {
        mode: "submit",
        redditUrl: request.redditUrl,
        ...(redditPayload ? { reddit: redditPayload } : {}),
        voiceId: request.voiceId,
        generationMode: request.mode ?? "narration",
        podcastHostVoiceId: request.podcastHostVoiceId,
        podcastGuestVoiceId: request.podcastGuestVoiceId,
        confirmVoiceVariant: request.confirmVoiceVariant,
        triggerSource: request.triggerSource ?? "home",
        requestId: request.requestId,
      },
    });

    if (error) {
      const mappedError = await mapFunctionError(error);
      audioServiceLogger.warn("generation-job.submit.failed", {
        requestId,
        status: mappedError.status,
        title: mappedError.title,
        detail: mappedError.detail ?? null,
        problemType: mappedError.type,
      });
      return {
        data: null,
        error: mappedError,
      };
    }

    if (!data) {
      return {
        data: null,
        error: mapProblem(
          500,
          "Generation queue unavailable",
          "The generation job endpoint returned no data.",
          "urn:parsecast:problems:generation-job-empty-response"
        ),
      };
    }

    if (data.outcome === "queued") {
      audioServiceLogger.info("generation-job.submit.success", {
        requestId,
        outcome: data.outcome,
        jobId: data.job.id,
        status: data.job.status,
        mode: data.job.generationMode,
      });
    } else if (data.outcome === "cache_reused") {
      audioServiceLogger.info("generation-job.submit.reused", {
        requestId,
        outcome: data.outcome,
        canonicalUrl: data.resolvedReddit.canonicalUrl,
        redditUrlHashPrefix: data.resolvedReddit.redditUrlHash.slice(0, 12),
        episodeId: data.episode.id,
        episodeVoiceId: data.episode.voiceId,
        refundApplied: data.cacheHit.refund.refunded,
        refundReason: data.cacheHit.refund.reason,
        libraryAddReason: data.cacheHit.libraryAdd.reason,
      });
    } else if (data.outcome === "voice_variant_confirmation_required") {
      audioServiceLogger.info("generation-job.submit.confirmation-required", {
        requestId,
        outcome: data.outcome,
        canonicalUrl: data.resolvedReddit.canonicalUrl,
        redditUrlHashPrefix: data.resolvedReddit.redditUrlHash.slice(0, 12),
        requestedVoiceId: data.requestedVoiceId,
        existingVoices: data.existingVoices,
      });
    }

    return {
      data,
      error: null,
    };
  }

  async listGenerationJobs(request?: GenerationJobListRequest): Promise<ApiResult<GenerationJobListResponse>> {
    const statuses = request?.statuses ?? ["pending", "in_progress", "succeeded", "failed"];
    const limit = request?.limit ?? 20;
    const { data, error } = await invokeEdgeFunction<GenerationJobListResponse>("generation-jobs", {
      body: {
        mode: "list",
        statuses,
        limit,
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
          "Generation jobs unavailable",
          "The generation jobs endpoint returned no data.",
          "urn:parsecast:problems:generation-jobs-unavailable"
        ),
      };
    }

    return {
      data,
      error: null,
    };
  }

  async getUsageQuota(): Promise<ApiResult<UsageQuotaResponse>> {
    const { data, error } = await invokeEdgeFunction<UsageQuotaResponse>("usage-quota", {
      body: {},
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
          "Usage quota unavailable",
          "The usage quota endpoint returned no data.",
          "urn:parsecast:problems:usage-quota-unavailable"
        ),
      };
    }

    return { data, error: null };
  }

  async recordPlay(episodeId: string, requestId?: string): Promise<ApiResult<RecordPlayResponse>> {
    const { data, error } = await invokeEdgeFunction<RecordPlayResponse>("record-play", {
      body: {
        episodeId,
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
          "Play tracking unavailable",
          "The record-play endpoint returned no data.",
          "urn:parsecast:problems:record-play-unavailable"
        ),
      };
    }

    return { data, error: null };
  }

  async getClientConfig(): Promise<ApiResult<ClientConfigResponse>> {
    const { data, error } = await invokeEdgeFunction<ClientConfigResponse>("config-client");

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
          "Client config unavailable",
          "The config endpoint returned no data.",
          "urn:parsecast:problems:config-unavailable"
        ),
      };
    }

    return { data, error: null };
  }

  async getHotStories(request?: HotStoriesRequest): Promise<ApiResult<HotStoriesResponse>> {
    const startedAt = Date.now();
    const requestSummary = {
      sort: request?.sort ?? "popular",
      window: request?.window ?? "all",
      limit: request?.limit ?? null,
      requestId: request?.requestId ?? null,
    };
    audioServiceLogger.debug("hot-stories.fetch.start", requestSummary);

    const { data, error } = request
      ? await invokeEdgeFunction<HotStoriesResponse>("hot-stories-current", {
          body: request,
        })
      : await invokeEdgeFunction<HotStoriesResponse>("hot-stories-current");

    if (error) {
      const mappedError = await mapFunctionError(error);
      audioServiceLogger.warn("hot-stories.fetch.failed", {
        ...requestSummary,
        elapsedMs: Date.now() - startedAt,
        status: mappedError.status,
        title: mappedError.title,
      });
      return {
        data: null,
        error: mappedError,
      };
    }

    if (!data) {
      audioServiceLogger.error("hot-stories.fetch.failed.empty-response", new Error("Empty hot-stories payload"), {
        ...requestSummary,
        elapsedMs: Date.now() - startedAt,
      });
      return {
        data: null,
        error: mapProblem(
          500,
          "Hot stories unavailable",
          "The hot stories endpoint returned no data.",
          "urn:parsecast:problems:hot-stories-unavailable"
        ),
      };
    }

    audioServiceLogger.info("hot-stories.fetch.success", {
      ...requestSummary,
      elapsedMs: Date.now() - startedAt,
      totalStories: data.totalStories,
    });

    return { data, error: null };
  }

  async toggleEpisodeLike(request: ToggleEpisodeLikeRequest): Promise<ApiResult<ToggleEpisodeLikeResponse>> {
    const { data, error } = await invokeEdgeFunction<ToggleEpisodeLikeResponse>("toggle-episode-like", {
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
          "Like toggle unavailable",
          "The like toggle endpoint returned no data.",
          "urn:parsecast:problems:toggle-like-unavailable"
        ),
      };
    }

    const normalized = parseToggleEpisodeLikeResponse(data);
    if (!normalized) {
      return {
        data: null,
        error: mapProblem(
          500,
          "Like toggle invalid",
          "The like toggle endpoint returned an unexpected payload.",
          "urn:parsecast:problems:toggle-like-invalid-response"
        ),
      };
    }

    return { data: normalized, error: null };
  }

  async findCachedEpisode(redditUrl: string): Promise<Episode | null> {
    const canonicalized = await canonicalizeAndHashRedditUrl(redditUrl);

    const { data, error } = await supabase
      .from("episodes")
      .select("*")
      .eq("reddit_url_hash", canonicalized.hash.value)
      .limit(1)
      .maybeSingle<EpisodeRow>();

    if (error || !data) {
      return null;
    }

    return mapEpisodeRow(data);
  }
}

export const audioService = new AudioService();

export function getSupportedVoices(): VoiceId[] {
  return [...SUPPORTED_VOICE_IDS];
}

export function getPodcastVoices(): VoiceId[] {
  return [...PODCAST_VOICE_IDS];
}

export function getNarrationVoices(): VoiceId[] {
  return [...NARRATION_VOICE_IDS];
}

export function getVoicesForMode(mode: GenerationMode): VoiceId[] {
  return mode === "narration" ? getNarrationVoices() : getPodcastVoices();
}


