import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import type { AuthContext } from "../_shared/auth.ts";
import { requireAnonymousDeviceId, requireAuthContext } from "../_shared/auth.ts";
import { handleCors, json, problem } from "../_shared/http.ts";
import { normalizeRedditUrl } from "../_shared/reddit-url.ts";
import { looksLikeRedditShareToken, resolveRedditShareUrlToCanonicalPostUrl } from "../_shared/reddit-share.ts";
import { initSentry, serveWithSentry } from "../_shared/sentry.ts";
import { createRequestLogger, elapsedMs, errorToLog, sanitizeUrl } from "../_shared/log.ts";
import { handleGenerateAudioRequest } from "../generate-audio/index.ts";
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
    const internalGenerateAudioRequest = new Request(`${params.authContext.env.supabaseUrl}/functions/v1/generate-audio`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: params.authorizationHeader,
        ...(runningJob.anonymous_device_id
          ? {
              "x-parsecast-anonymous-device-id": runningJob.anonymous_device_id,
            }
          : {}),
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
    const generateAudioResponse = await handleGenerateAudioRequest(internalGenerateAudioRequest);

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
