import type {
  AdminManualPickInput,
  AdminOperationResponse,
  ApiResult,
  ClientConfigResponse,
  Episode,
  EpisodeRow,
  PlaybackAdDecisionResponse,
  PlaybackAdEventRequest,
  PlaybackAdEventResponse,
  GenerateAudioRequest,
  GenerateAudioInternalRequest,
  GenerateAudioSuccessResponse,
  HotStoriesResponse,
  PrerollDecisionRequest,
  ProblemDetails,
  PublishCurationRequest,
  ProfileRow,
  SearchStoryRequest,
  SearchQuotaResponse,
  SearchStoryResponse,
  SubmitStoryRequest,
  SubmitStoryResponse,
  UsageQuotaResponse,
  UserProfile,
  VoiceId,
} from "@/src/types";
import type { FunctionInvokeOptions, User } from "@supabase/supabase-js";
import type { FeatureFlagKey } from "@/src/config";
import { runtimeConfig } from "@/src/config/runtime";
import { buildAnonymousDeviceHeader } from "@/src/services/anonymous-device.service";
import { supabase } from "@/src/services/supabase";
import { canonicalizeAndHashRedditUrl } from "@/src/utils";
import { createClientLogger } from "@/src/utils/client-logger";
import { normalizeRedditUrl } from "@/src/utils/reddit-url";

const audioServiceLogger = createClientLogger("audio-service");

function isProblemDetails(value: unknown): value is ProblemDetails {
  if (!value || typeof value !== "object") {
    return false;
  }

  const candidate = value as Partial<ProblemDetails>;
  return (
    typeof candidate.type === "string" &&
    typeof candidate.title === "string" &&
    typeof candidate.status === "number"
  );
}

function mapProblem(status: number, title: string, detail: string, type: string): ProblemDetails {
  return {
    status,
    title,
    detail,
    type,
  };
}

function extractProblemDetail(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") {
    return null;
  }

  const candidate = payload as Record<string, unknown>;
  const directKeys = ["detail", "message", "error", "msg"];

  for (const key of directKeys) {
    const value = candidate[key];
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  }

  const errors = candidate.errors;
  if (Array.isArray(errors)) {
    for (const item of errors) {
      if (typeof item === "string" && item.trim().length > 0) {
        return item.trim();
      }

      if (item && typeof item === "object") {
        const nested = item as Record<string, unknown>;
        const nestedMessage = nested.message;
        if (typeof nestedMessage === "string" && nestedMessage.trim().length > 0) {
          return nestedMessage.trim();
        }
      }
    }
  }

  return null;
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error) {
    const message = error.message.trim();
    if (message.length > 0) {
      return message;
    }
  }

  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string") {
      const trimmed = message.trim();
      if (trimmed.length > 0) {
        return trimmed;
      }
    }
  }

  return fallback;
}

async function mapFunctionError(error: unknown): Promise<ProblemDetails> {
  if (error && typeof error === "object" && "context" in error) {
    const context = (error as { context?: unknown }).context;
    if (context instanceof Response) {
      const responseStatus = context.status || 500;
      const responseTitle = context.statusText && context.statusText.trim().length > 0 ? context.statusText : "Request failed";

      try {
        const parsed = (await context.clone().json()) as unknown;
        if (isProblemDetails(parsed)) {
          return parsed;
        }

        const extractedDetail = extractProblemDetail(parsed);
        if (extractedDetail) {
          return mapProblem(
            responseStatus,
            responseTitle,
            extractedDetail,
            "urn:parsecast:problems:function-request-failed"
          );
        }
      } catch (parseError) {
        let textBody = "";
        try {
          textBody = (await context.clone().text()).trim();
        } catch {
          textBody = "";
        }

        const detail =
          parseError instanceof Error
            ? parseError.message
            : "The response body could not be parsed as JSON.";

        if (textBody.length > 0) {
          return mapProblem(
            responseStatus,
            responseTitle,
            textBody.slice(0, 300),
            "urn:parsecast:problems:function-request-failed"
          );
        }

        return mapProblem(
          responseStatus,
          responseTitle,
          `The edge function returned a non-JSON error response. ${detail}`,
          "urn:parsecast:problems:function-request-failed"
        );
      }

      return mapProblem(
        responseStatus,
        responseTitle,
        "The edge function returned an unexpected error payload.",
        "urn:parsecast:problems:function-request-failed"
      );
    }
  }

  const message = getErrorMessage(error, "The edge function invocation failed.");

  return mapProblem(500, "Function request failed", message, "urn:parsecast:problems:function-request-failed");
}

async function invokeEdgeFunction<TResponse>(
  functionName: string,
  options?: FunctionInvokeOptions
): Promise<{ data: TResponse | null; error: unknown }> {
  try {
    const headers = await buildAnonymousDeviceHeader();
    return await supabase.functions.invoke<TResponse>(functionName, {
      ...options,
      headers: {
        ...(options?.headers ?? {}),
        ...headers,
      },
    });
  } catch (error) {
    return {
      data: null,
      error,
    };
  }
}

export function mapEpisodeRow(row: EpisodeRow): Episode {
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
    voiceId: row.voice_id,
    generationModel: row.generation_model,
    generationPromptVersion: row.generation_prompt_version,
    createdAt: row.created_at,
  };
}

