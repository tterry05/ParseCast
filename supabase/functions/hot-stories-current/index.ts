import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { requireAuthContext } from "../_shared/auth.ts";
import { handleCors, json, problem } from "../_shared/http.ts";

interface HotStoryRow {
  week_start_date: string | null;
  generated_at: string | null;
  published_at: string | null;
  rank: number | null;
  reason: string | null;
  subreddit: string | null;
  title: string | null;
  item_id: string | null;
  reddit_url: string | null;
  audio_url: string | null;
  duration_seconds: number | null;
  voice_id: string | null;
}

interface HotStoryRefreshStateRow {
  mode: "automatic" | "degraded";
  reason_code: string | null;
  reason_detail: string | null;
  mode_updated_at: string | null;
  last_successful_run_at: string | null;
}

interface RemoteConfigRow {
  key: string;
  value: unknown;
}

interface FeatureFlagRow {
  key: string;
  enabled: boolean;
}

const HOT_STORIES_REFRESH_HOURS_KEY = "hot_stories_refresh_hours";
const HOT_STORIES_STALE_AFTER_HOURS_KEY = "hot_stories_stale_after_hours";
const HOT_STORIES_ENABLED_FLAG_KEY = "hot_stories_enabled";
const HOT_STORIES_GR01_FLAG_KEY = "feature.gr_01.enabled";
const HOT_STORIES_GR11_FLAG_KEY = "feature.gr_11.enabled";

const DEFAULT_REFRESH_INTERVAL_HOURS = 72;
const DEFAULT_STALE_AFTER_HOURS = 96;

function parseBoundedInteger(value: unknown, fallback: number, min: number, max: number): number {
  const numericValue =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim().length > 0
        ? Number(value)
        : Number.NaN;

  if (!Number.isFinite(numericValue)) {
    return fallback;
  }

  const rounded = Math.trunc(numericValue);
  return Math.min(Math.max(rounded, min), max);
}

function normalizeMode(mode: string | null | undefined): "automatic" | "degraded" {
  return mode === "degraded" ? "degraded" : "automatic";
}

function toAgeHours(timestamp: string | null, nowMs: number): number | null {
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

Deno.serve(async (request) => {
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

  const [storiesResult, refreshStateResult, configResult, flagsResult] = await Promise.all([
    authContext.serviceClient
      .from("weekly_hot_stories_current")
      .select("*")
      .order("rank", { ascending: true }),
    authContext.serviceClient
      .from("hot_story_refresh_state")
      .select("mode, reason_code, reason_detail, mode_updated_at, last_successful_run_at")
      .eq("id", 1)
      .limit(1)
      .maybeSingle<HotStoryRefreshStateRow>(),
    authContext.serviceClient
      .from("remote_config")
      .select("key, value")
      .in("key", [HOT_STORIES_REFRESH_HOURS_KEY, HOT_STORIES_STALE_AFTER_HOURS_KEY]),
    authContext.serviceClient
      .from("feature_flags")
      .select("key, enabled")
      .in("key", [HOT_STORIES_ENABLED_FLAG_KEY, HOT_STORIES_GR01_FLAG_KEY, HOT_STORIES_GR11_FLAG_KEY]),
  ]);

  if (storiesResult.error) {
    return problem({
      type: "urn:parsecast:problems:hot-stories-query-failed",
      title: "Hot stories query failed",
      status: 500,
      detail: storiesResult.error.message,
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  if (refreshStateResult.error) {
    return problem({
      type: "urn:parsecast:problems:hot-stories-state-query-failed",
      title: "Hot stories state query failed",
      status: 500,
      detail: refreshStateResult.error.message,
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  if (configResult.error) {
    return problem({
      type: "urn:parsecast:problems:hot-stories-config-query-failed",
      title: "Hot stories config query failed",
      status: 500,
      detail: configResult.error.message,
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  if (flagsResult.error) {
    return problem({
      type: "urn:parsecast:problems:hot-stories-flags-query-failed",
      title: "Hot stories flags query failed",
      status: 500,
      detail: flagsResult.error.message,
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  const rows = (storiesResult.data ?? []) as HotStoryRow[];
  const refreshState = refreshStateResult.data ?? null;
  const configRows = (configResult.data ?? []) as RemoteConfigRow[];
  const featureFlagRows = (flagsResult.data ?? []) as FeatureFlagRow[];

  const configMap = new Map<string, unknown>();
  for (const row of configRows) {
    configMap.set(row.key, row.value);
  }

  const featureFlagMap = new Map<string, boolean>();
  for (const row of featureFlagRows) {
    featureFlagMap.set(row.key, row.enabled);
  }

  const refreshIntervalHours = parseBoundedInteger(
    configMap.get(HOT_STORIES_REFRESH_HOURS_KEY),
    DEFAULT_REFRESH_INTERVAL_HOURS,
    6,
    168
  );
  const staleAfterHours = parseBoundedInteger(
    configMap.get(HOT_STORIES_STALE_AFTER_HOURS_KEY),
    DEFAULT_STALE_AFTER_HOURS,
    6,
    336
  );

  const mode = normalizeMode(refreshState?.mode);
  const feedGeneratedAt =
    rows[0]?.generated_at ?? rows[0]?.published_at ?? refreshState?.last_successful_run_at ?? null;
  const feedAgeHours = toAgeHours(feedGeneratedAt, Date.now());
  const fallbackFeedAgeHours = mode === "degraded" ? feedAgeHours : null;
  const canAutoRefresh =
    (featureFlagMap.get(HOT_STORIES_ENABLED_FLAG_KEY) ?? false) &&
    (featureFlagMap.get(HOT_STORIES_GR01_FLAG_KEY) ?? false) &&
    (featureFlagMap.get(HOT_STORIES_GR11_FLAG_KEY) ?? false);

  const picks = rows.map((row, index) => ({
    rank: Number.isInteger(row.rank) ? row.rank : index + 1,
    title: row.title ?? "Untitled story",
    subreddit: row.subreddit ?? "r/unknown",
    reason: row.reason ?? "Selected for this week.",
    episodeId: row.item_id,
    audioUrl: row.audio_url,
    durationSeconds: row.duration_seconds,
    voiceId: row.voice_id,
    redditUrl: row.reddit_url,
  }));

  return json(
    {
      weekStartDate: rows[0]?.week_start_date ?? null,
      feedGeneratedAt,
      feedAgeHours,
      fallbackFeedAgeHours,
      mode,
      modeReasonCode: refreshState?.reason_code ?? null,
      modeReasonDetail: refreshState?.reason_detail ?? null,
      modeUpdatedAt: refreshState?.mode_updated_at ?? null,
      lastSuccessfulRunAt: refreshState?.last_successful_run_at ?? null,
      canAutoRefresh,
      refreshIntervalHours,
      staleAfterHours,
      isStale: typeof feedAgeHours === "number" ? feedAgeHours >= staleAfterHours : false,
      picks,
    },
    200,
    {
      "x-parsecast-request-id": requestId,
    }
  );
});
