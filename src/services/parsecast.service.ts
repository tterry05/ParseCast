import type {
  AdminConfigUpdateRequest,
  AdminCurationPickInput,
  AdminCurationPublishResponse,
  AdminCurationRunNowResponse,
  AdminOperationResponse,
  ApiResult,
  CheckEntitlementResponse,
  ClientConfigResponse,
  EntitlementDenialReason,
  EntitlementSnapshot,
  EntitlementSource,
  Episode,
  GenerationJobCreateRequest,
  GenerationJobCreateResponse,
  GenerationJobListRequest,
  GenerationJobListResponse,
  GrantRewardedGenerationResponse,
  EpisodeRow,
  GenerationMode,
  PlaybackAdDecisionResponse,
  PlaybackAdEventRequest,
  PlaybackAdEventResponse,
  GenerateAudioRequest,
  GenerateAudioInternalRequest,
  GenerateAudioSuccessResponse,
  HotStoriesResponse,
  HotStoriesRequest,
  LockdownStatusResponse,
  PrerollDecisionRequest,
  ProblemDetails,
  ProfileRow,
  SearchStoryRequest,
  SearchStoryResponse,
  SubmitStoryRequest,
  SubmitStoryResponse,
  RecordPlayResponse,
  ToggleEpisodeLikeRequest,
  ToggleEpisodeLikeResponse,
  UsageQuotaResponse,
  UserProfile,
  VoiceId,
} from "@/src/types";
import type { FunctionInvokeOptions, User } from "@supabase/supabase-js";
import { runtimeConfig } from "@/src/config/runtime";
import { buildAnonymousDeviceHeader } from "@/src/services/anonymous-device.service";
import { supabase } from "@/src/services/supabase";
import { canonicalizeAndHashRedditUrl } from "@/src/utils";
import { normalizeRedditPostId, normalizeSubredditLabel, UNKNOWN_SUBREDDIT_LABEL } from "@/src/utils/reddit-normalization";
import { createClientLogger } from "@/src/utils/client-logger";
import {
  looksLikeRedditShareToken,
  resolveRedditShareUrlToCanonicalPostUrl,
} from "@/src/utils/reddit-share";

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