export function mapProfileRow(row: ProfileRow): UserProfile {
  const charsUsedToday = row.daily_chars_used ?? row.daily_count;
  const baseCharLimit = row.daily_char_limit ?? row.daily_limit;
  const adRewardChars = row.ad_reward_chars ?? 0;
  const totalBudgetChars = Math.max(baseCharLimit + adRewardChars, 0);
  const remainingChars = Math.max(totalBudgetChars - charsUsedToday, 0);

  return {
    id: row.id,
    role: row.role === "owner" || row.role === "admin" ? row.role : "user",
    planTier: row.plan_tier,
    dailyCount: row.daily_count,
    dailyLimit: row.daily_limit,
    dailyCharsUsed: charsUsedToday,
    dailyCharLimit: baseCharLimit,
    adRewardChars,
    adRewardCounter: row.ad_reward_counter ?? 0,
    lastResetAt: row.last_reset_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    quota: {
      charsUsedToday,
      baseCharLimit,
      adRewardChars,
      totalBudgetChars,
      remainingChars,
      resetAt: row.last_reset_at,
    },
    libraryItemCount: row.library_item_count,
    totalDownloadsBytes: row.total_downloads_bytes,
    preferredVoice: row.preferred_voice,
    preferredPlaybackSpeed: row.preferred_playback_speed ?? 1,
    preferredAudioQuality: row.preferred_audio_quality ?? "standard",
    downloadQuotaBytes: row.download_quota_bytes,
  };
}

