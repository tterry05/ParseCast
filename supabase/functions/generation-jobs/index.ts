import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { getConfigValue } from "../_shared/config.ts";
import type { AuthContext } from "../_shared/auth.ts";
import { requireAnonymousDeviceId, requireAuthContext } from "../_shared/auth.ts";
import { handleCors, json, problem } from "../_shared/http.ts";
import { normalizeRedditUrl } from "../_shared/reddit-url.ts";
import { resolveRedditShareUrlToCanonicalPostUrl } from "../_shared/reddit-share.ts";
import { initSentry, serveWithSentry } from "../_shared/sentry.ts";
import { createRequestLogger, elapsedMs, errorToLog, sanitizeUrl } from "../_shared/log.ts";

type GenerationMode = "narration" | "podcast";
type GenerationJobStatus = "queued" | "running" | "succeeded" | "failed";
type GenerationJobTriggerSource = "home" | "search";

interface GenerationJobSubmitRequest {
  mode?: "submit";
  redditUrl?: string;
  voiceId?: string;
  generationMode?: GenerationMode;
  podcastHostVoiceId?: string | null;
  podcastGuestVoiceId?: string | null;
  triggerSource?: GenerationJobTriggerSource;
  requestId?: string;
}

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

interface GenerateAudioEpisodeSuccess {
  success: true;
  cache: "hit" | "miss";
  episode: {
    id: string;
  };
}

interface RedditGenerationPayload {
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
}

interface ProfileTierRow {
  plan_tier: "free" | "pro";
}

interface ActorContext {
  actorType: "user" | "anonymous";
  actorKey: string;
  userId: string | null;
  anonymousDeviceId: string | null;
}

const FUNCTION_NAME = "generation-jobs";
const DEFAULT_VOICE = "Puck";
const DEFAULT_UNLOCK_WINDOW_SECONDS = 3600;
const DEFAULT_LIST_LIMIT = 20;
const MAX_LIST_LIMIT = 50;
const REDDIT_FETCH_TIMEOUT_MS = 10_000;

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

function parseStatuses(value: unknown): GenerationJobStatus[] | null {
  if (!Array.isArray(value)) {
    return null;
  }

  const normalized: GenerationJobStatus[] = [];
  for (const candidate of value) {
    if (candidate === "queued" || candidate === "running" || candidate === "succeeded" || candidate === "failed") {
      normalized.push(candidate);
      continue;
    }
    return null;
  }

  return normalized;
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
  if (normalized.isShareLink && normalized.postId) {
    const resolvedCanonical = await resolveRedditShareUrlToCanonicalPostUrl({
      postId: normalized.postId,
      subreddit: normalized.subreddit,
    });

    if (resolvedCanonical) {
      return normalizeRedditUrl(resolvedCanonical).canonicalUrl;
    }
  }

  return normalized.canonicalUrl;
}

