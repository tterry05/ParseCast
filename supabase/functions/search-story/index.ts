import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { getConfigValue } from "../_shared/config.ts";
import { requireAnonymousDeviceId, requireAuthContext } from "../_shared/auth.ts";
import { initSentry, serveWithSentry } from "../_shared/sentry.ts";
import { handleCors, json, problem } from "../_shared/http.ts";

interface SearchStoryRequest {
  mode?: "search" | "quota";
  query?: string;
  subreddit?: string;
  sort?: "best" | "hot";
  requestId?: string;
}

interface SearchCandidateRow {
  reddit_url: string;
  title: string;
  subreddit: string;
  source_post_id: string | null;
  id: string;
  audio_url: string;
  audio_mime_type: string;
  duration_seconds: number | null;
  voice_id: string;
  generation_model: string;
  generation_prompt_version: string;
  created_at: string;
}

interface SearchAbuseRow {
  allowed: boolean;
  blocked_until: string | null;
  denial_reason: string | null;
  observed_count: number;
  window_seconds: number;
  threshold: number;
}

interface SearchQuotaRow {
  allowed: boolean;
  used_today: number;
  daily_limit: number;
  remaining: number;
  reset_at: string;
  denial_reason: string | null;
}

interface SearchQuotaOnlyRow {
  used_today: number;
  daily_limit: number;
  remaining: number;
  reset_at: string;
}

interface SearchQuotaResponse {
  requestId: string;
  quota: {
    usedToday: number;
    dailyLimit: number;
    remaining: number;
    resetAt: string;
  };
}

interface SearchSortConfig {
  column: "created_at" | "cache_hit_count";
  ascending: boolean;
}

function normalizeSort(sort: SearchStoryRequest["sort"]): "best" | "hot" {
  return sort === "hot" ? "hot" : "best";
}

function normalizeSubreddit(value: string | undefined): string | null {
  if (!value) {
    return null;
  }

  const trimmed = value.trim().toLowerCase();
  if (trimmed.length === 0) {
    return null;
  }

  const stripped = trimmed.startsWith("r/") ? trimmed.slice(2) : trimmed;
  if (!/^[a-z0-9_]{2,32}$/i.test(stripped)) {
    return null;
  }

  return `r/${stripped}`;
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((part) => part.toString(16).padStart(2, "0")).join("");
}

function escapeIlike(value: string): string {
  return value.replace(/[%_]/g, "\\$&");
}

function mapSortConfig(sort: "best" | "hot"): SearchSortConfig {
  if (sort === "hot") {
    return {
      column: "cache_hit_count",
      ascending: false,
    };
  }

  return {
    column: "created_at",
    ascending: false,
  };
}

function toActorKey(isAnonymous: boolean, userId: string, anonymousDeviceId: string | null): string {
  if (isAnonymous) {
    if (!anonymousDeviceId) {
      throw new Error("Anonymous device identifier is required for anonymous search.");
    }
    return anonymousDeviceId;
  }
  return userId;
}

initSentry();

