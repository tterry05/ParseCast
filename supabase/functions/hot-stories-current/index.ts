import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { requireAuthContext } from "../_shared/auth.ts";
import { initSentry, serveWithSentry } from "../_shared/sentry.ts";
import { handleCors, json, problem } from "../_shared/http.ts";
import { createRequestLogger, elapsedMs } from "../_shared/log.ts";
import { filterSeedFixtureEpisodes } from "./seed-filter.ts";

type HotStoriesSort = "popular" | "most_liked" | "trending" | "newest";
type HotStoriesWindow = "all" | "24h" | "3d" | "7d" | "30d";

interface HotStoriesRequest {
  sort?: HotStoriesSort;
  window?: HotStoriesWindow;
  limit?: number;
  requestId?: string;
}

interface EpisodeHotStoryRow {
  id: string;
  title: string;
  subreddit: string;
  reddit_url: string;
  reddit_url_hash: string;
  audio_url: string;
  audio_mime_type: string;
  duration_seconds: number | null;
  voice_id: string;
  source_post_id: string | null;
  source_author: string | null;
  generation_mode: "narration" | "podcast";
  podcast_host_voice_id: string | null;
  podcast_guest_voice_id: string | null;
  generation_model: string;
  generation_prompt_version: string;
  contains_swearing: boolean | null;
  storage_path: string | null;
  cache_hit_count: number;
  like_count: number;
  play_count: number;
  is_public: boolean;
  created_at: string;
}

interface EpisodeLikeRow {
  episode_id: string;
}

interface HotStoryResponseItem {
  rank: number;
  title: string;
  subreddit: string;
  reason: string;
  cacheHitCount: number;
  likeCount: number;
  playCount: number;
  likedByMe: boolean;
  trendScore: number;
  ageHours: number | null;
  createdAt: string;
  episodeId: string | null;
  audioUrl: string | null;
  audioMimeType: string | null;
  durationSeconds: number | null;
  voiceId: string | null;
  redditUrl: string | null;
  redditUrlHash: string | null;
  sourcePostId: string | null;
  sourceAuthor: string | null;
  generationMode: "narration" | "podcast";
  podcastHostVoiceId: string | null;
  podcastGuestVoiceId: string | null;
  generationModel: string | null;
  generationPromptVersion: string | null;
  containsSwearing: boolean;
}

interface HotStoriesResponsePayload {
  fetchedAt: string;
  totalStories: number;
  picks: HotStoryResponseItem[];
}

const DEFAULT_LIMIT = 30;
const MAX_PICKS = 40;
const MAX_CANDIDATE_MULTIPLIER = 6;
const RECENCY_DECAY_HOURS = 72;

function normalizeSubreddit(subreddit: string): string {
  const trimmed = subreddit.trim();
  if (trimmed.length === 0) {
    return "r/unknown";
  }

  return trimmed.toLowerCase().startsWith("r/") ? trimmed : `r/${trimmed}`;
}

function toAgeHours(timestamp: string, nowMs: number): number | null {
  const parsedMs = Date.parse(timestamp);
  if (!Number.isFinite(parsedMs)) {
    return null;
  }

  const deltaMs = Math.max(0, nowMs - parsedMs);
  return Math.round((deltaMs / 3_600_000) * 10) / 10;
}

function toFiniteNumber(value: number | null | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return 0;
  }
  return value;
}

function roundOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

function parseSort(value: unknown): HotStoriesSort | null {
  if (value === "popular" || value === "most_liked" || value === "trending" || value === "newest") {
    return value;
  }
  if (typeof value === "string" && value.trim().length > 0) {
    const normalized = value.trim().toLowerCase();
    if (normalized === "popular" || normalized === "most_liked" || normalized === "trending" || normalized === "newest") {
      return normalized;
    }
  }
  return null;
}

function parseWindow(value: unknown): HotStoriesWindow | null {
  if (value === "all" || value === "24h" || value === "3d" || value === "7d" || value === "30d") {
    return value;
  }
  if (typeof value === "string" && value.trim().length > 0) {
    const normalized = value.trim().toLowerCase();
    if (normalized === "all" || normalized === "24h" || normalized === "3d" || normalized === "7d" || normalized === "30d") {
      return normalized;
    }
  }
  return null;
}

function parseLimit(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.min(MAX_PICKS, Math.max(1, Math.round(value)));
  }
  if (typeof value === "string") {
    const parsed = Number.parseInt(value.trim(), 10);
    if (Number.isFinite(parsed)) {
      return Math.min(MAX_PICKS, Math.max(1, parsed));
    }
  }
  return null;
}