async function fetchRedditPayload(canonicalUrl: string): Promise<RedditGenerationPayload> {
  const redditJsonUrl = `${trimTrailingSlash(canonicalUrl)}.json?raw_json=1`;
  const response = await fetch(redditJsonUrl, {
    method: "GET",
    headers: {
      "user-agent": "ParseCastEdge/1.0 (+https://www.parsecast.app)",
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
    sourcePostId: sourcePostId ?? undefined,
    mediaHints: {
      mediaType: mediaInfo.mediaType,
      hasMedia: mediaInfo.hasMedia,
      hasImage: mediaInfo.hasImage,
      hasVideo: mediaInfo.hasVideo,
      isNsfw,
      ...(domain ? { domain } : {}),
      ...(outboundUrl ? { outboundUrl } : {}),
    },
  };
}

async function ensureProfilePlanTier(
  authContext: AuthContext
): Promise<"free" | "pro" | Response> {
  const { data: profile, error: profileError } = await authContext.serviceClient
    .from("profiles")
    .select("plan_tier")
    .eq("id", authContext.userId)
    .limit(1)
    .maybeSingle<ProfileTierRow>();

  if (profileError) {
    return problem({
      type: "urn:parsecast:problems:profile-query",
      title: "Profile query failed",
      status: 500,
      detail: profileError.message,
      instance: `urn:parsecast:req:${authContext.requestId}`,
    });
  }

  if (profile?.plan_tier === "pro" || profile?.plan_tier === "free") {
    return profile.plan_tier;
  }

  const { data: insertedProfile, error: insertProfileError } = await authContext.serviceClient
    .from("profiles")
    .insert({
      id: authContext.userId,
      role: "user",
      plan_tier: "free",
    })
    .select("plan_tier")
    .single<ProfileTierRow>();

  if (insertProfileError || !insertedProfile) {
    return problem({
      type: "urn:parsecast:problems:profile-create",
      title: "Profile create failed",
      status: 500,
      detail: insertProfileError?.message ?? "Unable to create profile row.",
      instance: `urn:parsecast:req:${authContext.requestId}`,
    });
  }

  return insertedProfile.plan_tier;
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

async function hasRecentPodcastUnlock(
  authContext: AuthContext,
  actorContext: ActorContext
): Promise<boolean | Response> {
  const unlockWindowSeconds = Math.max(
    60,
    Math.round(
      await getConfigValue<number>(
        authContext.serviceClient,
        "podcast_mode_unlock_window_seconds",
        DEFAULT_UNLOCK_WINDOW_SECONDS
      )
    )
  );
  const cutoffIso = new Date(Date.now() - unlockWindowSeconds * 1000).toISOString();

  const { data, error } = await authContext.serviceClient
    .from("ad_reward_events")
    .select("id, created_at")
    .eq("actor_type", actorContext.actorType)
    .eq("actor_key", actorContext.actorKey)
    .eq("placement", "podcast-mode-unlock")
    .gte("created_at", cutoffIso)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle<{ id: string; created_at: string }>();

  if (error) {
    return problem({
      type: "urn:parsecast:problems:podcast-unlock-check-failed",
      title: "Podcast unlock check failed",
      status: 500,
      detail: error.message,
      instance: `urn:parsecast:req:${authContext.requestId}`,
    });
  }

  return Boolean(data);
}

async function updateJobFailed(
  authContext: AuthContext,
  jobId: string,
  message: string,
  retryable: boolean
): Promise<void> {
  await authContext.serviceClient
    .from("generation_jobs")
    .update({
      status: "failed",
      error_message: toBoundedErrorMessage(message),
      retryable,
      completed_at: new Date().toISOString(),
    })
    .eq("id", jobId);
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
      status: "running",
      started_at: startedAtIso,
      error_message: null,
      retryable: true,
    })
    .eq("id", params.job.id)
    .eq("status", "queued")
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
    logger.info("job-not-queued-anymore", {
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
    const generateAudioResponse = await fetch(`${params.authContext.env.supabaseUrl}/functions/v1/generate-audio`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: params.authorizationHeader,
      },
      body: JSON.stringify({
        reddit: redditPayload,
        voiceId: runningJob.requested_voice_id,
        mode: runningJob.generation_mode,
        podcastHostVoiceId: runningJob.podcast_host_voice_id ?? undefined,
        podcastGuestVoiceId: runningJob.podcast_guest_voice_id ?? undefined,
        requestId: runningJob.request_id,
      }),
    });

    if (!generateAudioResponse.ok) {
      let detail = `Generate-audio failed with HTTP ${generateAudioResponse.status}.`;
      try {
        const errorPayload = (await generateAudioResponse.json()) as Record<string, unknown>;
        const title = readOptionalString(errorPayload.title);
        const message = readOptionalString(errorPayload.detail);
        detail = [title, message].filter((part): part is string => Boolean(part)).join(": ") || detail;
      } catch {
        // Keep default detail.
      }

      const retryable = generateAudioResponse.status >= 500 || generateAudioResponse.status === 429;
      await updateJobFailed(params.authContext, runningJob.id, detail, retryable);
      logger.warn("job-processing-generate-audio-failed", {
        jobId: runningJob.id,
        status: generateAudioResponse.status,
        retryable,
        detail,
      });
      return;
    }

    const payload = (await generateAudioResponse.json()) as GenerateAudioEpisodeSuccess;
    if (!payload || payload.success !== true || !payload.episode || typeof payload.episode.id !== "string") {
      await updateJobFailed(params.authContext, runningJob.id, "Generate-audio returned an invalid payload.", true);
      logger.error("job-processing-invalid-generate-payload", {
        jobId: runningJob.id,
      });
      return;
    }

    if (runningJob.user_id) {
      const { error: libraryError } = await params.authContext.serviceClient.from("user_library").upsert({
        user_id: runningJob.user_id,
        episode_id: payload.episode.id,
      });

      if (libraryError) {
        await updateJobFailed(
          params.authContext,
          runningJob.id,
          `Episode created but could not be added to library: ${libraryError.message}`,
          false
        );
        logger.error("job-processing-library-upsert-failed", {
          jobId: runningJob.id,
          episodeId: payload.episode.id,
          errorMessage: libraryError.message,
        });
        return;
      }
    }

    const { error: markSucceededError } = await params.authContext.serviceClient
      .from("generation_jobs")
      .update({
        status: "succeeded",
        episode_id: payload.episode.id,
        error_message: null,
        retryable: false,
        completed_at: new Date().toISOString(),
      })
      .eq("id", runningJob.id);

    if (markSucceededError) {
      logger.error("job-mark-succeeded-failed", {
        jobId: runningJob.id,
        episodeId: payload.episode.id,
        errorMessage: markSucceededError.message,
      });
      return;
    }

    logger.info("job-processing-succeeded", {
      jobId: runningJob.id,
      episodeId: payload.episode.id,
      durationMs: elapsedMs(processStartedAt),
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unexpected generation job failure.";
    await updateJobFailed(params.authContext, runningJob.id, detail, true);
    logger.error("job-processing-exception", {
      jobId: runningJob.id,
      detail,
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

  if (!isRecord(payloadUnknown)) {
    return problem({
      type: "urn:parsecast:problems:invalid-request",
      title: "Invalid request",
      status: 400,
      detail: "Request body must be an object.",
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  const mode = payloadUnknown.mode;
  if (mode === "list") {
    const statuses = parseStatuses(payloadUnknown.statuses);
    if (payloadUnknown.statuses !== undefined && !statuses) {
      return problem({
        type: "urn:parsecast:problems:invalid-request",
        title: "Invalid request",
        status: 400,
        detail: "statuses must contain only queued, running, succeeded, failed.",
        instance: `urn:parsecast:req:${requestId}`,
      });
    }

    const limit = parseListLimit(payloadUnknown.limit);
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

  if (mode !== "submit") {
    return problem({
      type: "urn:parsecast:problems:invalid-request",
      title: "Invalid request",
      status: 400,
      detail: "mode must be either 'submit' or 'list'.",
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  const requestPayload = payloadUnknown as GenerationJobSubmitRequest;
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

  const requestedVoiceId = generationMode === "podcast" ? podcastHostVoiceId ?? fallbackVoiceId : fallbackVoiceId;
  const canonicalUrl = await resolveCanonicalRedditUrl(redditUrl).catch((error: unknown) => {
    logger.warn("submit-invalid-reddit-url", {
      redditUrl: sanitizeUrl(redditUrl),
      error: errorToLog(error),
    });
    return null;
  });

  if (!canonicalUrl) {
    return problem({
      type: "urn:parsecast:problems:invalid-request",
      title: "Invalid request",
      status: 400,
      detail: "Reddit URL could not be normalized.",
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  if (generationMode === "podcast") {
    let podcastModeAllowedByPlan = false;
    if (!authContext.isAnonymous) {
      const planTier = await ensureProfilePlanTier(authContext);
      if (planTier instanceof Response) {
        return planTier;
      }

      podcastModeAllowedByPlan = planTier === "pro";
    }

    if (!podcastModeAllowedByPlan) {
      const hasUnlock = await hasRecentPodcastUnlock(authContext, actorContext);
      if (hasUnlock instanceof Response) {
        return hasUnlock;
      }

      if (!hasUnlock) {
        return problem({
          type: "urn:parsecast:problems:podcast-mode-locked",
          title: "Podcast Mode locked",
          status: 403,
          detail: "Podcast Mode requires ParseCast Pro or a recent rewarded ad unlock.",
          instance: `urn:parsecast:req:${requestId}`,
        });
      }
    }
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
    if (existingJob.status === "queued") {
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
    status: "queued" as const,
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
