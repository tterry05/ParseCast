import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { requireAnonymousDeviceId, requireAuthContext } from "../_shared/auth.ts";
import { getConfigValue } from "../_shared/config.ts";
import { handleCors, json, problem } from "../_shared/http.ts";
import {
  createRequestLogger,
  elapsedMs,
  errorToLog,
  sanitizeHeaders,
  sanitizeUrl,
  type RequestLogger,
} from "../_shared/log.ts";
import { normalizeRedditUrl } from "../_shared/reddit-url.ts";

interface GenerateAudioRequest {
  redditUrl: string;
  voiceId?: string;
  requestId?: string;
}

interface QuotaReservationResult {
  allowed: boolean;
  usedToday: number;
  dailyLimit: number;
  remaining: number;
  resetAt: string;
  denialReason: string | null;
  countedAsUsage: boolean;
}

interface QuotaReservationRpcRow {
  allowed?: boolean;
  usedToday?: number;
  used_today?: number;
  dailyLimit?: number;
  daily_limit?: number;
  remaining?: number;
  resetAt?: string;
  reset_at?: string;
  denialReason?: string | null;
  denial_reason?: string | null;
  countedAsUsage?: boolean;
  counted_as_usage?: boolean;
}

interface EpisodeSuccessResponse {
  success: true;
  cache: "hit" | "miss";
  episode: {
    id: string;
    title: string;
    subreddit: string;
    audioUrl: string;
    durationSeconds: number | null;
    voiceId: string;
    generationModel: string;
    createdAt: string;
  };
  usage: {
    usedToday: number;
    dailyLimit: number;
    remaining: number;
    resetAt: string;
  };
  cachePolicy: {
    mode: "return_cached_any_voice" | "match_requested_voice" | "prefer_requested_voice_with_budget_guard";
    requestedVoiceId: string;
    selectedVoiceId: string;
    voiceOverriddenByCache: boolean;
  };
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
  generation_model: string;
  generation_prompt_version: string;
  content_fingerprint: string | null;
  cache_hit_count: number;
  created_at: string;
}

interface RedditPostPayload {
  title: string;
  author: string | null;
  postId: string | null;
  body: string;
}

interface RedditJsonFetchCandidate {
  label: string;
  url: string;
}

interface GeminiAudioPayload {
  mimeType: string;
  bytes: Uint8Array;
}

const FUNCTION_NAME = "generate-audio";
const DEFAULT_GEMINI_TTS_MODEL = "gemini-2.5-flash-preview-tts";
const PROMPT_VERSION = "v1";
const DEFAULT_VOICE = "Puck";
const RESPONSE_PREVIEW_LIMIT = 800;
const REDDIT_FETCH_USER_AGENT = "Mozilla/5.0 (compatible; PostCastEdge/1.0; +https://postcast.app)";
const UPSTREAM_DIAGNOSTIC_HEADERS = [
  "retry-after",
  "x-ratelimit-limit",
  "x-ratelimit-remaining",
  "x-ratelimit-reset",
  "x-ratelimit-reset-requests",
  "x-ratelimit-reset-tokens",
  "x-ratelimit-remaining-requests",
  "x-ratelimit-remaining-tokens",
  "x-request-id",
  "cf-ray",
  "server",
  "content-type",
] as const;

function normalizeQuotaReservationResult(row: QuotaReservationRpcRow | null): QuotaReservationResult | null {
  if (!row) {
    return null;
  }

  const allowed = typeof row.allowed === "boolean" ? row.allowed : null;
  const usedToday = typeof row.usedToday === "number" ? row.usedToday : row.used_today;
  const dailyLimit = typeof row.dailyLimit === "number" ? row.dailyLimit : row.daily_limit;
  const remaining = typeof row.remaining === "number" ? row.remaining : null;
  const resetAt = typeof row.resetAt === "string" ? row.resetAt : row.reset_at;
  const denialReason = row.denialReason ?? row.denial_reason ?? null;
  const countedAsUsage =
    typeof row.countedAsUsage === "boolean"
      ? row.countedAsUsage
      : typeof row.counted_as_usage === "boolean"
        ? row.counted_as_usage
        : null;

  if (
    allowed === null ||
    typeof usedToday !== "number" ||
    typeof dailyLimit !== "number" ||
    remaining === null ||
    typeof resetAt !== "string" ||
    countedAsUsage === null
  ) {
    return null;
  }

  return {
    allowed,
    usedToday,
    dailyLimit,
    remaining,
    resetAt,
    denialReason,
    countedAsUsage,
  };
}

function previewText(value: string, maxLength = RESPONSE_PREVIEW_LIMIT): string {
  if (value.length <= maxLength) {
    return value;
  }
  return `${value.slice(0, maxLength)} [TRUNCATED:${value.length - maxLength}]`;
}

async function readResponsePreview(response: Response): Promise<string | null> {
  try {
    const text = await response.clone().text();
    if (text.length === 0) {
      return null;
    }
    return previewText(text);
  } catch {
    return null;
  }
}

function pickDiagnosticHeaders(headers: Headers): Record<string, string> {
  const selected: Record<string, string> = {};
  for (const key of UPSTREAM_DIAGNOSTIC_HEADERS) {
    const value = headers.get(key);
    if (value) {
      selected[key] = value;
    }
  }
  return selected;
}