function windowToHours(window: HotStoriesWindow): number | null {
  switch (window) {
    case "24h":
      return 24;
    case "3d":
      return 72;
    case "7d":
      return 168;
    case "30d":
      return 720;
    default:
      return null;
  }
}

function buildStoryReason(row: EpisodeHotStoryRow, ageHours: number | null): string {
  const likeCount = Math.max(0, Math.trunc(toFiniteNumber(row.like_count)));
  const playCount = Math.max(0, Math.trunc(toFiniteNumber(row.play_count)));
  const cacheHitCount = Math.max(0, Math.trunc(toFiniteNumber(row.cache_hit_count)));

  const engagementLabel =
    likeCount >= 200
      ? "One of the most liked stories"
      : likeCount >= 50
        ? "Strongly liked by listeners"
        : cacheHitCount >= 100
          ? "Frequently replayed"
          : "Rising in the feed";

  const recencyLabel =
    ageHours === null
      ? "freshness unavailable"
      : ageHours < 24
        ? "new today"
        : ageHours < 72
          ? "new this week"
          : "still trending";

  return `${engagementLabel} (${likeCount.toLocaleString()} likes, ${playCount.toLocaleString()} plays) and ${recencyLabel}.`;
}

function computeTrendScore(row: EpisodeHotStoryRow, ageHours: number | null, decayHours: number): number {
  const likeCount = Math.max(0, toFiniteNumber(row.like_count));
  const playCount = Math.max(0, toFiniteNumber(row.play_count));
  const cacheHitCount = Math.max(0, toFiniteNumber(row.cache_hit_count));

  const engagementScore = likeCount * 2.1 + playCount * 0.6 + cacheHitCount * 0.9;
  const recencyBoost =
    ageHours === null ? 0 : Math.max(0, 100 - Math.min(100, (ageHours / Math.max(decayHours, 1)) * 100));
  return roundOneDecimal(engagementScore * 0.85 + recencyBoost * 0.15);
}

function mapStoryRowToResponse(
  row: EpisodeHotStoryRow,
  rank: number,
  nowMs: number,
  likedEpisodeIds: ReadonlySet<string>,
  decayHours: number
): HotStoryResponseItem {
  const cacheHitCount = Math.max(0, Math.trunc(toFiniteNumber(row.cache_hit_count)));
  const likeCount = Math.max(0, Math.trunc(toFiniteNumber(row.like_count)));
  const playCount = Math.max(0, Math.trunc(toFiniteNumber(row.play_count)));
  const ageHours = toAgeHours(row.created_at, nowMs);
  const trendScore = computeTrendScore(row, ageHours, decayHours);

  return {
    rank,
    title: row.title,
    subreddit: normalizeSubreddit(row.subreddit),
    reason: buildStoryReason(row, ageHours),
    cacheHitCount,
    likeCount,
    playCount,
    likedByMe: likedEpisodeIds.has(row.id),
    trendScore,
    ageHours,
    createdAt: row.created_at,
    episodeId: row.id,
    audioUrl: row.audio_url,
    audioMimeType: row.audio_mime_type,
    durationSeconds: row.duration_seconds,
    voiceId: row.voice_id,
    redditUrl: row.reddit_url,
    redditUrlHash: row.reddit_url_hash,
    sourcePostId: row.source_post_id,
    sourceAuthor: row.source_author,
    generationMode: row.generation_mode === "podcast" ? "podcast" : "narration",
    podcastHostVoiceId: row.podcast_host_voice_id,
    podcastGuestVoiceId: row.podcast_guest_voice_id,
    generationModel: row.generation_model,
    generationPromptVersion: row.generation_prompt_version,
    containsSwearing: row.contains_swearing === true,
  };
}