function mapProblem(
  status: number,
  title: string,
  detail: string,
  type: string,
  metadata?: Partial<Omit<ProblemDetails, "status" | "title" | "detail" | "type">>
): ProblemDetails {
  return {
    status,
    title,
    detail,
    type,
    ...(metadata ?? {}),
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
  if (error && typeof error === "object" && "context" in error) {
    const context = (error as { context?: unknown }).context;
    if (context instanceof Response) {
      const responseStatus = context.status || 500;
      const responseTitle = context.statusText && context.statusText.trim().length > 0 ? context.statusText : "Request failed";

      try {
        const parsed = (await context.clone().json()) as unknown;
        if (isProblemDetails(parsed)) {
          const entitlement = extractEntitlementProblemMetadata(parsed);
          if (entitlement) {
            return {
              ...parsed,
              entitlement,
            };
          }

          return parsed;
        }

        const extractedDetail = extractProblemDetail(parsed);
        const entitlement = extractEntitlementProblemMetadata(parsed);
        if (extractedDetail) {
          return mapProblem(
            responseStatus,
            responseTitle,
            extractedDetail,
            "urn:parsecast:problems:function-request-failed",
            entitlement ? { entitlement } : undefined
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
  const generationMode: GenerationMode = row.generation_mode === "podcast" ? "podcast" : "narration";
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
    generationMode,
    podcastHostVoiceId: row.podcast_host_voice_id ?? null,
    podcastGuestVoiceId: row.podcast_guest_voice_id ?? null,
    generationModel: row.generation_model,
    generationPromptVersion: row.generation_prompt_version,
    createdAt: row.created_at,
  };
}

function normalizeProfileRole(role: string | null | undefined): UserProfile["role"] {
  const normalized = role?.trim().toLowerCase();
  if (normalized === "admin" || normalized === "owner") {
    return normalized;
  }
  return "user";
}

export function mapProfileRow(row: ProfileRow): UserProfile {
  const charsUsedToday = row.daily_chars_used ?? row.daily_count;
  const baseCharLimit = row.daily_char_limit ?? row.daily_limit;
  const adRewardChars = row.ad_reward_chars ?? 0;
  const totalBudgetChars = Math.max(baseCharLimit + adRewardChars, 0);
  const remainingChars = Math.max(totalBudgetChars - charsUsedToday, 0);
  const trialGenerationsRemaining = Math.max(row.trial_generations_remaining ?? 0, 0);
  const subscriptionCredits = Math.max(row.subscription_credits ?? 0, 0);
  const creditBalance = Math.max(row.credit_balance ?? 0, 0);
  const isPremium = Boolean(row.is_premium);
  const premiumExpiresAt = row.premium_expires_at ?? null;
  const rewardedGrantCount = Math.max(row.rewarded_grant_count ?? 0, 0);

  return {
    id: row.id,
    role: normalizeProfileRole(row.role),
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
    trialGenerationsRemaining,
    subscriptionCredits,
    creditBalance,
    isPremium,
    premiumExpiresAt,
    rewardedGrantCount,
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
  submitGenerationJob(request: GenerationJobCreateRequest): Promise<ApiResult<GenerationJobCreateResponse>>;
  listGenerationJobs(request?: GenerationJobListRequest): Promise<ApiResult<GenerationJobListResponse>>;
  getUsageQuota(): Promise<ApiResult<UsageQuotaResponse>>;
  checkEntitlement(requiredCredits: number, requestId?: string): Promise<ApiResult<CheckEntitlementResponse>>;
  grantRewardedGeneration(
    adImpressionId: string,
    adNetwork?: string,
    adUnitId?: string,
    placement?: string
  ): Promise<ApiResult<GrantRewardedGenerationResponse>>;
  recordPlay(episodeId: string, requestId?: string): Promise<ApiResult<RecordPlayResponse>>;
  getClientConfig(): Promise<ApiResult<ClientConfigResponse>>;
  invokeAdminConfigUpdate(request: AdminConfigUpdateRequest): Promise<ApiResult<AdminOperationResponse>>;
  runAdminCurationNow(request: { dryRun: boolean }): Promise<ApiResult<AdminCurationRunNowResponse>>;
  publishAdminCurationPicks(request: {
    runId: string;
    picks: AdminCurationPickInput[];
  }): Promise<ApiResult<AdminCurationPublishResponse>>;
  getLockdownStatus(): Promise<ApiResult<LockdownStatusResponse>>;
  getHotStories(request?: HotStoriesRequest): Promise<ApiResult<HotStoriesResponse>>;
  toggleEpisodeLike(request: ToggleEpisodeLikeRequest): Promise<ApiResult<ToggleEpisodeLikeResponse>>;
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
      triggerSource: request.triggerSource ?? "home",
      redditInputLength: sanitizedInput.inputLength,
      redditInputHost: sanitizedInput.host,
      redditInputPathPreview: sanitizedInput.pathPreview,
    });

    const { data, error } = await invokeEdgeFunction<GenerationJobCreateResponse>("generation-jobs", {
      body: {
        mode: "submit",
        redditUrl: request.redditUrl,
        voiceId: request.voiceId,
        generationMode: request.mode ?? "narration",
        podcastHostVoiceId: request.podcastHostVoiceId,
        podcastGuestVoiceId: request.podcastGuestVoiceId,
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

    audioServiceLogger.info("generation-job.submit.success", {
      requestId,
      jobId: data.job.id,
      status: data.job.status,
      mode: data.job.generationMode,
    });

    return {
      data,
      error: null,
    };
  }

  async listGenerationJobs(request?: GenerationJobListRequest): Promise<ApiResult<GenerationJobListResponse>> {
    const statuses = request?.statuses ?? ["queued", "running", "succeeded", "failed"];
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

  async invokeAdminConfigUpdate(request: AdminConfigUpdateRequest): Promise<ApiResult<AdminOperationResponse>> {
    const { data, error } = await invokeEdgeFunction<AdminOperationResponse>("admin-config-update", {
      body: {
        key: request.key,
        value: request.value,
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
          "Admin config update unavailable",
          "The admin config endpoint returned no data.",
          "urn:parsecast:problems:admin-config-update-unavailable"
        ),
      };
    }

    return { data, error: null };
  }

  async runAdminCurationNow(request: { dryRun: boolean }): Promise<ApiResult<AdminCurationRunNowResponse>> {
    const { data, error } = await invokeEdgeFunction<AdminCurationRunNowResponse>("admin-curation-run-now", {
      body: {
        dryRun: request.dryRun,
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
          "Curation run unavailable",
          "The curation run endpoint returned no data.",
          "urn:parsecast:problems:curation-run-unavailable"
        ),
      };
    }

    return { data, error: null };
  }

  async publishAdminCurationPicks(request: {
    runId: string;
    picks: AdminCurationPickInput[];
  }): Promise<ApiResult<AdminCurationPublishResponse>> {
    const { data, error } = await invokeEdgeFunction<AdminCurationPublishResponse>("admin-curation-publish", {
      body: {
        runId: request.runId,
        picks: request.picks,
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
          "Curation publish unavailable",
          "The curation publish endpoint returned no data.",
          "urn:parsecast:problems:curation-publish-unavailable"
        ),
      };
    }

    return { data, error: null };
  }

  async getLockdownStatus(): Promise<ApiResult<LockdownStatusResponse>> {
    const { data, error } = await invokeEdgeFunction<LockdownStatusResponse>("lockdown-status");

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
          "Lockdown status unavailable",
          "The lockdown status endpoint returned no data.",
          "urn:parsecast:problems:lockdown-status-unavailable"
        ),
      };
    }

    return { data, error: null };
  }

  async getHotStories(request?: HotStoriesRequest): Promise<ApiResult<HotStoriesResponse>> {
    const { data, error } = request
      ? await invokeEdgeFunction<HotStoriesResponse>("hot-stories-current", {
          body: request,
        })
      : await invokeEdgeFunction<HotStoriesResponse>("hot-stories-current");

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
  signUpWithEmail(email: string, password: string, captchaToken?: string): Promise<SignUpWithEmailResult>;
  verifyEmailCode(email: string, code: string, captchaToken?: string): Promise<UserProfile>;
  resendSignUpCode(email: string, captchaToken?: string): Promise<void>;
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

export type SignUpWithEmailResult =
  | {
      status: "signed_in";
      profile: UserProfile;
    }
  | {
      status: "verification_required";
      email: string;
      userId: string;
      message: string;
    };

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

type CaptchaTokenStatus = "missing" | "invalid" | "received";

function resolveCaptchaToken(captchaToken?: string): { token: string | null; status: CaptchaTokenStatus } {
  if (typeof captchaToken !== "string") {
    return {
      token: null,
      status: "missing",
    };
  }

  const trimmedToken = captchaToken.trim();
  if (trimmedToken.length === 0) {
    return {
      token: null,
      status: "invalid",
    };
  }

  return {
    token: trimmedToken,
    status: "received",
  };
}

function hasCaptchaToken(captchaToken?: string): boolean {
  return resolveCaptchaToken(captchaToken).status === "received";
}

function resolveEmailDomain(email: string): string | null {
  const normalizedEmail = email.trim().toLowerCase();
  if (normalizedEmail.length === 0) {
    return null;
  }

  const atIndex = normalizedEmail.lastIndexOf("@");
  if (atIndex <= 0 || atIndex === normalizedEmail.length - 1) {
    return null;
  }

  return normalizedEmail.slice(atIndex + 1);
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
        logProfileService("info", "repairSession.attempt.missingSession", {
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
    const emailDomain = resolveEmailDomain(trimmedEmail);
    const { token: resolvedCaptchaToken, status: captchaTokenStatus } = resolveCaptchaToken(captchaToken);
    const captchaConfigured = runtimeConfig.hcaptchaSiteKey.length > 0;
    const hasResolvedCaptchaToken = captchaTokenStatus === "received";

    logProfileService("info", "signInWithEmail.request.start", {
      hasPassword: password.length > 0,
      emailDomain: emailDomain ?? "unknown",
      captchaConfigured,
      captchaTokenStatus,
      hasCaptchaToken: hasResolvedCaptchaToken,
    });

    if (captchaConfigured) {
      logProfileService("info", "signInWithEmail.captcha.verify.request.start", {
        emailDomain: emailDomain ?? "unknown",
        captchaTokenStatus,
      });
      logProfileService("info", "signInWithEmail.captcha.verify.request.result", {
        emailDomain: emailDomain ?? "unknown",
        result:
          captchaTokenStatus === "received"
            ? "token-attached"
            : captchaTokenStatus === "invalid"
              ? "token-invalid"
              : "token-missing",
      });
    }

    const signInCredentials = resolvedCaptchaToken
      ? {
          email: trimmedEmail,
          password,
          options: { captchaToken: resolvedCaptchaToken },
        }
      : {
          email: trimmedEmail,
          password,
        };
    const { data, error } = await supabase.auth.signInWithPassword(signInCredentials);

    if (error || !data.user) {
      const signInFailureMessage = error?.message ?? "Unable to sign in.";
      const captchaFailure = isCaptchaRelatedError(signInFailureMessage);

      if (captchaFailure) {
        logProfileService("error", "signInWithEmail.captcha.verify.request.failure", {
          emailDomain: emailDomain ?? "unknown",
          captchaTokenStatus,
          errorMessage: signInFailureMessage,
        });
      }
      logProfileService("error", "signInWithEmail.request.failure", {
        emailDomain: emailDomain ?? "unknown",
        hasCaptchaToken: hasResolvedCaptchaToken,
        captchaTokenStatus,
        captchaFailure,
        errorMessage: signInFailureMessage,
      });
      throw new Error(signInFailureMessage);
    }

    logProfileService("info", "signInWithEmail.request.success", {
      userId: data.user.id,
      emailDomain: emailDomain ?? "unknown",
      hasCaptchaToken: hasResolvedCaptchaToken,
      captchaTokenStatus,
    });
    return this.ensureProfile(data.user.id, false);
  }

  async signUpWithEmail(email: string, password: string, captchaToken?: string): Promise<SignUpWithEmailResult> {
    const trimmedEmail = email.trim().toLowerCase();
    const emailDomain = resolveEmailDomain(trimmedEmail);
    const { token: resolvedCaptchaToken, status: captchaTokenStatus } = resolveCaptchaToken(captchaToken);
    const captchaConfigured = runtimeConfig.hcaptchaSiteKey.length > 0;
    const hasResolvedCaptchaToken = captchaTokenStatus === "received";

    logProfileService("info", "signUpWithEmail.request.start", {
      hasPassword: password.length > 0,
      emailDomain: emailDomain ?? "unknown",
      captchaConfigured,
      captchaTokenStatus,
      hasCaptchaToken: hasResolvedCaptchaToken,
    });

    if (captchaConfigured) {
      logProfileService("info", "signUpWithEmail.captcha.verify.request.start", {
        emailDomain: emailDomain ?? "unknown",
        captchaTokenStatus,
      });
      logProfileService("info", "signUpWithEmail.captcha.verify.request.result", {
        emailDomain: emailDomain ?? "unknown",
        result:
          captchaTokenStatus === "received"
            ? "token-attached"
            : captchaTokenStatus === "invalid"
              ? "token-invalid"
              : "token-missing",
      });
    }

    const signUpCredentials = resolvedCaptchaToken
      ? {
          email: trimmedEmail,
          password,
          options: { captchaToken: resolvedCaptchaToken },
        }
      : {
          email: trimmedEmail,
          password,
        };
    const { data, error } = await supabase.auth.signUp(signUpCredentials);

    if (error || !data.user) {
      const signUpFailureMessage = error?.message ?? "Unable to create account.";
      const captchaFailure = isCaptchaRelatedError(signUpFailureMessage);

      if (captchaFailure) {
        logProfileService("error", "signUpWithEmail.captcha.verify.request.failure", {
          emailDomain: emailDomain ?? "unknown",
          captchaTokenStatus,
          errorMessage: signUpFailureMessage,
        });
      }
      logProfileService("error", "signUpWithEmail.request.failure", {
        emailDomain: emailDomain ?? "unknown",
        hasCaptchaToken: hasResolvedCaptchaToken,
        captchaTokenStatus,
        captchaFailure,
        errorMessage: signUpFailureMessage,
      });
      throw new Error(signUpFailureMessage);
    }

    if (!data.session) {
      logProfileService("warn", "signUpWithEmail.request.emailConfirmationRequired", {
        userId: data.user.id,
        emailDomain: emailDomain ?? "unknown",
        hasCaptchaToken: hasResolvedCaptchaToken,
      });
      return {
        status: "verification_required",
        email: trimmedEmail,
        userId: data.user.id,
        message: "Account created. Enter the code from your email to verify and continue.",
      };
    }

    logProfileService("info", "signUpWithEmail.request.success", {
      userId: data.user.id,
      emailDomain: emailDomain ?? "unknown",
      hasCaptchaToken: hasResolvedCaptchaToken,
      captchaTokenStatus,
    });
    return {
      status: "signed_in",
      profile: await this.ensureProfile(data.user.id, false),
    };
  }

  async verifyEmailCode(email: string, code: string, captchaToken?: string): Promise<UserProfile> {
    const trimmedEmail = email.trim().toLowerCase();
    const trimmedCode = code.trim();
    const emailDomain = resolveEmailDomain(trimmedEmail);
    const { token: resolvedCaptchaToken, status: captchaTokenStatus } = resolveCaptchaToken(captchaToken);
    const captchaConfigured = runtimeConfig.hcaptchaSiteKey.length > 0;
    const hasResolvedCaptchaToken = captchaTokenStatus === "received";

    logProfileService("info", "verifyEmailCode.request.start", {
      emailDomain: emailDomain ?? "unknown",
      codeLength: trimmedCode.length,
      captchaConfigured,
      captchaTokenStatus,
      hasCaptchaToken: hasResolvedCaptchaToken,
    });

    const verifyParams: {
      email: string;
      token: string;
      type: "signup";
      options?: {
        captchaToken: string;
      };
    } = {
      email: trimmedEmail,
      token: trimmedCode,
      type: "signup",
    };

    if (resolvedCaptchaToken) {
      verifyParams.options = {
        captchaToken: resolvedCaptchaToken,
      };
    }

    const { data, error } = await supabase.auth.verifyOtp(verifyParams);
    if (error || !data.user) {
      const verifyFailureMessage = error?.message ?? "Unable to verify email code.";
      const captchaFailure = isCaptchaRelatedError(verifyFailureMessage);

      if (captchaFailure) {
        logProfileService("error", "verifyEmailCode.captcha.verify.request.failure", {
          emailDomain: emailDomain ?? "unknown",
          captchaTokenStatus,
          errorMessage: verifyFailureMessage,
        });
      }
      logProfileService("error", "verifyEmailCode.request.failure", {
        emailDomain: emailDomain ?? "unknown",
        hasCaptchaToken: hasResolvedCaptchaToken,
        captchaTokenStatus,
        captchaFailure,
        errorMessage: verifyFailureMessage,
      });
      throw new Error(verifyFailureMessage);
    }

    logProfileService("info", "verifyEmailCode.request.success", {
      userId: data.user.id,
      emailDomain: emailDomain ?? "unknown",
      hasCaptchaToken: hasResolvedCaptchaToken,
      captchaTokenStatus,
    });
    return this.ensureProfile(data.user.id, false);
  }

  async resendSignUpCode(email: string, captchaToken?: string): Promise<void> {
    const trimmedEmail = email.trim().toLowerCase();
    const emailDomain = resolveEmailDomain(trimmedEmail);
    const { token: resolvedCaptchaToken, status: captchaTokenStatus } = resolveCaptchaToken(captchaToken);
    const captchaConfigured = runtimeConfig.hcaptchaSiteKey.length > 0;
    const hasResolvedCaptchaToken = captchaTokenStatus === "received";

    logProfileService("info", "resendSignUpCode.request.start", {
      emailDomain: emailDomain ?? "unknown",
      captchaConfigured,
      hasCaptchaToken: hasResolvedCaptchaToken,
      captchaTokenStatus,
    });

    const resendParams: {
      type: "signup";
      email: string;
      options?: {
        captchaToken: string;
      };
    } = {
      type: "signup",
      email: trimmedEmail,
    };
    if (resolvedCaptchaToken) {
      resendParams.options = {
        captchaToken: resolvedCaptchaToken,
      };
    }

    const { error } = await supabase.auth.resend(resendParams);
    if (error) {
      const resendFailureMessage = error.message || "Unable to resend verification code.";
      const captchaFailure = isCaptchaRelatedError(resendFailureMessage);
      if (captchaFailure) {
        logProfileService("error", "resendSignUpCode.captcha.verify.request.failure", {
          emailDomain: emailDomain ?? "unknown",
          captchaTokenStatus,
          errorMessage: resendFailureMessage,
        });
      }
      logProfileService("error", "resendSignUpCode.request.failure", {
        emailDomain: emailDomain ?? "unknown",
        hasCaptchaToken: hasResolvedCaptchaToken,
        captchaTokenStatus,
        captchaFailure,
        errorMessage: resendFailureMessage,
      });
      throw new Error(resendFailureMessage);
    }

    logProfileService("info", "resendSignUpCode.request.success", {
      emailDomain: emailDomain ?? "unknown",
      hasCaptchaToken: hasResolvedCaptchaToken,
      captchaTokenStatus,
    });
  }

  async signOut(): Promise<void> {
    const { error } = await supabase.auth.signOut();
    if (error) {
      throw new Error(error.message);
    }
  }

  private async bootstrapAnonymousSession(captchaToken?: string): Promise<{ profile: UserProfile }> {
    const { token: resolvedCaptchaToken, status: captchaTokenStatus } = resolveCaptchaToken(captchaToken);
    const captchaConfigured = runtimeConfig.hcaptchaSiteKey.length > 0;
    if (captchaConfigured) {
      logProfileService("info", "bootstrapAnonymousSession.captcha.verify.request.start", {
        captchaTokenStatus,
      });
      logProfileService("info", "bootstrapAnonymousSession.captcha.verify.request.result", {
        result:
          captchaTokenStatus === "received"
            ? "token-attached"
            : captchaTokenStatus === "invalid"
              ? "token-invalid"
              : "token-missing",
      });
    }

    const anonymousCredentials = resolvedCaptchaToken
      ? {
          options: { captchaToken: resolvedCaptchaToken },
        }
      : undefined;
    logProfileService("info", "bootstrapAnonymousSession.signIn.start", {
      hasCaptchaToken: captchaTokenStatus === "received",
      captchaTokenStatus,
    });

    const { data: signInData, error: signInError } = await supabase.auth.signInAnonymously(anonymousCredentials);
    if (signInError || !signInData.user) {
      const signInErrorMessage = signInError?.message ?? "Unable to initialize anonymous session.";
      if (isCaptchaRelatedError(signInErrorMessage)) {
        logProfileService("error", "bootstrapAnonymousSession.captcha.verify.request.failure", {
          captchaTokenStatus,
          errorMessage: signInErrorMessage,
        });
      }
      logProfileService("error", "bootstrapAnonymousSession.signIn.failed", {
        hasCaptchaToken: captchaTokenStatus === "received",
        captchaTokenStatus,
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
      hasCaptchaToken: captchaTokenStatus === "received",
      captchaTokenStatus,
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
        logProfileService("info", "ensureProfile.fallback.default-profile", {
          userId,
          reason: "anonymous-profile-policy-error",
        });
        return this.buildAnonymousProfile(userId);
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
      logProfileService("info", "ensureProfile.fallback.default-profile", {
        userId,
        reason: "anonymous-profile-row-missing",
      });
      return this.buildAnonymousProfile(userId);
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

  private buildAnonymousProfile(userId: string): UserProfile {
    return {
      id: userId,
      role: "user",
      planTier: "free",
      dailyCount: 0,
      dailyLimit: 0,
      dailyCharsUsed: 0,
      dailyCharLimit: 0,
      adRewardChars: 0,
      adRewardCounter: 0,
      lastResetAt: null,
      createdAt: null,
      updatedAt: null,
      trialGenerationsRemaining: 0,
      subscriptionCredits: 0,
      creditBalance: 0,
      isPremium: false,
      premiumExpiresAt: null,
      rewardedGrantCount: 0,
      quota: {
        charsUsedToday: 0,
        baseCharLimit: 0,
        adRewardChars: 0,
        totalBudgetChars: 0,
        remainingChars: 0,
        resetAt: null,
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

export const audioService = new AudioService();

const supportedVoices: VoiceId[] = ["Puck", "Kore", "Lapetus", "Sulafat", "Umbriel"];

export function getSupportedVoices(): VoiceId[] {
  return supportedVoices;
}