serveWithSentry("search-story", async (request) => {
  const corsResponse = handleCors(request);
  if (corsResponse) {
    return corsResponse;
  }

  const requestId = crypto.randomUUID();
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

  let payload: SearchStoryRequest;
  try {
    payload = (await request.json()) as SearchStoryRequest;
  } catch {
    return problem({
      type: "urn:parsecast:problems:invalid-request",
      title: "Invalid request",
      status: 400,
      detail: "Request body must be valid JSON.",
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  const mode = payload.mode === "quota" ? "quota" : "search";
  const canonicalRequestId =
    payload.requestId && payload.requestId.trim().length > 0 ? payload.requestId.trim() : requestId;

  let anonymousDeviceId: string | null = null;
  if (authContext.isAnonymous) {
    const requiredAnonymousDeviceId = requireAnonymousDeviceId(authContext);
    if (requiredAnonymousDeviceId instanceof Response) {
      return requiredAnonymousDeviceId;
    }
    anonymousDeviceId = requiredAnonymousDeviceId;
  }

  const actorType = authContext.isAnonymous ? "anonymous" : "user";
  const actorKey = toActorKey(authContext.isAnonymous, authContext.userId, anonymousDeviceId);

  let planTier: "free" | "pro" = "free";
  if (!authContext.isAnonymous) {
    const { data: profile, error: profileError } = await authContext.serviceClient
      .from("profiles")
      .select("plan_tier")
      .eq("id", authContext.userId)
      .limit(1)
      .maybeSingle<{ plan_tier: "free" | "pro" }>();

    if (profileError) {
      return problem({
        type: "urn:parsecast:problems:profile-query",
        title: "Profile query failed",
        status: 500,
        detail: profileError.message,
        instance: `urn:parsecast:req:${requestId}`,
      });
    }

    if (profile?.plan_tier === "pro") {
      planTier = "pro";
    }
  }

  if (mode === "quota") {
    const quotaSnapshot = await authContext.serviceClient.rpc<SearchQuotaOnlyRow>("get_search_quota", {
      p_actor_type: actorType,
      p_actor_key: actorKey,
      p_plan_tier: planTier,
    });

    if (quotaSnapshot.error || !quotaSnapshot.data?.[0]) {
      return problem({
        type: "urn:parsecast:problems:search-quota-check-failed",
        title: "Search quota unavailable",
        status: 500,
        detail: quotaSnapshot.error?.message ?? "Could not read search quota.",
        instance: `urn:parsecast:req:${requestId}`,
      });
    }

    const quotaRow = quotaSnapshot.data[0];
    const response: SearchQuotaResponse = {
      requestId: canonicalRequestId,
      quota: {
        usedToday: quotaRow.used_today,
        dailyLimit: quotaRow.daily_limit,
        remaining: quotaRow.remaining,
        resetAt: quotaRow.reset_at,
      },
    };

    return json(response, 200, {
      "x-parsecast-request-id": requestId,
    });
  }

  const query = payload.query?.trim() ?? "";
  if (query.length < 3) {
    return problem({
      type: "urn:parsecast:problems:invalid-request",
      title: "Invalid request",
      status: 400,
      detail: "query must be at least 3 characters.",
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  const normalizedSubreddit = normalizeSubreddit(payload.subreddit);
  if (payload.subreddit && !normalizedSubreddit) {
    return problem({
      type: "urn:parsecast:problems:invalid-request",
      title: "Invalid subreddit",
      status: 400,
      detail: "subreddit must match r/{name} with 2-32 alphanumeric or underscore chars.",
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  const sort = normalizeSort(payload.sort);

  const abuseResult = await authContext.serviceClient.rpc<SearchAbuseRow>("check_search_abuse", {
    p_actor_type: actorType,
    p_actor_key: actorKey,
    p_request_id: canonicalRequestId,
  });

  if (abuseResult.error || !abuseResult.data?.[0]) {
    return problem({
      type: "urn:parsecast:problems:search-abuse-check-failed",
      title: "Search abuse check failed",
      status: 500,
      detail: abuseResult.error?.message ?? "Could not validate abuse protections.",
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  const abuse = abuseResult.data[0];
  if (!abuse.allowed) {
    const blockedUntil = abuse.blocked_until ?? new Date(Date.now() + 60_000).toISOString();
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((new Date(blockedUntil).getTime() - Date.now()) / 1000)
    );
    return problem({
      type: "urn:parsecast:problems:search-abuse-cooldown",
      title: "Search temporarily blocked",
      status: 429,
      detail: `Too many searches in a short window (${abuse.observed_count}/${abuse.threshold} in ${abuse.window_seconds}s).`,
      instance: `urn:parsecast:req:${requestId}`,
      retryAfterSeconds,
      code: abuse.denial_reason ?? "search-abuse-cooldown",
      limitKind: "abuse",
      blockedUntil,
    });
  }

  const queryHash = await sha256Hex(
    `${query.toLowerCase()}|${normalizedSubreddit ?? ""}|${sort}|${actorType}|${actorKey}`
  );

  const quotaReservation = await authContext.serviceClient.rpc<SearchQuotaRow>("reserve_search_quota", {
    p_actor_type: actorType,
    p_actor_key: actorKey,
    p_plan_tier: planTier,
    p_request_id: canonicalRequestId,
    p_query_hash: queryHash,
    p_subreddit: normalizedSubreddit,
    p_sort_mode: sort,
  });

  if (quotaReservation.error || !quotaReservation.data?.[0]) {
    return problem({
      type: "urn:parsecast:problems:search-quota-check-failed",
      title: "Search quota check failed",
      status: 500,
      detail: quotaReservation.error?.message ?? "Could not reserve search quota.",
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  const reservedQuota = quotaReservation.data[0];
  if (!reservedQuota.allowed) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((new Date(reservedQuota.reset_at).getTime() - Date.now()) / 1000)
    );
    return problem({
      type: "urn:parsecast:problems:search-quota-reached",
      title: "Daily search limit reached",
      status: 429,
      detail: `Daily search limit reached (${reservedQuota.daily_limit}).`,
      instance: `urn:parsecast:req:${requestId}`,
      retryAfterSeconds,
      code: reservedQuota.denial_reason ?? "search-quota-reached",
      limitKind: "quota",
      resetAt: reservedQuota.reset_at,
    });
  }

  const resultLimit = await getConfigValue<number>(authContext.serviceClient, "search_results_limit", 20);
  const boundedResultLimit = Math.min(Math.max(5, resultLimit), 30);
  const retryMax = Math.min(Math.max(await getConfigValue<number>(authContext.serviceClient, "search_query_retry_max", 1), 0), 2);
  const retryDelayMs = Math.min(
    Math.max(await getConfigValue<number>(authContext.serviceClient, "search_query_retry_delay_ms", 120), 50),
    1000
  );

  const escapedQuery = escapeIlike(query);
  const sortConfig = mapSortConfig(sort);

  let data: SearchCandidateRow[] | null = null;
  let lastErrorMessage: string | null = null;
  for (let attempt = 0; attempt <= retryMax; attempt += 1) {
    let dbQuery = authContext.serviceClient
      .from("episodes")
      .select(
        "reddit_url, title, subreddit, source_post_id, id, audio_url, audio_mime_type, duration_seconds, voice_id, generation_model, generation_prompt_version, created_at"
      )
      .ilike("title", `%${escapedQuery}%`)
      .order(sortConfig.column, { ascending: sortConfig.ascending, nullsFirst: false })
      .order("created_at", { ascending: false })
      .limit(boundedResultLimit);

    if (normalizedSubreddit) {
      dbQuery = dbQuery.eq("subreddit", normalizedSubreddit);
    }

    const { data: currentData, error } = await dbQuery;
    if (!error) {
      data = currentData;
      lastErrorMessage = null;
      break;
    }

    lastErrorMessage = error.message;
    if (attempt < retryMax) {
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
    }
  }

  if (lastErrorMessage) {
    return problem({
      type: "urn:parsecast:problems:story-search-failed",
      title: "Story search failed",
      status: 500,
      detail: lastErrorMessage,
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  const quotaSnapshot = await authContext.serviceClient.rpc<SearchQuotaOnlyRow>("get_search_quota", {
    p_actor_type: actorType,
    p_actor_key: actorKey,
    p_plan_tier: planTier,
  });

  const resolvedQuotaRow = quotaSnapshot.data?.[0];
  const quota = {
    usedToday: resolvedQuotaRow?.used_today ?? reservedQuota.used_today,
    dailyLimit: resolvedQuotaRow?.daily_limit ?? reservedQuota.daily_limit,
    remaining: resolvedQuotaRow?.remaining ?? reservedQuota.remaining,
    resetAt: resolvedQuotaRow?.reset_at ?? reservedQuota.reset_at,
  };

  return json(
    {
      requestId: canonicalRequestId,
      query,
      subreddit: normalizedSubreddit,
      sort,
      candidates: (data ?? []).map((row) => ({
        redditUrl: row.reddit_url,
        title: row.title,
        subreddit: row.subreddit,
        sourcePostId: row.source_post_id,
        cacheStatus: "hit",
        episode: {
          id: row.id,
          title: row.title,
          subreddit: row.subreddit,
          audioUrl: row.audio_url,
          audioMimeType: row.audio_mime_type,
          durationSeconds: row.duration_seconds,
          voiceId: row.voice_id,
          generationModel: row.generation_model,
          generationPromptVersion: row.generation_prompt_version,
          createdAt: row.created_at,
        },
      })),
      quota,
    },
    200,
    {
      "x-parsecast-request-id": requestId,
    }
  );
});