function getQueryStringValue(url: URL, key: string): string | undefined {
  const value = url.searchParams.get(key);
  if (!value) {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

async function parseRequestPayload(request: Request): Promise<HotStoriesRequest | Response> {
  const requestId = crypto.randomUUID();
  const url = new URL(request.url);

  let bodyPayload: HotStoriesRequest = {};
  if (request.method === "POST") {
    const rawBody = await request.text();
    if (rawBody.trim().length > 0) {
      try {
        bodyPayload = JSON.parse(rawBody) as HotStoriesRequest;
      } catch {
        return problem({
          type: "urn:parsecast:problems:invalid-request",
          title: "Invalid request",
          status: 400,
          detail: "Request body must be valid JSON.",
          instance: `urn:parsecast:req:${requestId}`,
        });
      }
    }
  }

  const sortCandidate = bodyPayload.sort ?? getQueryStringValue(url, "sort");
  const windowCandidate = bodyPayload.window ?? getQueryStringValue(url, "window");
  const limitCandidate = bodyPayload.limit ?? getQueryStringValue(url, "limit");

  const parsedSort = sortCandidate === undefined ? "popular" : parseSort(sortCandidate);
  if (!parsedSort) {
    return problem({
      type: "urn:parsecast:problems:invalid-request",
      title: "Invalid sort",
      status: 400,
      detail: "sort must be one of: popular, most_liked, trending, newest.",
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  const parsedWindow = windowCandidate === undefined ? "all" : parseWindow(windowCandidate);
  if (!parsedWindow) {
    return problem({
      type: "urn:parsecast:problems:invalid-request",
      title: "Invalid window",
      status: 400,
      detail: "window must be one of: all, 24h, 3d, 7d, 30d.",
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  const parsedLimit = limitCandidate === undefined ? DEFAULT_LIMIT : parseLimit(limitCandidate);
  if (parsedLimit === null) {
    return problem({
      type: "urn:parsecast:problems:invalid-request",
      title: "Invalid limit",
      status: 400,
      detail: `limit must be a number between 1 and ${MAX_PICKS}.`,
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  return {
    sort: parsedSort,
    window: parsedWindow,
    limit: parsedLimit,
    requestId: bodyPayload.requestId,
  };
}

initSentry();

serveWithSentry("hot-stories-current", async (request) => {
  const corsResponse = handleCors(request);
  if (corsResponse) {
    return corsResponse;
  }

  const requestId = crypto.randomUUID();
  const logger = createRequestLogger("hot-stories-current", requestId);
  const requestStartedAt = performance.now();
  logger.info("request.received", {
    method: request.method,
    path: new URL(request.url).pathname,
  });

  if (request.method !== "GET" && request.method !== "POST") {
    logger.warn("request.invalid-method", {
      method: request.method,
      elapsedMs: elapsedMs(requestStartedAt),
    });
    return problem({
      type: "urn:parsecast:problems:method-not-allowed",
      title: "Method Not Allowed",
      status: 405,
      detail: "Use GET or POST for this endpoint.",
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  const parsedPayload = await parseRequestPayload(request);
  if (parsedPayload instanceof Response) {
    logger.warn("request.parse-failed", {
      status: parsedPayload.status,
      elapsedMs: elapsedMs(requestStartedAt),
    });
    return parsedPayload;
  }

  const sort = parsedPayload.sort ?? "popular";
  const window = parsedPayload.window ?? "all";
  const limit = parsedPayload.limit ?? DEFAULT_LIMIT;
  const nowMs = Date.now();
  const windowHours = windowToHours(window);
  const windowStartIso =
    windowHours === null ? null : new Date(nowMs - windowHours * 3_600_000).toISOString();
  const candidateLimit = Math.min(MAX_PICKS * MAX_CANDIDATE_MULTIPLIER, Math.max(limit, 1) * MAX_CANDIDATE_MULTIPLIER);
  logger.info("request.parsed", {
    sort,
    window,
    limit,
    candidateLimit,
    windowStartIso,
  });

  const authContext = await requireAuthContext(request, requestId);
  if (authContext instanceof Response) {
    logger.warn("request.auth-failed", {
      status: authContext.status,
      elapsedMs: elapsedMs(requestStartedAt),
    });
    return authContext;
  }

  logger.debug("request.auth-context", {
    isAnonymous: authContext.isAnonymous,
  });

  let query = authContext.serviceClient
    .from("episodes")
    .select(
      "id, title, subreddit, reddit_url, reddit_url_hash, audio_url, audio_mime_type, duration_seconds, voice_id, source_post_id, source_author, generation_mode, podcast_host_voice_id, podcast_guest_voice_id, generation_model, generation_prompt_version, contains_swearing, storage_path, cache_hit_count, like_count, play_count, is_public, created_at"
    )
    .eq("is_public", true);

  if (windowStartIso) {
    query = query.gte("created_at", windowStartIso);
  }

  if (sort === "newest") {
    query = query.order("created_at", { ascending: false });
  } else if (sort === "most_liked") {
    query = query
      .order("like_count", { ascending: false })
      .order("play_count", { ascending: false })
      .order("cache_hit_count", { ascending: false })
      .order("created_at", { ascending: false });
  } else if (sort === "trending") {
    query = query
      .order("like_count", { ascending: false })
      .order("play_count", { ascending: false })
      .order("cache_hit_count", { ascending: false })
      .order("created_at", { ascending: false });
  } else {
    query = query
      .order("cache_hit_count", { ascending: false })
      .order("play_count", { ascending: false })
      .order("created_at", { ascending: false });
  }

  const episodesQueryStartedAt = performance.now();
  const storiesResult = await query.limit(candidateLimit);

  if (storiesResult.error) {
    logger.error("episodes.query-failed", {
      elapsedMs: elapsedMs(episodesQueryStartedAt),
      errorMessage: storiesResult.error.message,
      sort,
      window,
      limit,
    });
    return problem({
      type: "urn:parsecast:problems:hot-stories-query-failed",
      title: "Hot stories query failed",
      status: 500,
      detail: storiesResult.error.message,
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  const rawRows = (storiesResult.data ?? []) as EpisodeHotStoryRow[];
  const candidateRows = filterSeedFixtureEpisodes(rawRows);
  logger.info("episodes.query-succeeded", {
    elapsedMs: elapsedMs(episodesQueryStartedAt),
    rawRowCount: rawRows.length,
    candidateRowCount: candidateRows.length,
    filteredSeedCount: Math.max(rawRows.length - candidateRows.length, 0),
  });

  const likedEpisodeIds = new Set<string>();
  if (!authContext.isAnonymous && candidateRows.length > 0) {
    const episodeIds = candidateRows.map((row) => row.id);
    const likesQueryStartedAt = performance.now();
    const likesResult = await authContext.serviceClient
      .from("episode_likes")
      .select("episode_id")
      .eq("user_id", authContext.userId)
      .in("episode_id", episodeIds)
      .limit(candidateLimit)
      .returns<EpisodeLikeRow[]>();

    if (likesResult.error) {
      logger.error("episode-likes.query-failed", {
        elapsedMs: elapsedMs(likesQueryStartedAt),
        errorMessage: likesResult.error.message,
        candidateRowCount: candidateRows.length,
      });
      return problem({
        type: "urn:parsecast:problems:hot-stories-likes-query-failed",
        title: "Hot stories likes query failed",
        status: 500,
        detail: likesResult.error.message,
        instance: `urn:parsecast:req:${requestId}`,
      });
    }

    logger.debug("episode-likes.query-succeeded", {
      elapsedMs: elapsedMs(likesQueryStartedAt),
      likesCount: (likesResult.data ?? []).length,
      candidateRowCount: candidateRows.length,
    });

    for (const like of likesResult.data ?? []) {
      likedEpisodeIds.add(like.episode_id);
    }
  }

  const decayHours = windowHours ?? RECENCY_DECAY_HOURS;
  let sortedRows = [...candidateRows];
  if (sort === "trending") {
    sortedRows.sort((left, right) => {
      const leftScore = computeTrendScore(left, toAgeHours(left.created_at, nowMs), decayHours);
      const rightScore = computeTrendScore(right, toAgeHours(right.created_at, nowMs), decayHours);
      if (rightScore !== leftScore) {
        return rightScore - leftScore;
      }
      if (right.like_count !== left.like_count) {
        return right.like_count - left.like_count;
      }
      if (right.play_count !== left.play_count) {
        return right.play_count - left.play_count;
      }
      return Date.parse(right.created_at) - Date.parse(left.created_at);
    });
  }

  sortedRows = sortedRows.slice(0, limit);
  const picks = sortedRows.map((row, index) => mapStoryRowToResponse(row, index + 1, nowMs, likedEpisodeIds, decayHours));

  const payload: HotStoriesResponsePayload = {
    fetchedAt: new Date(nowMs).toISOString(),
    totalStories: picks.length,
    picks,
  };

  logger.info("response.ready", {
    elapsedMs: elapsedMs(requestStartedAt),
    totalStories: picks.length,
    swearingStories: picks.filter((pick) => pick.containsSwearing).length,
    likedEpisodeCount: likedEpisodeIds.size,
    isAnonymous: authContext.isAnonymous,
    sort,
    window,
    limit,
  });

  return json(
    payload,
    200,
    {
      "x-parsecast-request-id": requestId,
    }
  );
});
