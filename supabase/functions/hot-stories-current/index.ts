import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { requireAuthContext } from "../_shared/auth.ts";
import { initSentry, serveWithSentry } from "../_shared/sentry.ts";
import { handleCors, json, problem } from "../_shared/http.ts";
import { filterSeedFixtureEpisodes } from "./seed-filter.ts";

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
  generation_model: string;
  generation_prompt_version: string;
  storage_path: string | null;
  cache_hit_count: number;
  created_at: string;
}

interface HotStoryResponseItem {
  rank: number;
  title: string;
  subreddit: string;
  reason: string;
  cacheHitCount: number;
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
  generationModel: string | null;
  generationPromptVersion: string | null;
}

interface HotStoriesResponsePayload {
  fetchedAt: string;
  totalStories: number;
  picks: HotStoryResponseItem[];
}

const MAX_PICKS = 40;
const MAX_CANDIDATE_ROWS = MAX_PICKS * 5;
const RECENCY_DECAY_HOURS = 72;

function normalizeSubreddit(subreddit: string): string {
  const trimmed = subreddit.trim();
  if (trimmed.length === 0) {
    return "r/unknown";
  }

  return trimmed.toLowerCase().startsWith("r/") ? trimmed : `r/${trimmed}`;
}

function toAgeHours(timestamp: string, nowMs: number): number | null {
  if (!timestamp) {
    return null;
  }

  const parsedMs = Date.parse(timestamp);
  if (!Number.isFinite(parsedMs)) {
    return null;
  }

  const deltaMs = Math.max(0, nowMs - parsedMs);
  return Math.round((deltaMs / 3_600_000) * 10) / 10;
}

function buildStoryReason(cacheHitCount: number, ageHours: number | null): string {
  const popularityLabel =
    cacheHitCount >= 250 ? "Highly replayed" : cacheHitCount >= 75 ? "Frequently replayed" : "Recently replayed";
  const recencyLabel =
    ageHours === null ? "freshness unknown" : ageHours < 24 ? "new this day" : ageHours < 72 ? "new this week" : "still relevant";
  return `${popularityLabel} in the community and ${recencyLabel}.`;
}

function toFiniteNumber(value: number | null | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return 0;
  }
  return value;
}

function mapStoryRowToResponse(row: EpisodeHotStoryRow, rank: number, nowMs: number): HotStoryResponseItem {
  const cacheHitCount = Math.max(0, Math.trunc(toFiniteNumber(row.cache_hit_count)));
  const ageHours = toAgeHours(row.created_at, nowMs);
  const recencyBoost =
    ageHours === null
      ? 0
      : Math.max(0, 100 - Math.min(100, (ageHours / RECENCY_DECAY_HOURS) * 100));
  const trendScore = Math.round((cacheHitCount * 0.7 + recencyBoost * 0.3) * 10) / 10;

  return {
    rank,
    title: row.title,
    subreddit: normalizeSubreddit(row.subreddit),
    reason: buildStoryReason(cacheHitCount, ageHours),
    cacheHitCount,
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
    generationModel: row.generation_model,
    generationPromptVersion: row.generation_prompt_version,
  };
}

function mapHotStoriesResponse(rows: EpisodeHotStoryRow[], nowMs: number): HotStoriesResponsePayload {
  const picks = rows.map((row, index) => mapStoryRowToResponse(row, index + 1, nowMs));
  return {
    fetchedAt: new Date(nowMs).toISOString(),
    totalStories: picks.length,
    picks,
  };
}

initSentry();

serveWithSentry("hot-stories-current", async (request) => {
  const corsResponse = handleCors(request);
  if (corsResponse) {
    return corsResponse;
  }

  const requestId = crypto.randomUUID();
  if (request.method !== "GET" && request.method !== "POST") {
    return problem({
      type: "urn:parsecast:problems:method-not-allowed",
      title: "Method Not Allowed",
      status: 405,
      detail: "Use GET or POST for this endpoint.",
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  const authContext = await requireAuthContext(request, requestId);
  if (authContext instanceof Response) {
    return authContext;
  }

  const storiesResult = await authContext.serviceClient
    .from("episodes")
    .select(
      "id, title, subreddit, reddit_url, reddit_url_hash, audio_url, audio_mime_type, duration_seconds, voice_id, source_post_id, source_author, generation_model, generation_prompt_version, storage_path, cache_hit_count, created_at"
    )
    .order("cache_hit_count", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(MAX_CANDIDATE_ROWS);

  if (storiesResult.error) {
    return problem({
      type: "urn:parsecast:problems:hot-stories-query-failed",
      title: "Hot stories query failed",
      status: 500,
      detail: storiesResult.error.message,
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  const rows = filterSeedFixtureEpisodes((storiesResult.data ?? []) as EpisodeHotStoryRow[]).slice(0, MAX_PICKS);
  const payload = mapHotStoriesResponse(rows, Date.now());

  return json(
    payload,
    200,
    {
      "x-parsecast-request-id": requestId,
    }
  );
});