export interface IAudioService {
  generateAudio(request: GenerateAudioRequest): Promise<ApiResult<GenerateAudioSuccessResponse>>;
  getUsageQuota(): Promise<ApiResult<UsageQuotaResponse>>;
  getClientConfig(): Promise<ApiResult<ClientConfigResponse>>;
  getHotStories(): Promise<ApiResult<HotStoriesResponse>>;
  getSearchQuota(): Promise<ApiResult<SearchQuotaResponse>>;
  searchStory(request: SearchStoryRequest): Promise<ApiResult<SearchStoryResponse>>;
  submitStory(request: SubmitStoryRequest): Promise<ApiResult<SubmitStoryResponse>>;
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

function normalizeSubredditLabel(raw: string | null): string | null {
  if (!raw) {
    return null;
  }

  const cleaned = raw.trim().replace(/^r\//i, "");
  if (!/^[a-z0-9_]{2,32}$/i.test(cleaned)) {
    return null;
  }

  return `r/${cleaned.toLowerCase()}`;
}

function normalizeSourcePostId(raw: string | null): string | null {
  if (!raw) {
    return null;
  }

  const cleaned = raw.trim().replace(/^t3_/i, "");
  if (!/^[a-z0-9]{3,32}$/i.test(cleaned)) {
    return null;
  }

  return cleaned;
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

const REDDIT_COMMENTS_URL_PATTERN = /https:\/\/www\.reddit\.com\/(?:r\/[a-z0-9_]+\/)?comments\/[a-z0-9]+\/?/i;
const ESCAPED_REDDIT_COMMENTS_URL_PATTERN =
  /https:\\\/\\\/www\.reddit\.com\\\/(?:r\\\/[a-z0-9_]+\\\/)?comments\\\/[a-z0-9]+\\\/?/i;

function normalizeCanonicalPostUrlCandidate(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (trimmed.length === 0) {
    return null;
  }

  const decoded = trimmed.replace(/\\\//g, "/");
  try {
    const normalized = normalizeRedditUrl(decoded);
    if (!normalized.postId || normalized.isShareLink) {
      return null;
    }
    return normalized.canonicalUrl;
  } catch {
    return null;
  }
}

function extractCanonicalPostUrlFromShareHtml(html: string): string | null {
  const canonicalMatch = html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)/i);
  if (canonicalMatch?.[1]) {
    const canonicalUrl = normalizeCanonicalPostUrlCandidate(canonicalMatch[1]);
    if (canonicalUrl) {
      return canonicalUrl;
    }
  }

  const commentsMatch = html.match(REDDIT_COMMENTS_URL_PATTERN);
  if (commentsMatch?.[0]) {
    const commentsUrl = normalizeCanonicalPostUrlCandidate(commentsMatch[0]);
    if (commentsUrl) {
      return commentsUrl;
    }
  }

  const escapedCommentsMatch = html.match(ESCAPED_REDDIT_COMMENTS_URL_PATTERN);
  if (escapedCommentsMatch?.[0]) {
    const escapedCommentsUrl = normalizeCanonicalPostUrlCandidate(escapedCommentsMatch[0]);
    if (escapedCommentsUrl) {
      return escapedCommentsUrl;
    }
  }

  return null;
}

function looksLikeRedditShareToken(postId: string): boolean {
  return /[A-Z]/.test(postId) || postId.length > 8;
}

export class AudioService implements IAudioService {
  private async resolveShareUrlToCanonicalPostUrl(params: {
    postId: string;
    subreddit: string | null;
  }): Promise<string | null> {
    const shareCandidateUrls = new Set<string>([`https://www.reddit.com/s/${params.postId}/`]);
    if (params.subreddit) {
      shareCandidateUrls.add(`https://www.reddit.com/${params.subreddit}/s/${params.postId}/`);
    }

    let lastShareError: Error | null = null;
    for (const shareCandidateUrl of shareCandidateUrls) {
      try {
        const response = await fetch(shareCandidateUrl, {
          headers: {
            Accept: "text/html",
            "User-Agent": "ParseCast/1.0",
          },
        });
        if (!response.ok) {
          continue;
        }

        const redirectedCanonicalUrl = normalizeCanonicalPostUrlCandidate(response.url);
        if (redirectedCanonicalUrl) {
          return redirectedCanonicalUrl;
        }

        const html = await response.text();
        const canonicalFromHtml = extractCanonicalPostUrlFromShareHtml(html);
        if (canonicalFromHtml) {
          return canonicalFromHtml;
        }
      } catch (error) {
        lastShareError = error instanceof Error ? error : new Error("Unknown Reddit share link resolution error.");
      }
    }

    if (lastShareError) {
      throw lastShareError;
    }

    return null;
  }

  private async fetchRedditJson(url: string): Promise<RedditPostForGeneration> {
    const jsonUrl = url.endsWith(".json") ? url : `${url.replace(/\/$/, "")}.json`;
    const response = await fetch(jsonUrl, {
      headers: {
        Accept: "application/json",
        "User-Agent": "ParseCast/1.0",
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
    const sourcePostId = normalizeSourcePostId(readStringField(post, "id"));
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
      subreddit: subredditFromPost || "r/unknown",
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
      shareResolvedCanonicalUrl = await this.resolveShareUrlToCanonicalPostUrl({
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
          subreddit: redditPost.subreddit || params.subreddit || "r/unknown",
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
        subreddit: request.reddit.subreddit ?? canonicalized.normalized.subreddit ?? "r/unknown",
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

  async getHotStories(): Promise<ApiResult<HotStoriesResponse>> {
    const { data, error } = await invokeEdgeFunction<HotStoriesResponse>("hot-stories-current");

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
          "Hot stories unavailable",
          "The hot stories endpoint returned no data.",
          "urn:parsecast:problems:hot-stories-unavailable"
        ),
      };
    }

    return { data, error: null };
  }

  async searchStory(request: SearchStoryRequest): Promise<ApiResult<SearchStoryResponse>> {
    const { data, error } = await invokeEdgeFunction<SearchStoryResponse>("search-story", {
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
          "Story search unavailable",
          "The search endpoint returned no data.",
          "urn:parsecast:problems:story-search-unavailable"
        ),
      };
    }

    return { data, error: null };
  }

  async getSearchQuota(): Promise<ApiResult<SearchQuotaResponse>> {
    const { data, error } = await invokeEdgeFunction<SearchQuotaResponse>("search-story", {
      body: {
        mode: "quota",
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
          "Search quota unavailable",
          "The search quota endpoint returned no data.",
          "urn:parsecast:problems:search-quota-unavailable"
        ),
      };
    }

    return { data, error: null };
  }

  async submitStory(request: SubmitStoryRequest): Promise<ApiResult<SubmitStoryResponse>> {
    const { data, error } = await invokeEdgeFunction<SubmitStoryResponse>("submit-story", {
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
          "Story submit unavailable",
          "The submit endpoint returned no data.",
          "urn:parsecast:problems:story-submit-unavailable"
        ),
      };
    }

    return { data, error: null };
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

export interface IProfileService {
  bootstrapAnonymousProfile(captchaToken?: string): Promise<UserProfile>;
  bootstrapSession(captchaToken?: string): Promise<BootstrapSessionResult>;
  repairSession(maxAttempts?: number): Promise<SessionRepairResult>;
  refreshProfile(userId: string): Promise<UserProfile>;
  signInWithEmail(email: string, password: string, captchaToken?: string): Promise<UserProfile>;
  signUpWithEmail(email: string, password: string, captchaToken?: string): Promise<UserProfile>;
  signOut(): Promise<void>;
}

export interface SessionRepairResult {
  attempts: number;
  success: boolean;
  forcedReauthRequired: boolean;
  guidanceMessage: string | null;
  failureReason: string | null;
  recoveredUser: User | null;
}

export interface BootstrapSessionResult {
  profile: UserProfile;
  isAnonymous: boolean;
  sessionRepair: Omit<SessionRepairResult, "recoveredUser">;
}

const DEFAULT_SESSION_REPAIR_ATTEMPTS = 3;
const SESSION_REPAIR_RETRY_DELAY_MS = 250;
const FORCED_REAUTH_GUIDANCE_MESSAGE =
  "We couldn't safely restore your previous account session. Please sign in again to continue syncing your library.";
const PROFILE_SERVICE_LOG_PREFIX = "[ProfileService]";

const BOOTSTRAP_USER_SAFE_MESSAGES = {
  missingConfig: "ParseCast is still getting things ready. Please try again in a moment.",
  networkFailure: "We couldn't connect while starting ParseCast. Check your connection and try again.",
  sessionFailure: "We couldn't restore your session right now. Please try again.",
  anonymousSignInFailure: "We couldn't start anonymous mode right now. Please try again.",
  captchaFailure: "Captcha verification failed. Please complete the check and try again.",
  profileFailure: "We couldn't load your profile right now. Please try again.",
} as const;

type ProfileServiceLogLevel = "info" | "warn" | "error";
type ProfileServiceLogData = Record<string, boolean | number | string | null>;
type BootstrapUserSafeErrorKind =
  | "missing-config"
  | "network-failure"
  | "session-failure"
  | "anonymous-sign-in-failure"
  | "captcha-failure"
  | "profile-failure";

function logProfileService(level: ProfileServiceLogLevel, event: string, data: ProfileServiceLogData = {}): void {
  const label = `${PROFILE_SERVICE_LOG_PREFIX} ${event}`;
  switch (level) {
    case "info":
      console.info(label, data);
      return;
    case "warn":
      console.warn(label, data);
      return;
    case "error":
      console.error(label, data);
      return;
    default:
      return;
  }
}

function hasCaptchaToken(captchaToken?: string): boolean {
  return typeof captchaToken === "string" && captchaToken.trim().length > 0;
}

function isCaptchaRelatedError(message: string): boolean {
  const normalized = message.trim().toLowerCase();
  return (
    normalized.includes("captcha") ||
    normalized.includes("hcaptcha") ||
    normalized.includes("challenge expired") ||
    normalized.includes("challenge required") ||
    normalized.includes("challenge has expired")
  );
}

function getBootstrapUserSafeMessage(kind: BootstrapUserSafeErrorKind): string {
  switch (kind) {
    case "missing-config":
      return BOOTSTRAP_USER_SAFE_MESSAGES.missingConfig;
    case "network-failure":
      return BOOTSTRAP_USER_SAFE_MESSAGES.networkFailure;
    case "session-failure":
      return BOOTSTRAP_USER_SAFE_MESSAGES.sessionFailure;
    case "anonymous-sign-in-failure":
      return BOOTSTRAP_USER_SAFE_MESSAGES.anonymousSignInFailure;
    case "captcha-failure":
      return BOOTSTRAP_USER_SAFE_MESSAGES.captchaFailure;
    case "profile-failure":
      return BOOTSTRAP_USER_SAFE_MESSAGES.profileFailure;
    default:
      return BOOTSTRAP_USER_SAFE_MESSAGES.sessionFailure;
  }
}

function mapSessionFailureToUserSafeKind(message: string): BootstrapUserSafeErrorKind {
  return isTransientSessionError(message) ? "network-failure" : "session-failure";
}

class BootstrapUserSafeError extends Error {
  readonly kind: BootstrapUserSafeErrorKind;

  constructor(kind: BootstrapUserSafeErrorKind) {
    super(getBootstrapUserSafeMessage(kind));
    this.name = "BootstrapUserSafeError";
    this.kind = kind;
  }
}

function isAnonymousProviderDisabled(message: string): boolean {
  const normalizedMessage = message.toLowerCase();
  return (
    normalizedMessage.includes("anonymous sign-ins are disabled") ||
    normalizedMessage.includes("anonymous provider is disabled")
  );
}

function isAnonymousSupabaseUser(user: User | null | undefined): boolean {
  if (!user) {
    return false;
  }

  if (typeof user.is_anonymous === "boolean") {
    return user.is_anonymous;
  }

  const provider = user.app_metadata?.provider;
  if (typeof provider === "string") {
    return provider.toLowerCase() === "anonymous";
  }

  const providers = user.app_metadata?.providers;
  if (Array.isArray(providers)) {
    return providers.some((candidate) => typeof candidate === "string" && candidate.toLowerCase() === "anonymous");
  }

  return Array.isArray(user.identities)
    ? user.identities.some(
        (identity) => typeof identity?.provider === "string" && identity.provider.toLowerCase() === "anonymous"
      )
    : false;
}

function isLikelyInvalidTokenError(message: string): boolean {
  const normalized = message.trim().toLowerCase();
  return (
    normalized.includes("invalid refresh token") ||
    normalized.includes("refresh token not found") ||
    normalized.includes("refresh token has been revoked") ||
    normalized.includes("jwt expired") ||
    normalized.includes("token has expired") ||
    normalized.includes("invalid jwt") ||
    normalized.includes("invalid token")
  );
}

function isTransientSessionError(message: string): boolean {
  const normalized = message.trim().toLowerCase();
  return (
    normalized.includes("network") ||
    normalized.includes("timed out") ||
    normalized.includes("timeout") ||
    normalized.includes("connection") ||
    normalized.includes("fetch")
  );
}

function isMissingSessionError(message: string): boolean {
  const normalized = message.trim().toLowerCase();
  return (
    normalized.includes("auth session missing") ||
    normalized.includes("session missing") ||
    normalized.includes("no user session")
  );
}

function isSessionRepairableError(message: string): boolean {
  return isLikelyInvalidTokenError(message) || isTransientSessionError(message);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class ProfileService implements IProfileService {
  async bootstrapAnonymousProfile(captchaToken?: string): Promise<UserProfile> {
    const bootstrap = await this.bootstrapSession(captchaToken);
    return bootstrap.profile;
  }

  async bootstrapSession(captchaToken?: string): Promise<BootstrapSessionResult> {
    logProfileService("info", "bootstrapSession.start", {
      hasCaptchaToken: hasCaptchaToken(captchaToken),
      hasSupabaseUrl: runtimeConfig.supabaseUrl.length > 0,
      hasSupabaseAnonKey: runtimeConfig.supabaseAnonKey.length > 0,
    });

    if (!runtimeConfig.supabaseUrl || !runtimeConfig.supabaseAnonKey) {
      logProfileService("error", "bootstrapSession.missingConfig", {
        hasSupabaseUrl: runtimeConfig.supabaseUrl.length > 0,
        hasSupabaseAnonKey: runtimeConfig.supabaseAnonKey.length > 0,
      });
      throw new BootstrapUserSafeError("missing-config");
    }

    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();

    const sessionUser = sessionData.session?.user;
    logProfileService("info", "bootstrapSession.getSession.result", {
      hasSessionUser: Boolean(sessionUser),
      hasSessionError: Boolean(sessionError),
      sessionErrorMessage: sessionError?.message ?? null,
    });
    if (sessionUser) {
      const userIsAnonymous = isAnonymousSupabaseUser(sessionUser);
      let profile: UserProfile;
      try {
        profile = await this.ensureProfile(sessionUser.id, userIsAnonymous);
      } catch (error) {
        const profileMessage = getErrorMessage(error, "Could not load profile.");
        logProfileService("error", "bootstrapSession.ensureProfile.failed", {
          userId: sessionUser.id,
          isAnonymous: userIsAnonymous,
          errorMessage: profileMessage,
        });
        throw new BootstrapUserSafeError("profile-failure");
      }

      logProfileService("info", "bootstrapSession.completed.existingSession", {
        userId: sessionUser.id,
        isAnonymous: userIsAnonymous,
      });
      return {
        profile,
        isAnonymous: userIsAnonymous,
        sessionRepair: {
          attempts: 0,
          success: true,
          forcedReauthRequired: false,
          guidanceMessage: null,
          failureReason: null,
        },
      };
    }

    const repairResult = await this.repairSession();
    logProfileService("info", "bootstrapSession.repairSession.result", {
      attempts: repairResult.attempts,
      success: repairResult.success,
      forcedReauthRequired: repairResult.forcedReauthRequired,
      hasRecoveredUser: Boolean(repairResult.recoveredUser),
      failureReason: repairResult.failureReason,
      guidanceMessage: repairResult.guidanceMessage,
    });

    if (repairResult.success && repairResult.recoveredUser) {
      const userIsAnonymous = isAnonymousSupabaseUser(repairResult.recoveredUser);
      let profile: UserProfile;
      try {
        profile = await this.ensureProfile(repairResult.recoveredUser.id, userIsAnonymous);
      } catch (error) {
        const profileMessage = getErrorMessage(error, "Could not load profile.");
        logProfileService("error", "bootstrapSession.ensureProfile.failedAfterRepair", {
          userId: repairResult.recoveredUser.id,
          isAnonymous: userIsAnonymous,
          errorMessage: profileMessage,
        });
        throw new BootstrapUserSafeError("profile-failure");
      }

      logProfileService("info", "bootstrapSession.completed.repairedSession", {
        userId: repairResult.recoveredUser.id,
        isAnonymous: userIsAnonymous,
        attempts: repairResult.attempts,
      });
      return {
        profile,
        isAnonymous: userIsAnonymous,
        sessionRepair: {
          attempts: repairResult.attempts,
          success: true,
          forcedReauthRequired: false,
          guidanceMessage: null,
          failureReason: null,
        },
      };
    }

    const sessionErrorMessage = sessionError?.message ?? null;
    if (
      sessionErrorMessage &&
      !repairResult.forcedReauthRequired &&
      !isMissingSessionError(sessionErrorMessage) &&
      !isSessionRepairableError(sessionErrorMessage)
    ) {
      const effectiveFailureReason =
        repairResult.failureReason && repairResult.failureReason.length > 0
          ? repairResult.failureReason
          : sessionErrorMessage;

      logProfileService("error", "bootstrapSession.unrecoverableSessionError", {
        sessionErrorMessage,
        effectiveFailureReason,
      });
      throw new BootstrapUserSafeError(mapSessionFailureToUserSafeKind(effectiveFailureReason));
    }

    if (repairResult.failureReason && !isMissingSessionError(repairResult.failureReason) && !repairResult.forcedReauthRequired) {
      logProfileService("error", "bootstrapSession.repairFailure", {
        failureReason: repairResult.failureReason,
        attempts: repairResult.attempts,
      });
      throw new BootstrapUserSafeError(mapSessionFailureToUserSafeKind(repairResult.failureReason));
    }

    let anonymousSession: { profile: UserProfile };
    try {
      anonymousSession = await this.bootstrapAnonymousSession(captchaToken);
    } catch (error) {
      const signInFailureMessage = getErrorMessage(error, "Unable to initialize anonymous session.");
      logProfileService("error", "bootstrapSession.anonymousSignIn.failed", {
        hasCaptchaToken: hasCaptchaToken(captchaToken),
        errorMessage: signInFailureMessage,
      });

      if (error instanceof BootstrapUserSafeError) {
        throw error;
      }

      throw new BootstrapUserSafeError("anonymous-sign-in-failure");
    }

    logProfileService("info", "bootstrapSession.completed.anonymousSession", {
      attempts: repairResult.attempts,
      forcedReauthRequired: repairResult.forcedReauthRequired,
    });

    return {
      profile: anonymousSession.profile,
      isAnonymous: true,
      sessionRepair: {
        attempts: repairResult.attempts,
        success: repairResult.success,
        forcedReauthRequired: repairResult.forcedReauthRequired,
        guidanceMessage: repairResult.guidanceMessage,
        failureReason: repairResult.failureReason,
      },
    };
  }

  async repairSession(maxAttempts = DEFAULT_SESSION_REPAIR_ATTEMPTS): Promise<SessionRepairResult> {
    let attempts = 0;
    let failureReason: string | null = null;
    const boundedAttempts = Math.max(1, Math.min(maxAttempts, 5));

    logProfileService("info", "repairSession.start", {
      maxAttempts,
      boundedAttempts,
    });

    for (let index = 0; index < boundedAttempts; index += 1) {
      attempts += 1;
      const { data, error } = await supabase.auth.refreshSession();
      const refreshedUser = data.session?.user ?? data.user ?? null;

      if (refreshedUser) {
        logProfileService("info", "repairSession.attempt.success", {
          attempt: attempts,
          userId: refreshedUser.id,
        });
        return {
          attempts,
          success: true,
          forcedReauthRequired: false,
          guidanceMessage: null,
          failureReason: null,
          recoveredUser: refreshedUser,
        };
      }

      if (!error) {
        failureReason = "Auth session missing.";
        logProfileService("warn", "repairSession.attempt.missingSession", {
          attempt: attempts,
        });
      } else {
        failureReason = error.message;
        logProfileService("warn", "repairSession.attempt.failed", {
          attempt: attempts,
          errorMessage: error.message,
          isMissingSessionError: isMissingSessionError(error.message),
          isSessionRepairableError: isSessionRepairableError(error.message),
        });
        if (isMissingSessionError(error.message)) {
          logProfileService("warn", "repairSession.completed.missingSession", {
            attempts,
            failureReason,
          });
          return {
            attempts,
            success: false,
            forcedReauthRequired: false,
            guidanceMessage: null,
            failureReason,
            recoveredUser: null,
          };
        }

        if (!isSessionRepairableError(error.message)) {
          logProfileService("error", "repairSession.completed.unrepairableError", {
            attempts,
            failureReason,
          });
          return {
            attempts,
            success: false,
            forcedReauthRequired: false,
            guidanceMessage: null,
            failureReason,
            recoveredUser: null,
          };
        }
      }

      if (index < boundedAttempts - 1) {
        logProfileService("info", "repairSession.retrying", {
          attempt: attempts,
          nextDelayMs: SESSION_REPAIR_RETRY_DELAY_MS * (index + 1),
        });
        await delay(SESSION_REPAIR_RETRY_DELAY_MS * (index + 1));
      }
    }

    const { data: fallbackSession } = await supabase.auth.getSession();
    const fallbackUser = fallbackSession.session?.user ?? null;
    if (fallbackUser) {
      logProfileService("info", "repairSession.fallbackSession.success", {
        attempts,
        userId: fallbackUser.id,
      });
      return {
        attempts,
        success: true,
        forcedReauthRequired: false,
        guidanceMessage: null,
        failureReason: null,
        recoveredUser: fallbackUser,
      };
    }

    const forcedReauthRequired = failureReason ? isLikelyInvalidTokenError(failureReason) : false;
    logProfileService("warn", "repairSession.completed.unresolved", {
      attempts,
      forcedReauthRequired,
      failureReason,
      guidanceMessage: forcedReauthRequired ? FORCED_REAUTH_GUIDANCE_MESSAGE : null,
    });
    return {
      attempts,
      success: false,
      forcedReauthRequired,
      guidanceMessage: forcedReauthRequired ? FORCED_REAUTH_GUIDANCE_MESSAGE : null,
      failureReason,
      recoveredUser: null,
    };
  }

  async refreshProfile(userId: string): Promise<UserProfile> {
    const { data: sessionData } = await supabase.auth.getSession();
    const userIsAnonymous = isAnonymousSupabaseUser(sessionData.session?.user);
    return this.ensureProfile(userId, userIsAnonymous);
  }

  async signInWithEmail(email: string, password: string, captchaToken?: string): Promise<UserProfile> {
    const trimmedEmail = email.trim().toLowerCase();
    const signInCredentials = captchaToken
      ? {
          email: trimmedEmail,
          password,
          options: { captchaToken },
        }
      : {
          email: trimmedEmail,
          password,
        };
    const { data, error } = await supabase.auth.signInWithPassword(signInCredentials);

    if (error || !data.user) {
      throw new Error(error?.message ?? "Unable to sign in.");
    }

    return this.ensureProfile(data.user.id, false);
  }

  async signUpWithEmail(email: string, password: string, captchaToken?: string): Promise<UserProfile> {
    const trimmedEmail = email.trim().toLowerCase();
    const signUpCredentials = captchaToken
      ? {
          email: trimmedEmail,
          password,
          options: { captchaToken },
        }
      : {
          email: trimmedEmail,
          password,
        };
    const { data, error } = await supabase.auth.signUp(signUpCredentials);

    if (error || !data.user) {
      throw new Error(error?.message ?? "Unable to create account.");
    }

    if (!data.session) {
      throw new Error("Account created. Check your email to confirm, then sign in.");
    }

    return this.ensureProfile(data.user.id, false);
  }

  async signOut(): Promise<void> {
    const { error } = await supabase.auth.signOut();
    if (error) {
      throw new Error(error.message);
    }
  }

  private async bootstrapAnonymousSession(captchaToken?: string): Promise<{ profile: UserProfile }> {
    const anonymousCredentials = captchaToken
      ? {
          options: { captchaToken },
        }
      : undefined;
    logProfileService("info", "bootstrapAnonymousSession.signIn.start", {
      hasCaptchaToken: hasCaptchaToken(captchaToken),
    });

    const { data: signInData, error: signInError } = await supabase.auth.signInAnonymously(anonymousCredentials);
    if (signInError || !signInData.user) {
      const signInErrorMessage = signInError?.message ?? "Unable to initialize anonymous session.";
      logProfileService("error", "bootstrapAnonymousSession.signIn.failed", {
        hasCaptchaToken: hasCaptchaToken(captchaToken),
        errorMessage: signInErrorMessage,
      });

      if (isAnonymousProviderDisabled(signInErrorMessage)) {
        throw new BootstrapUserSafeError("anonymous-sign-in-failure");
      }

      if (isCaptchaRelatedError(signInErrorMessage)) {
        throw new BootstrapUserSafeError("captcha-failure");
      }

      throw new BootstrapUserSafeError("anonymous-sign-in-failure");
    }

    logProfileService("info", "bootstrapAnonymousSession.signIn.success", {
      userId: signInData.user.id,
      hasCaptchaToken: hasCaptchaToken(captchaToken),
    });

    let profile: UserProfile;
    try {
      profile = await this.ensureProfile(signInData.user.id, true);
    } catch (error) {
      const profileErrorMessage = getErrorMessage(error, "Could not hydrate anonymous profile.");
      logProfileService("error", "bootstrapAnonymousSession.ensureProfile.failed", {
        userId: signInData.user.id,
        errorMessage: profileErrorMessage,
      });
      throw new BootstrapUserSafeError("profile-failure");
    }

    return { profile };
  }

  private async ensureProfile(userId: string, isAnonymousSession: boolean): Promise<UserProfile> {
    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", userId)
      .limit(1)
      .maybeSingle<ProfileRow>();

    if (error) {
      logProfileService("warn", "ensureProfile.query.failed", {
        userId,
        isAnonymousSession,
        errorCode: error.code ?? null,
        errorMessage: error.message,
      });
      if (isAnonymousSession && this.isAnonymousProfilePolicyError(error)) {
        logProfileService("info", "ensureProfile.fallback.usageQuota", {
          userId,
          reason: "anonymous-profile-policy-error",
        });
        return this.loadAnonymousProfileViaQuota(userId);
      }
      throw new Error(error.message);
    }

    if (data) {
      logProfileService("info", "ensureProfile.query.hit", {
        userId,
        isAnonymousSession,
      });
      return mapProfileRow(data);
    }

    if (isAnonymousSession) {
      logProfileService("info", "ensureProfile.fallback.usageQuota", {
        userId,
        reason: "anonymous-profile-row-missing",
      });
      return this.loadAnonymousProfileViaQuota(userId);
    }

    const { data: inserted, error: insertError } = await supabase
      .from("profiles")
      .insert({
        id: userId,
      })
      .select("*")
      .single<ProfileRow>();

    if (insertError || !inserted) {
      logProfileService("error", "ensureProfile.insert.failed", {
        userId,
        errorMessage: insertError?.message ?? "Could not create profile row.",
      });
      throw new Error(insertError?.message ?? "Could not create profile row.");
    }

    logProfileService("info", "ensureProfile.insert.success", {
      userId,
    });
    return mapProfileRow(inserted);
  }

  private isAnonymousProfilePolicyError(error: { code?: string; message: string }): boolean {
    const normalizedMessage = error.message.toLowerCase();
    return (
      error.code === "42501" ||
      normalizedMessage.includes("row-level security") ||
      normalizedMessage.includes("permission denied for table profiles")
    );
  }

  private async loadAnonymousProfileViaQuota(userId: string): Promise<UserProfile> {
    const { data, error } = await invokeEdgeFunction<UsageQuotaResponse>("usage-quota", {
      body: {},
    });

    if (error || !data) {
      logProfileService("error", "ensureProfile.usageQuota.failed", {
        userId,
        errorMessage: getErrorMessage(error, "Could not hydrate anonymous profile from usage quota."),
      });
      throw new Error(getErrorMessage(error, "Could not hydrate anonymous profile from usage quota."));
    }

    logProfileService("info", "ensureProfile.usageQuota.success", {
      userId,
    });

    return {
      id: userId,
      role: "user",
      planTier: "free",
      dailyCount: 0,
      dailyLimit: 0,
      dailyCharsUsed: data.charsUsedToday,
      dailyCharLimit: data.baseCharLimit,
      adRewardChars: data.adRewardChars,
      adRewardCounter: 0,
      lastResetAt: null,
      createdAt: null,
      updatedAt: null,
      quota: {
        charsUsedToday: data.charsUsedToday,
        baseCharLimit: data.baseCharLimit,
        adRewardChars: data.adRewardChars,
        totalBudgetChars: data.totalBudgetChars,
        remainingChars: data.remainingChars,
        resetAt: data.resetAt,
      },
      libraryItemCount: 0,
      totalDownloadsBytes: 0,
      preferredVoice: null,
      preferredPlaybackSpeed: 1,
      preferredAudioQuality: "standard",
      downloadQuotaBytes: 0,
    };
  }
}

export interface ILibraryService {
  listSavedEpisodes(userId: string): Promise<Episode[]>;
  saveEpisode(userId: string, episodeId: string): Promise<void>;
  removeEpisode(userId: string, episodeId: string): Promise<void>;
}

export interface IAdminService {
  updateConfig(payload: { key: string; value: unknown }): Promise<ApiResult<AdminOperationResponse>>;
  updateFeatureFlag(payload: { key: FeatureFlagKey; enabled: boolean }): Promise<ApiResult<AdminOperationResponse>>;
  runCurationNow(payload?: { dryRun?: boolean }): Promise<ApiResult<AdminOperationResponse>>;
  publishCuration(payload: PublishCurationRequest): Promise<ApiResult<AdminOperationResponse>>;
  validateManualPicksPayload(payloadText: string): { picks: AdminManualPickInput[] };
  updateVoicePolicy(payload: { mode: string }): Promise<ApiResult<AdminOperationResponse>>;
  updateRatePolicy(payload: { hardDailyLimit: number }): Promise<ApiResult<AdminOperationResponse>>;
  updateSafetyRules(payload: { minimumTextLength?: number; nsfwAllowed?: boolean }): Promise<ApiResult<AdminOperationResponse>>;
  toggleKillSwitch(payload: { enabled: boolean; reason?: string }): Promise<ApiResult<AdminOperationResponse>>;
}

function toEpisodeRow(value: unknown): EpisodeRow | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const candidate = value as Partial<EpisodeRow>;
  if (
    typeof candidate.id !== "string" ||
    typeof candidate.reddit_url !== "string" ||
    typeof candidate.reddit_url_hash !== "string" ||
    typeof candidate.subreddit !== "string" ||
    typeof candidate.title !== "string" ||
    typeof candidate.audio_url !== "string" ||
    typeof candidate.audio_mime_type !== "string" ||
    typeof candidate.voice_id !== "string" ||
    typeof candidate.generation_model !== "string" ||
    typeof candidate.generation_prompt_version !== "string" ||
    typeof candidate.created_at !== "string"
  ) {
    return null;
  }

  return candidate as EpisodeRow;
}

export class LibraryService implements ILibraryService {
  async listSavedEpisodes(userId: string): Promise<Episode[]> {
    const { data, error } = await supabase
      .from("user_library")
      .select("saved_at, episodes(*)")
      .eq("user_id", userId)
      .order("saved_at", { ascending: false });

    if (error) {
      throw new Error(error.message);
    }

    if (!data) {
      return [];
    }

    const episodes: Episode[] = [];
    for (const row of data) {
      const nestedEpisode = Array.isArray(row.episodes) ? row.episodes[0] : row.episodes;
      const episode = toEpisodeRow(nestedEpisode);
      if (episode) {
        episodes.push(mapEpisodeRow(episode));
      }
    }

    return episodes;
  }

  async saveEpisode(userId: string, episodeId: string): Promise<void> {
    // Check if user can add to library (enforces free tier limit)
    const { data: canAdd, error: checkError } = await supabase.rpc("can_add_to_library", {
      p_user_id: userId,
    });

    if (checkError) {
      throw new Error("Failed to check library limits");
    }

    if (!canAdd) {
      throw new Error("Library limit reached. Upgrade to Pro for unlimited saves.");
    }

    const { error } = await supabase.from("user_library").upsert(
      {
        user_id: userId,
        episode_id: episodeId,
      },
      {
        onConflict: "user_id,episode_id",
      }
    );

    if (error) {
      throw new Error(error.message);
    }
  }

  async removeEpisode(userId: string, episodeId: string): Promise<void> {
    const { error } = await supabase
      .from("user_library")
      .delete()
      .eq("user_id", userId)
      .eq("episode_id", episodeId);

    if (error) {
      throw new Error(error.message);
    }
  }
}

async function invokeAdminEndpoint<TPayload extends object>(
  endpoint: string,
  payload: TPayload
): Promise<ApiResult<AdminOperationResponse>> {
  const { data, error } = await invokeEdgeFunction<AdminOperationResponse>(endpoint, {
    body: payload,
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
      error: mapProblem(500, "Admin action failed", "The admin endpoint returned no data.", "urn:parsecast:problems:admin-action-failed"),
    };
  }

  return { data, error: null };
}

export class AdminService implements IAdminService {
  updateConfig(payload: { key: string; value: unknown }): Promise<ApiResult<AdminOperationResponse>> {
    return invokeAdminEndpoint("admin-config-update", payload);
  }

  updateFeatureFlag(payload: { key: FeatureFlagKey; enabled: boolean }): Promise<ApiResult<AdminOperationResponse>> {
    return invokeAdminEndpoint("admin-feature-flag-update", payload);
  }

  runCurationNow(payload: { dryRun?: boolean } = {}): Promise<ApiResult<AdminOperationResponse>> {
    return invokeAdminEndpoint("admin-curation-run-now", payload);
  }

  publishCuration(payload: PublishCurationRequest): Promise<ApiResult<AdminOperationResponse>> {
    return invokeAdminEndpoint("admin-curation-publish", payload);
  }

  validateManualPicksPayload(payloadText: string): { picks: AdminManualPickInput[] } {
    let parsed: unknown;
    try {
      parsed = JSON.parse(payloadText) as unknown;
    } catch {
      throw new Error("Manual picks JSON must be valid JSON.");
    }

    if (!Array.isArray(parsed)) {
      throw new Error("Manual picks JSON must be an array.");
    }

    if (parsed.length !== 5) {
      throw new Error("Manual picks JSON must contain exactly 5 picks.");
    }

    const validatedPicks: AdminManualPickInput[] = [];
    const rankSet = new Set<number>();
    const expectedRanks = new Set([1, 2, 3, 4, 5]);

    for (const [index, value] of parsed.entries()) {
      if (!value || typeof value !== "object") {
        throw new Error(`Pick ${index + 1} must be a JSON object.`);
      }

      const candidate = value as {
        rank?: unknown;
        episodeId?: unknown;
        title?: unknown;
        subreddit?: unknown;
        reason?: unknown;
      };

      if (typeof candidate.rank !== "number" || !Number.isInteger(candidate.rank) || candidate.rank < 1 || candidate.rank > 5) {
        throw new Error(`Pick ${index + 1} must include integer rank between 1 and 5.`);
      }

      if (rankSet.has(candidate.rank)) {
        throw new Error(`Duplicate rank detected: ${candidate.rank}.`);
      }
      rankSet.add(candidate.rank);

      const normalizedEpisodeId =
        typeof candidate.episodeId === "string" && candidate.episodeId.trim().length > 0
          ? candidate.episodeId.trim()
          : null;
      const normalizedTitle = typeof candidate.title === "string" ? candidate.title.trim() : "";
      const normalizedSubreddit = typeof candidate.subreddit === "string" ? candidate.subreddit.trim() : "";
      const normalizedReason = typeof candidate.reason === "string" ? candidate.reason.trim() : "";

      const hasManualFields =
        normalizedTitle.length > 0 &&
        normalizedSubreddit.length > 0 &&
        normalizedReason.length > 0;

      if (normalizedReason.length === 0) {
        throw new Error(`Pick with rank ${candidate.rank} must include reason.`);
      }

      if (!normalizedEpisodeId && !hasManualFields) {
        throw new Error(
          `Pick with rank ${candidate.rank} must provide episodeId or both title and subreddit.`
        );
      }

      const validatedPick: AdminManualPickInput = {
        rank: candidate.rank,
        episodeId: normalizedEpisodeId,
      };

      if (normalizedTitle.length > 0) {
        validatedPick.title = normalizedTitle;
      }

      if (normalizedSubreddit.length > 0) {
        validatedPick.subreddit = normalizedSubreddit;
      }

      if (normalizedReason.length > 0) {
        validatedPick.reason = normalizedReason;
      }

      validatedPicks.push(validatedPick);
    }

    for (const expectedRank of expectedRanks) {
      if (!rankSet.has(expectedRank)) {
        throw new Error("Manual picks JSON must include ranks 1 through 5 exactly once.");
      }
    }

    return { picks: validatedPicks };
  }

  updateVoicePolicy(payload: { mode: string }): Promise<ApiResult<AdminOperationResponse>> {
    return invokeAdminEndpoint("admin-voice-policy-update", payload);
  }

  updateRatePolicy(payload: { hardDailyLimit: number }): Promise<ApiResult<AdminOperationResponse>> {
    return invokeAdminEndpoint("admin-rate-policy-update", payload);
  }

  updateSafetyRules(payload: {
    minimumTextLength?: number;
    nsfwAllowed?: boolean;
  }): Promise<ApiResult<AdminOperationResponse>> {
    return invokeAdminEndpoint("admin-safety-rules-update", payload);
  }

  toggleKillSwitch(payload: { enabled: boolean; reason?: string }): Promise<ApiResult<AdminOperationResponse>> {
    return invokeAdminEndpoint("admin-kill-switch-toggle", payload);
  }
}

const supportedVoices: VoiceId[] = ["Puck", "Kore", "Lapetus", "Sulafat", "Umbriel"];

export function getSupportedVoices(): VoiceId[] {
  return supportedVoices;
}