function classifyResponsePreview(
  contentType: string | null,
  responsePreview: string | null
): "json" | "html" | "empty" | "unknown" {
  if (!responsePreview || responsePreview.trim().length === 0) {
    return "empty";
  }

  const normalizedContentType = contentType?.toLowerCase() ?? "";
  if (normalizedContentType.includes("application/json")) {
    return "json";
  }

  if (normalizedContentType.includes("text/html")) {
    return "html";
  }

  const normalizedPreview = responsePreview.trim().toLowerCase();
  if (normalizedPreview.startsWith("{") || normalizedPreview.startsWith("[")) {
    return "json";
  }

  if (normalizedPreview.startsWith("<!doctype html") || normalizedPreview.startsWith("<html")) {
    return "html";
  }

  return "unknown";
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function extractPostIdFromCanonicalUrl(canonicalUrl: string): string | null {
  try {
    const parsed = new URL(canonicalUrl);
    const pathSegments = parsed.pathname
      .split("/")
      .map((segment) => segment.trim())
      .filter((segment) => segment.length > 0);
    const commentsIndex = pathSegments.findIndex((segment) => segment.toLowerCase() === "comments");
    if (commentsIndex < 0) {
      return null;
    }
    const postId = pathSegments[commentsIndex + 1];
    if (!postId || !/^[a-z0-9]{3,32}$/i.test(postId)) {
      return null;
    }
    return postId.toLowerCase();
  } catch {
    return null;
  }
}

function buildRedditJsonFetchCandidates(canonicalUrl: string): RedditJsonFetchCandidate[] {
  const normalizedCanonicalUrl = canonicalUrl.endsWith("/") ? canonicalUrl.slice(0, -1) : canonicalUrl;
  const candidates: RedditJsonFetchCandidate[] = [
    {
      label: "canonical-json-raw",
      url: `${normalizedCanonicalUrl}.json?raw_json=1`,
    },
    {
      label: "canonical-json",
      url: `${normalizedCanonicalUrl}.json`,
    },
  ];

  try {
    const oldRedditJsonUrl = new URL(`${normalizedCanonicalUrl}.json?raw_json=1`);
    oldRedditJsonUrl.hostname = "old.reddit.com";
    candidates.push({
      label: "old-reddit-json-raw",
      url: oldRedditJsonUrl.toString(),
    });
  } catch {
    // Keep the baseline candidates if URL reconstruction fails.
  }

  const postId = extractPostIdFromCanonicalUrl(canonicalUrl);
  if (postId) {
    candidates.push(
      {
        label: "www-by-id-raw",
        url: `https://www.reddit.com/by_id/t3_${postId}/.json?raw_json=1`,
      },
      {
        label: "api-comments-raw",
        url: `https://api.reddit.com/comments/${postId}?raw_json=1`,
      },
      {
        label: "api-info-raw",
        url: `https://api.reddit.com/api/info?id=t3_${postId}&raw_json=1`,
      }
    );
  }

  const dedupedByUrl = new Map<string, RedditJsonFetchCandidate>();
  for (const candidate of candidates) {
    if (!dedupedByUrl.has(candidate.url)) {
      dedupedByUrl.set(candidate.url, candidate);
    }
  }
  return [...dedupedByUrl.values()];
}

function extractPostDataFromListingCandidate(candidate: unknown): Record<string, unknown> | null {
  if (!candidate || typeof candidate !== "object" || !("data" in candidate)) {
    return null;
  }
  const listingData = (candidate as { data?: unknown }).data;
  if (!listingData || typeof listingData !== "object" || !("children" in listingData)) {
    return null;
  }
  const children = (listingData as { children?: unknown }).children;
  if (!Array.isArray(children)) {
    return null;
  }

  for (const child of children) {
    if (!child || typeof child !== "object" || !("data" in child)) {
      continue;
    }
    const childData = (child as { data?: unknown }).data;
    if (childData && typeof childData === "object") {
      return childData as Record<string, unknown>;
    }
  }

  return null;
}

function extractRedditPostFromPayload(payload: unknown): RedditPostPayload | null {
  const listingCandidates = Array.isArray(payload) ? payload : [payload];
  for (const listingCandidate of listingCandidates) {
    const post = extractPostDataFromListingCandidate(listingCandidate);
    if (!post) {
      continue;
    }

    const title = typeof post.title === "string" ? post.title : "Untitled Reddit post";
    const selfText = typeof post.selftext === "string" ? post.selftext : "";
    const author = typeof post.author === "string" ? post.author : null;
    const postId = typeof post.id === "string" ? post.id : null;
    const body = selfText.length > 0 ? selfText : title;

    return {
      title,
      author,
      postId,
      body,
    };
  }

  return null;
}

async function fetchRedditPost(canonicalUrl: string, logger: RequestLogger): Promise<RedditPostPayload> {
  const candidates = buildRedditJsonFetchCandidates(canonicalUrl);
  let sawRateLimit = false;
  let lastFailureMessage: string | null = null;

  for (const candidate of candidates) {
    const startedAt = performance.now();
    logger.info("reddit-fetch-start", {
      url: sanitizeUrl(candidate.url),
      targetHost: (() => {
        try {
          return new URL(candidate.url).host;
        } catch {
          return "invalid-url";
        }
      })(),
      method: "GET",
      candidate: candidate.label,
    });

    let response: Response;
    try {
      response = await fetch(candidate.url, {
        headers: {
          accept: "application/json",
          "user-agent": REDDIT_FETCH_USER_AGENT,
        },
      });
    } catch (error) {
      logger.error("reddit-fetch-network-error", {
        durationMs: elapsedMs(startedAt),
        candidate: candidate.label,
        error: errorToLog(error),
      });
      lastFailureMessage = "Reddit network request failed.";
      continue;
    }

    const responsePreview = await readResponsePreview(response);
    const contentType = response.headers.get("content-type");
    const responseShape = classifyResponsePreview(contentType, responsePreview);
    logger.info("reddit-fetch-response", {
      durationMs: elapsedMs(startedAt),
      candidate: candidate.label,
      status: response.status,
      statusText: response.statusText,
      ok: response.ok,
      contentType,
      responseShape,
      diagnosticHeaders: pickDiagnosticHeaders(response.headers),
      headers: sanitizeHeaders(response.headers),
      responsePreview,
    });

    if (!response.ok) {
      logger.warn("reddit-fetch-non-ok", {
        durationMs: elapsedMs(startedAt),
        candidate: candidate.label,
        status: response.status,
        statusText: response.statusText,
        responseShape,
        diagnosticHeaders: pickDiagnosticHeaders(response.headers),
        responsePreview,
      });
      if (response.status === 429) {
        sawRateLimit = true;
        lastFailureMessage = "Reddit rate limited the request (HTTP 429).";
        continue;
      }
      if (response.status === 403 && responseShape === "html") {
        lastFailureMessage = "Reddit blocked the edge request (HTTP 403, HTML challenge response).";
        continue;
      }
      lastFailureMessage = `Reddit fetch failed (${response.status} ${response.statusText || "unknown"}).`;
      continue;
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch (error) {
      logger.error("reddit-fetch-json-parse-failed", {
        durationMs: elapsedMs(startedAt),
        candidate: candidate.label,
        error: errorToLog(error),
      });
      lastFailureMessage = "Reddit returned invalid JSON payload.";
      continue;
    }

    const parsedPost = extractRedditPostFromPayload(payload);
    if (!parsedPost) {
      logger.warn("reddit-fetch-parse-missing-post-data", {
        durationMs: elapsedMs(startedAt),
        candidate: candidate.label,
        payloadKind: Array.isArray(payload) ? "array" : typeof payload,
      });
      lastFailureMessage = "Reddit returned JSON without post data.";
      continue;
    }

    logger.info("reddit-fetch-parse-success", {
      durationMs: elapsedMs(startedAt),
      candidate: candidate.label,
      titleLength: parsedPost.title.length,
      usedSelfText: parsedPost.body !== parsedPost.title,
      bodyLength: parsedPost.body.length,
      postId: parsedPost.postId,
      hasAuthor: Boolean(parsedPost.author),
    });
    return parsedPost;
  }

  if (sawRateLimit) {
    throw new Error("Reddit rate limited the request (HTTP 429).");
  }

  throw new Error(lastFailureMessage ?? "Reddit network request failed.");
}

async function callGeminiAudio(
  geminiApiKey: string,
  inputText: string,
  voiceId: string,
  ttsModel: string,
  logger: RequestLogger
): Promise<GeminiAudioPayload> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${ttsModel}:generateContent?key=${geminiApiKey}`;
  const startedAt = performance.now();
  logger.info("gemini-call-start", {
    url: sanitizeUrl(url),
    targetHost: (() => {
      try {
        return new URL(url).host;
      } catch {
        return "invalid-url";
      }
    })(),
    method: "POST",
    ttsModel,
    voiceId,
    inputTextLength: inputText.length,
  });

  const requestBody = {
    contents: [
      {
        parts: [
          {
            text: `Rewrite and narrate this Reddit story in a podcast tone.\n\n${inputText}`,
          },
        ],
      },
    ],
    generationConfig: {
      responseModalities: ["AUDIO"],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: {
            voiceName: voiceId,
          },
        },
      },
    },
  };

  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
      },
      body: JSON.stringify(requestBody),
    });
  } catch (error) {
    logger.error("gemini-call-network-error", {
      durationMs: elapsedMs(startedAt),
      error: errorToLog(error),
    });
    throw new Error("Gemini network request failed.");
  }

  const responsePreview = await readResponsePreview(response);
  const contentType = response.headers.get("content-type");
  const responseShape = classifyResponsePreview(contentType, responsePreview);
  logger.info("gemini-call-response", {
    durationMs: elapsedMs(startedAt),
    status: response.status,
    statusText: response.statusText,
    ok: response.ok,
    contentType,
    responseShape,
    diagnosticHeaders: pickDiagnosticHeaders(response.headers),
    headers: sanitizeHeaders(response.headers),
    responsePreview,
  });

  if (!response.ok) {
    logger.error("gemini-call-non-ok", {
      durationMs: elapsedMs(startedAt),
      status: response.status,
      statusText: response.statusText,
      responseShape,
      diagnosticHeaders: pickDiagnosticHeaders(response.headers),
      responsePreview,
    });
    if (response.status === 429) {
      throw new Error("upstream-gemini-timeout");
    }
    if (response.status >= 500) {
      throw new Error(`Gemini upstream error (${response.status}).`);
    }
    throw new Error(`Gemini request failed (${response.status} ${response.statusText || "unknown"}).`);
  }

  interface GeminiInlineData {
    data?: string;
    mimeType?: string;
  }
  interface GeminiPart {
    inlineData?: GeminiInlineData;
  }
  interface GeminiContent {
    parts?: GeminiPart[];
  }
  interface GeminiCandidate {
    content?: GeminiContent;
  }
  interface GeminiResponse {
    candidates?: GeminiCandidate[];
  }

  let payload: GeminiResponse;
  try {
    payload = await response.json() as GeminiResponse;
  } catch (error) {
    logger.error("gemini-call-json-parse-failed", {
      durationMs: elapsedMs(startedAt),
      error: errorToLog(error),
    });
    throw new Error("Gemini returned invalid JSON payload.");
  }

  const part = payload.candidates?.[0]?.content?.parts?.find((item) => Boolean(item.inlineData?.data));
  const base64Audio = part?.inlineData?.data;
  const mimeType = part?.inlineData?.mimeType ?? "audio/wav";

  if (!base64Audio || typeof base64Audio !== "string") {
    logger.error("gemini-call-missing-audio-data", {
      durationMs: elapsedMs(startedAt),
      candidateCount: payload.candidates?.length ?? 0,
    });
    throw new Error("Gemini did not return audio data.");
  }

  const binary = Uint8Array.from(atob(base64Audio), (char) => char.charCodeAt(0));
  logger.info("gemini-call-parse-success", {
    durationMs: elapsedMs(startedAt),
    mimeType,
    byteLength: binary.byteLength,
  });

  return {
    mimeType,
    bytes: binary,
  };
}

function extensionForMimeType(mimeType: string): string {
  if (mimeType.includes("mpeg") || mimeType.includes("mp3")) {
    return "mp3";
  }
  if (mimeType.includes("wav")) {
    return "wav";
  }
  if (mimeType.includes("ogg")) {
    return "ogg";
  }
  return "wav";
}

Deno.serve(async (request) => {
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
      type: "https://postcast.app/problems/method-not-allowed",
      title: "Method Not Allowed",
      status: 405,
      detail: "Use POST for this endpoint.",
      instance: `urn:postcast:req:${requestId}`,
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

  let payload: GenerateAudioRequest;
  try {
    payload = await request.json() as GenerateAudioRequest;
  } catch (error) {
    logger.warn("request-json-parse-failed", {
      error: errorToLog(error),
    });
    return problem({
      type: "https://postcast.app/problems/invalid-request",
      title: "Invalid request",
      status: 400,
      detail: "Request body must be valid JSON.",
      instance: `urn:postcast:req:${requestId}`,
    });
  }

  if (!payload?.redditUrl || typeof payload.redditUrl !== "string") {
    logger.warn("request-validation-failed", {
      reason: "missing-reddit-url",
      payloadShape: {
        hasPayload: Boolean(payload),
        hasRedditUrl: typeof payload?.redditUrl === "string",
        hasVoiceId: typeof payload?.voiceId === "string",
        hasRequestId: typeof payload?.requestId === "string",
      },
    });
    return problem({
      type: "https://postcast.app/problems/invalid-request",
      title: "Invalid request",
      status: 400,
      detail: "redditUrl is required.",
      instance: `urn:postcast:req:${requestId}`,
    });
  }

  const canonicalRequestId =
    payload.requestId && payload.requestId.trim().length > 0 ? payload.requestId.trim() : requestId;

  logger.info("request-validation-success", {
    canonicalRequestId,
    hasVoiceId: typeof payload.voiceId === "string" && payload.voiceId.trim().length > 0,
    redditUrl: sanitizeUrl(payload.redditUrl),
  });

  let normalized: { canonicalUrl: string; subreddit: string };
  try {
    const parsed = normalizeRedditUrl(payload.redditUrl);
    normalized = {
      canonicalUrl: parsed.canonicalUrl,
      subreddit: parsed.subreddit ?? "r/unknown",
    };
  } catch (error) {
    logger.warn("request-reddit-url-normalization-failed", {
      redditUrl: sanitizeUrl(payload.redditUrl),
      error: errorToLog(error),
    });
    return problem({
      type: "https://postcast.app/problems/invalid-url",
      title: "Invalid reddit URL",
      status: 400,
      detail: error instanceof Error ? error.message : "Could not normalize reddit URL.",
      instance: `urn:postcast:req:${requestId}`,
    });
  }

  const redditUrlHash = await sha256Hex(normalized.canonicalUrl);
  logger.info("request-reddit-url-normalized", {
    canonicalUrl: sanitizeUrl(normalized.canonicalUrl),
    subreddit: normalized.subreddit,
    redditUrlHashPrefix: redditUrlHash.slice(0, 12),
  });

  const cacheMode = await getConfigValue<
    "return_cached_any_voice" | "match_requested_voice" | "prefer_requested_voice_with_budget_guard"
  >(authContext.serviceClient, "cache_precedence_mode", "return_cached_any_voice");
  const defaultVoice = await getConfigValue<string>(authContext.serviceClient, "default_voice_id", DEFAULT_VOICE);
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
  const configuredGeminiTtsModel = await getConfigValue<string>(
    authContext.serviceClient,
    "gemini_tts_model",
    DEFAULT_GEMINI_TTS_MODEL
  );
  const geminiTtsModel =
    typeof configuredGeminiTtsModel === "string" && configuredGeminiTtsModel.trim().length > 0
      ? configuredGeminiTtsModel.trim()
      : DEFAULT_GEMINI_TTS_MODEL;
  const premiumVoiceAllowlist = await getConfigValue<string[]>(
    authContext.serviceClient,
    "premium_voice_allowlist",
    ["Sage", "Aoede", "Charon", "Kore"]
  );

  const requestedVoiceId = payload.voiceId?.trim().length ? payload.voiceId.trim() : defaultVoice;
  logger.info("request-config-resolved", {
    cacheMode,
    defaultVoice,
    requestedVoiceId,
    geminiTtsModel,
    voiceGenerationAllowedOnCacheHit,
    voiceGenerationProOnly,
    premiumVoiceAllowlistCount: premiumVoiceAllowlist.length,
  });

  let activePlanTier: "free" | "pro" = "free";
  let anonymousDeviceId: string | null = null;
  if (authContext.isAnonymous) {
    const requiredAnonymousDeviceId = requireAnonymousDeviceId(authContext);
    if (requiredAnonymousDeviceId instanceof Response) {
      return requiredAnonymousDeviceId;
    }
    anonymousDeviceId = requiredAnonymousDeviceId;
  }

  if (!authContext.isAnonymous) {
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
        type: "https://postcast.app/problems/profile-query",
        title: "Profile query failed",
        status: 500,
        detail: profileError.message,
        instance: `urn:postcast:req:${requestId}`,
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
          type: "https://postcast.app/problems/profile-create",
          title: "Profile create failed",
          status: 500,
          detail: insertProfileError?.message ?? "Unable to create profile row.",
          instance: `urn:postcast:req:${requestId}`,
        });
      }

      activePlanTier = insertedProfile.plan_tier;
    } else {
      activePlanTier = profile.plan_tier;
    }
  } else {
    logger.info("anonymous-session-profile-bypass", {
      userId: authContext.userId,
      hasAnonymousDeviceId: Boolean(anonymousDeviceId),
    });
  }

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
      type: "https://postcast.app/problems/voice-not-allowed",
      title: "Voice not allowed",
      status: 403,
      detail: "The selected voice requires a Pro entitlement.",
      instance: `urn:postcast:req:${requestId}`,
    });
  }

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
    return problem({
      type: "https://postcast.app/problems/cache-query",
      title: "Cache query failed",
      status: 500,
      detail: cacheError.message,
      instance: `urn:postcast:req:${requestId}`,
    });
  }

  const anyCacheEpisode = cacheCandidates?.[0] ?? null;
  const requestedVoiceCacheEpisode = cacheCandidates?.find((row) => row.voice_id === requestedVoiceId) ?? null;

  let selectedCachedEpisode: (typeof anyCacheEpisode) | null = null;
  if (cacheMode === "return_cached_any_voice") {
    selectedCachedEpisode = anyCacheEpisode;
  } else if (cacheMode === "match_requested_voice") {
    selectedCachedEpisode = requestedVoiceCacheEpisode;
  } else {
    selectedCachedEpisode = requestedVoiceCacheEpisode ?? anyCacheEpisode;
  }

  const hasAnyCache = Boolean(anyCacheEpisode);
  const cacheHit = Boolean(selectedCachedEpisode);
  const selectedVoiceId = selectedCachedEpisode?.voice_id ?? requestedVoiceId;
  const voiceOverriddenByCache = cacheHit && selectedVoiceId !== requestedVoiceId;
  logger.info("cache-selection-computed", {
    durationMs: elapsedMs(cacheLookupStartedAt),
    cacheMode,
    cacheCandidates: cacheCandidates?.length ?? 0,
    hasAnyCache,
    cacheHit,
    requestedVoiceId,
    selectedVoiceId,
    voiceOverriddenByCache,
  });

  if (cacheMode === "prefer_requested_voice_with_budget_guard" && hasAnyCache && !cacheHit) {
    const allowBudgetGuardRegeneration = await getConfigValue<boolean>(
      authContext.serviceClient,
      "voice_generation_allowed_on_cache_hit",
      false
    );
    logger.info("cache-budget-guard-evaluated", {
      allowBudgetGuardRegeneration,
      hasAnyCache,
      cacheHit,
    });

    if (!allowBudgetGuardRegeneration) {
      logger.warn("cache-budget-guard-denied-regeneration", {
        requestedVoiceId,
        cacheMode,
      });
      return problem({
        type: "https://postcast.app/problems/cache-policy-denied-regenerate",
        title: "Cache policy denied regenerate",
        status: 409,
        detail: "Cache policy does not allow generating a new voice variant for cached content.",
        instance: `urn:postcast:req:${requestId}`,
      });
    }
  }

  const quotaLookupStartedAt = performance.now();
  const quotaReservation = authContext.isAnonymous
    ? await authContext.serviceClient.rpc<QuotaReservationRpcRow>("reserve_anonymous_generation_quota", {
        p_device_id: anonymousDeviceId,
        p_request_id: canonicalRequestId,
        p_reddit_url_hash: redditUrlHash,
        p_is_cache_hit: hasAnyCache,
      })
    : await authContext.serviceClient.rpc<QuotaReservationRpcRow>("reserve_generation_quota", {
        p_user_id: authContext.userId,
        p_request_id: canonicalRequestId,
        p_reddit_url_hash: redditUrlHash,
        p_is_cache_hit: hasAnyCache,
      });

  if (quotaReservation.error || !quotaReservation.data) {
    logger.error("quota-check-failed", {
      durationMs: elapsedMs(quotaLookupStartedAt),
      hasData: Boolean(quotaReservation.data),
      errorMessage: quotaReservation.error?.message ?? null,
      errorCode: quotaReservation.error?.code ?? null,
      errorDetails: quotaReservation.error?.details ?? null,
      errorHint: quotaReservation.error?.hint ?? null,
    });
    return problem({
      type: "https://postcast.app/problems/quota-check-failed",
      title: "Quota check failed",
      status: 500,
      detail: quotaReservation.error?.message ?? "Could not reserve generation quota.",
      instance: `urn:postcast:req:${requestId}`,
    });
  }

  const quota = normalizeQuotaReservationResult(quotaReservation.data[0]);
  if (!quota) {
    logger.error("quota-check-empty-result", {
      durationMs: elapsedMs(quotaLookupStartedAt),
    });
    return problem({
      type: "https://postcast.app/problems/quota-check-failed",
      title: "Quota check failed",
      status: 500,
      detail: "Quota function returned no result.",
      instance: `urn:postcast:req:${requestId}`,
    });
  }

  logger.info("quota-check-success", {
    durationMs: elapsedMs(quotaLookupStartedAt),
    allowed: quota.allowed,
    usedToday: quota.usedToday,
    dailyLimit: quota.dailyLimit,
    remaining: quota.remaining,
    resetAt: quota.resetAt,
    denialReason: quota.denialReason,
    countedAsUsage: quota.countedAsUsage,
  });

  if (!quota.allowed) {
    const retryAfterSeconds = Math.max(1, Math.floor((new Date(quota.resetAt).getTime() - Date.now()) / 1000));
    logger.warn("quota-denied", {
      retryAfterSeconds,
      denialReason: quota.denialReason,
      dailyLimit: quota.dailyLimit,
    });
    return problem({
      type: "https://postcast.app/problems/quota-hard-cap-reached",
      title: "Daily generation limit reached",
      status: 429,
      detail: `Daily limit reached (${quota.dailyLimit}).`,
      instance: `urn:postcast:req:${requestId}`,
      retryAfterSeconds,
      code: quota.denialReason ?? "quota-hard-cap-reached",
    });
  }

  if (cacheHit && !voiceGenerationAllowedOnCacheHit) {
    logger.info("cache-hit-returning-cached-episode", {
      selectedEpisodeId: selectedCachedEpisode?.id ?? null,
      selectedVoiceId,
      requestedVoiceId,
      voiceOverriddenByCache,
    });

    const { error: cacheHitCountUpdateError } = await authContext.serviceClient
      .from("episodes")
      .update({ cache_hit_count: (selectedCachedEpisode?.cache_hit_count ?? 0) + 1 })
      .eq("id", selectedCachedEpisode?.id);

    if (cacheHitCountUpdateError) {
      logger.warn("cache-hit-count-update-failed", {
        episodeId: selectedCachedEpisode?.id ?? null,
        errorMessage: cacheHitCountUpdateError.message,
        errorCode: cacheHitCountUpdateError.code ?? null,
        errorDetails: cacheHitCountUpdateError.details ?? null,
        errorHint: cacheHitCountUpdateError.hint ?? null,
      });
    }

    const { error: generationEventError } = authContext.isAnonymous
      ? await authContext.serviceClient.from("anonymous_generation_events").insert({
          device_id: anonymousDeviceId,
          request_id: canonicalRequestId,
          reddit_url_hash: redditUrlHash,
          cache_result: "hit",
          http_status: 200,
          latency_ms: 0,
          model_used: selectedCachedEpisode?.generation_model ?? geminiTtsModel,
        })
      : await authContext.serviceClient.from("generation_events").insert({
          user_id: authContext.userId,
          request_id: canonicalRequestId,
          reddit_url_hash: redditUrlHash,
          cache_result: "hit",
          http_status: 200,
          latency_ms: 0,
          model_used: selectedCachedEpisode?.generation_model ?? geminiTtsModel,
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

    const response: EpisodeSuccessResponse = {
      success: true,
      cache: "hit",
      episode: {
        id: selectedCachedEpisode?.id ?? "",
        title: selectedCachedEpisode?.title ?? "Unknown",
        subreddit: selectedCachedEpisode?.subreddit ?? normalized.subreddit,
        audioUrl: selectedCachedEpisode?.audio_url ?? "",
        durationSeconds: selectedCachedEpisode?.duration_seconds ?? null,
        voiceId: selectedCachedEpisode?.voice_id ?? requestedVoiceId,
        generationModel: selectedCachedEpisode?.generation_model ?? geminiTtsModel,
        createdAt: selectedCachedEpisode?.created_at ?? new Date().toISOString(),
      },
      usage: {
        usedToday: quota.usedToday,
        dailyLimit: quota.dailyLimit,
        remaining: quota.remaining,
        resetAt: quota.resetAt,
      },
      cachePolicy: {
        mode: cacheMode,
        requestedVoiceId,
        selectedVoiceId: selectedCachedEpisode?.voice_id ?? requestedVoiceId,
        voiceOverriddenByCache,
      },
    };

    logger.info("request-success", {
      cache: "hit",
      totalDurationMs: elapsedMs(requestStartedAt),
      selectedEpisodeId: response.episode.id,
      requestedVoiceId,
      selectedVoiceId: response.cachePolicy.selectedVoiceId,
      voiceOverriddenByCache,
    });

    return json(response, 200, {
      "x-postcast-request-id": requestId,
    });
  }

  if (!geminiApiKey) {
    logger.error("request-missing-gemini-key", {
      cacheHit,
      voiceGenerationAllowedOnCacheHit,
    });
    return problem({
      type: "https://postcast.app/problems/server-config",
      title: "Missing server configuration",
      status: 500,
      detail: "GEMINI_API_KEY is missing.",
      instance: `urn:postcast:req:${requestId}`,
    });
  }

  const generationStartedAt = performance.now();

  let redditData: RedditPostPayload;
  try {
    redditData = await fetchRedditPost(normalized.canonicalUrl, logger);
  } catch (error) {
    logger.error("request-reddit-fetch-failed", {
      canonicalUrl: sanitizeUrl(normalized.canonicalUrl),
      redditUrlHashPrefix: redditUrlHash.slice(0, 12),
      error: errorToLog(error),
    });
    return problem({
      type: "https://postcast.app/problems/upstream-reddit-unavailable",
      title: "Reddit fetch failed",
      status: 502,
      detail: error instanceof Error ? error.message : "Unknown reddit fetch error.",
      instance: `urn:postcast:req:${requestId}`,
    });
  }

  let audioData: GeminiAudioPayload;
  try {
    audioData = await callGeminiAudio(geminiApiKey, redditData.body, requestedVoiceId, geminiTtsModel, logger);
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown Gemini error.";
    logger.error("request-gemini-failed", {
      detail,
      redditUrlHashPrefix: redditUrlHash.slice(0, 12),
      error: errorToLog(error),
      ttsModel: geminiTtsModel,
      requestedVoiceId,
    });
    return problem({
      type:
        detail === "upstream-gemini-timeout"
          ? "https://postcast.app/problems/upstream-gemini-timeout"
          : "https://postcast.app/problems/gemini-generation",
      title: "Gemini generation failed",
      status: detail === "upstream-gemini-timeout" ? 504 : 500,
      detail,
      instance: `urn:postcast:req:${requestId}`,
    });
  }

  const extension = extensionForMimeType(audioData.mimeType);
  const path = `${redditUrlHash}-${requestedVoiceId.toLowerCase()}.${extension}`;
  logger.info("storage-upload-start", {
    bucket: "audio_cache",
    path,
    contentType: audioData.mimeType,
    byteLength: audioData.bytes.byteLength,
  });

  const uploadStartedAt = performance.now();
  const { error: uploadError } = await authContext.serviceClient.storage
    .from("audio_cache")
    .upload(path, audioData.bytes, {
      contentType: audioData.mimeType,
      upsert: true,
    });

  if (uploadError) {
    logger.error("storage-upload-failed", {
      durationMs: elapsedMs(uploadStartedAt),
      bucket: "audio_cache",
      path,
      errorMessage: uploadError.message,
    });
    return problem({
      type: "https://postcast.app/problems/storage-upload",
      title: "Storage upload failed",
      status: 500,
      detail: uploadError.message,
      instance: `urn:postcast:req:${requestId}`,
    });
  }
  logger.info("storage-upload-success", {
    durationMs: elapsedMs(uploadStartedAt),
    path,
  });

  const { data: publicUrlData } = authContext.serviceClient.storage.from("audio_cache").getPublicUrl(path);
  logger.debug("storage-public-url-created", {
    path,
    publicUrl: sanitizeUrl(publicUrlData.publicUrl),
  });

  const episodeInsertStartedAt = performance.now();
  const { data: insertedEpisode, error: insertEpisodeError } = await authContext.serviceClient
    .from("episodes")
    .insert({
      reddit_url: normalized.canonicalUrl,
      reddit_url_hash: redditUrlHash,
      subreddit: normalized.subreddit,
      title: redditData.title,
      source_post_id: redditData.postId,
      source_author: redditData.author,
      audio_url: publicUrlData.publicUrl,
      audio_mime_type: audioData.mimeType,
      duration_seconds: null,
      voice_id: requestedVoiceId,
      generation_model: geminiTtsModel,
      generation_prompt_version: PROMPT_VERSION,
      content_fingerprint: `${redditUrlHash}:${requestedVoiceId}`,
      cache_hit_count: 0,
    })
    .select("*")
    .single<EpisodeRecord>();

  if (insertEpisodeError || !insertedEpisode) {
    logger.error("episode-insert-failed", {
      durationMs: elapsedMs(episodeInsertStartedAt),
      errorMessage: insertEpisodeError?.message ?? "Unknown episode insert error.",
      errorCode: insertEpisodeError?.code ?? null,
      errorDetails: insertEpisodeError?.details ?? null,
      errorHint: insertEpisodeError?.hint ?? null,
    });
    return problem({
      type: "https://postcast.app/problems/episode-insert",
      title: "Episode insert failed",
      status: 500,
      detail: insertEpisodeError?.message ?? "Unknown episode insert error.",
      instance: `urn:postcast:req:${requestId}`,
    });
  }
  logger.info("episode-insert-success", {
    durationMs: elapsedMs(episodeInsertStartedAt),
    episodeId: insertedEpisode.id,
    postId: insertedEpisode.source_post_id,
    voiceId: insertedEpisode.voice_id,
  });

  if (!authContext.isAnonymous) {
    const { error: libraryUpsertError } = await authContext.serviceClient.from("user_library").upsert({
      user_id: authContext.userId,
      episode_id: insertedEpisode.id,
    });
    if (libraryUpsertError) {
      logger.warn("user-library-upsert-failed", {
        episodeId: insertedEpisode.id,
        errorMessage: libraryUpsertError.message,
        errorCode: libraryUpsertError.code ?? null,
        errorDetails: libraryUpsertError.details ?? null,
        errorHint: libraryUpsertError.hint ?? null,
      });
    }

    if (activePlanTier === "free") {
      const interstitialFrequency = await getConfigValue<number>(authContext.serviceClient, "interstitial_frequency", 3);
      const { data: currentProfile, error: currentProfileError } = await authContext.serviceClient
        .from("profiles")
        .select("interstitial_counter")
        .eq("id", authContext.userId)
        .limit(1)
        .maybeSingle<{ interstitial_counter: number }>();

      if (currentProfileError) {
        logger.warn("interstitial-counter-read-failed", {
          errorMessage: currentProfileError.message,
          errorCode: currentProfileError.code ?? null,
          errorDetails: currentProfileError.details ?? null,
          errorHint: currentProfileError.hint ?? null,
        });
      } else {
        const nextCounter =
          (currentProfile?.interstitial_counter ?? 0) + 1 >= interstitialFrequency
            ? 0
            : (currentProfile?.interstitial_counter ?? 0) + 1;
        const { error: interstitialUpdateError } = await authContext.serviceClient
          .from("profiles")
          .update({
            interstitial_counter: nextCounter,
          })
          .eq("id", authContext.userId);

        if (interstitialUpdateError) {
          logger.warn("interstitial-counter-update-failed", {
            interstitialFrequency,
            nextCounter,
            errorMessage: interstitialUpdateError.message,
            errorCode: interstitialUpdateError.code ?? null,
            errorDetails: interstitialUpdateError.details ?? null,
            errorHint: interstitialUpdateError.hint ?? null,
          });
        } else {
          logger.info("interstitial-counter-updated", {
            interstitialFrequency,
            nextCounter,
          });
        }
      }
    }
  } else {
    logger.debug("profile-backed-postprocess-skipped-anonymous", {
      episodeId: insertedEpisode.id,
    });
  }

  const latencyMs = Math.round(performance.now() - generationStartedAt);
  const { error: generationEventInsertError } = authContext.isAnonymous
    ? await authContext.serviceClient.from("anonymous_generation_events").insert({
        device_id: anonymousDeviceId,
        request_id: canonicalRequestId,
        reddit_url_hash: redditUrlHash,
        cache_result: "miss",
        http_status: 200,
        latency_ms: latencyMs,
        model_used: geminiTtsModel,
      })
    : await authContext.serviceClient.from("generation_events").insert({
        user_id: authContext.userId,
        request_id: canonicalRequestId,
        reddit_url_hash: redditUrlHash,
        cache_result: "miss",
        http_status: 200,
        latency_ms: latencyMs,
        model_used: geminiTtsModel,
      });

  if (generationEventInsertError) {
    logger.warn(authContext.isAnonymous ? "anonymous-generation-event-insert-failed" : "generation-event-insert-failed", {
      cache: "miss",
      errorMessage: generationEventInsertError.message,
      errorCode: generationEventInsertError.code ?? null,
      errorDetails: generationEventInsertError.details ?? null,
      errorHint: generationEventInsertError.hint ?? null,
    });
  }

  const response: EpisodeSuccessResponse = {
    success: true,
    cache: "miss",
    episode: {
      id: insertedEpisode.id,
      title: insertedEpisode.title,
      subreddit: insertedEpisode.subreddit,
      audioUrl: insertedEpisode.audio_url,
      durationSeconds: insertedEpisode.duration_seconds,
      voiceId: insertedEpisode.voice_id,
      generationModel: insertedEpisode.generation_model,
      createdAt: insertedEpisode.created_at,
    },
    usage: {
      usedToday: quota.usedToday,
      dailyLimit: quota.dailyLimit,
      remaining: quota.remaining,
      resetAt: quota.resetAt,
    },
    cachePolicy: {
      mode: cacheMode,
      requestedVoiceId,
      selectedVoiceId: requestedVoiceId,
      voiceOverriddenByCache: false,
    },
  };

  logger.info("request-success", {
    cache: "miss",
    totalDurationMs: elapsedMs(requestStartedAt),
    generationDurationMs: latencyMs,
    episodeId: insertedEpisode.id,
    modelUsed: geminiTtsModel,
  });

  return json(response, 200, {
    "x-postcast-request-id": requestId,
  });
});
