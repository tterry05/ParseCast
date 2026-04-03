import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { requireAdminContext } from "../_shared/auth.ts";
import { initSentry, serveWithSentry } from "../_shared/sentry.ts";
import { handleCors, json, problem } from "../_shared/http.ts";

interface ManualPickInput {
  rank: number;
  episodeId?: string | null;
  title?: string;
  subreddit?: string;
  reason?: string;
}

interface PublishRequest {
  runId: string;
  picks: ManualPickInput[];
}

interface EpisodeLookupRow {
  id: string;
  title: string;
  subreddit: string;
}

interface ResolvedPickRow {
  rank: number;
  episodeId: string | null;
  title: string;
  subreddit: string;
  reason: string;
}

function weekStartUtc(date: Date): string {
  const day = date.getUTCDay();
  const offset = day === 0 ? 6 : day - 1;
  const monday = new Date(date);
  monday.setUTCDate(date.getUTCDate() - offset);
  monday.setUTCHours(0, 0, 0, 0);
  return monday.toISOString().slice(0, 10);
}

function parsePublishPayload(rawPayload: unknown): PublishRequest | string {
  if (!rawPayload || typeof rawPayload !== "object") {
    return "Request body must be a JSON object.";
  }

  const payload = rawPayload as {
    runId?: unknown;
    picks?: unknown;
  };

  if (typeof payload.runId !== "string" || payload.runId.trim().length === 0) {
    return "runId is required.";
  }

  if (!Array.isArray(payload.picks)) {
    return "picks must be an array.";
  }

  return {
    runId: payload.runId.trim(),
    picks: payload.picks as ManualPickInput[],
  };
}

function validateManualPicksShape(picks: ManualPickInput[]): string | null {
  if (picks.length !== 5) {
    return "Exactly 5 picks are required.";
  }

  const rankSet = new Set<number>();
  for (const [index, pick] of picks.entries()) {
    if (!pick || typeof pick !== "object") {
      return `Pick ${index + 1} must be an object.`;
    }

    if (!Number.isInteger(pick.rank) || pick.rank < 1 || pick.rank > 5) {
      return `Pick ${index + 1} must include rank between 1 and 5.`;
    }

    if (rankSet.has(pick.rank)) {
      return `Duplicate rank ${pick.rank} found.`;
    }

    rankSet.add(pick.rank);
  }

  for (const rank of [1, 2, 3, 4, 5]) {
    if (!rankSet.has(rank)) {
      return "Ranks must include 1 through 5 exactly once.";
    }
  }

  return null;
}

initSentry();

serveWithSentry("admin-curation-publish", async (request) => {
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
    }, request);
  }

  const context = await requireAdminContext(request, requestId);
  if (context instanceof Response) {
    return context;
  }

  const rawPayload = await request.json().catch(() => null);
  const parsedPayload = parsePublishPayload(rawPayload);
  if (typeof parsedPayload === "string") {
    return problem({
      type: "urn:parsecast:problems:invalid-request",
      title: "Invalid request",
      status: 400,
      detail: parsedPayload,
      instance: `urn:parsecast:req:${requestId}`,
    }, request);
  }

  const shapeError = validateManualPicksShape(parsedPayload.picks);
  if (shapeError) {
    return problem({
      type: "urn:parsecast:problems:invalid-curation-picks",
      title: "Invalid manual picks",
      status: 400,
      detail: shapeError,
      instance: `urn:parsecast:req:${requestId}`,
    }, request);
  }

  const { data: runRecord, error: runLookupError } = await context.serviceClient
    .from("curation_runs")
    .select("id, status")
    .eq("id", parsedPayload.runId)
    .limit(1)
    .maybeSingle<{ id: string; status: string }>();

  if (runLookupError) {
    return problem({
      type: "urn:parsecast:problems:curation-publish-failed",
      title: "Curation publish failed",
      status: 500,
      detail: runLookupError.message,
      instance: `urn:parsecast:req:${requestId}`,
    }, request);
  }

  if (!runRecord) {
    return problem({
      type: "urn:parsecast:problems:curation-publish-failed",
      title: "Curation publish failed",
      status: 404,
      detail: "Curation run was not found.",
      instance: `urn:parsecast:req:${requestId}`,
    }, request);
  }

  const normalizedPicks = parsedPayload.picks.map((pick) => ({
    rank: pick.rank,
    episodeId: typeof pick.episodeId === "string" && pick.episodeId.trim().length > 0 ? pick.episodeId.trim() : null,
    title: typeof pick.title === "string" ? pick.title.trim() : "",
    subreddit: typeof pick.subreddit === "string" ? pick.subreddit.trim() : "",
    reason: typeof pick.reason === "string" ? pick.reason.trim() : "",
  }));

  const requestedEpisodeIds = normalizedPicks
    .map((pick) => pick.episodeId)
    .filter((value): value is string => Boolean(value));

  const episodeLookup = new Map<string, EpisodeLookupRow>();
  if (requestedEpisodeIds.length > 0) {
    const uniqueEpisodeIds = [...new Set(requestedEpisodeIds)];
    const { data: episodes, error: episodeLookupError } = await context.serviceClient
      .from("episodes")
      .select("id, title, subreddit")
      .in("id", uniqueEpisodeIds)
      .returns<Array<EpisodeLookupRow>>();

    if (episodeLookupError) {
      return problem({
        type: "urn:parsecast:problems:curation-publish-failed",
        title: "Curation publish failed",
        status: 500,
        detail: `Could not resolve episode metadata: ${episodeLookupError.message}`,
        instance: `urn:parsecast:req:${requestId}`,
      }, request);
    }

    for (const episode of episodes ?? []) {
      episodeLookup.set(episode.id, episode);
    }

    const unresolvedEpisodeId = uniqueEpisodeIds.find((episodeId) => !episodeLookup.has(episodeId));
    if (unresolvedEpisodeId) {
      return problem({
        type: "urn:parsecast:problems:invalid-curation-picks",
        title: "Invalid manual picks",
        status: 400,
        detail: `Episode not found for pick: ${unresolvedEpisodeId}.`,
        instance: `urn:parsecast:req:${requestId}`,
      }, request);
    }
  }

  const resolvedPicks: ResolvedPickRow[] = [];
  for (const pick of normalizedPicks.sort((a, b) => a.rank - b.rank)) {
    const episode = pick.episodeId ? episodeLookup.get(pick.episodeId) : null;

    const resolvedTitle = pick.title.length > 0 ? pick.title : episode?.title ?? "";
    const resolvedSubreddit = pick.subreddit.length > 0 ? pick.subreddit : episode?.subreddit ?? "";
    const resolvedReason = pick.reason;

    if (resolvedTitle.length === 0) {
      return problem({
        type: "urn:parsecast:problems:invalid-curation-picks",
        title: "Invalid manual picks",
        status: 400,
        detail: `Pick rank ${pick.rank} is missing title.`,
        instance: `urn:parsecast:req:${requestId}`,
      }, request);
    }

    if (resolvedSubreddit.length === 0) {
      return problem({
        type: "urn:parsecast:problems:invalid-curation-picks",
        title: "Invalid manual picks",
        status: 400,
        detail: `Pick rank ${pick.rank} is missing subreddit.`,
        instance: `urn:parsecast:req:${requestId}`,
      }, request);
    }

    if (resolvedReason.length === 0) {
      return problem({
        type: "urn:parsecast:problems:invalid-curation-picks",
        title: "Invalid manual picks",
        status: 400,
        detail: `Pick rank ${pick.rank} is missing reason.`,
        instance: `urn:parsecast:req:${requestId}`,
      }, request);
    }

    resolvedPicks.push({
      rank: pick.rank,
      episodeId: episode?.id ?? pick.episodeId,
      title: resolvedTitle,
      subreddit: resolvedSubreddit,
      reason: resolvedReason,
    });
  }

  const weekStartDate = weekStartUtc(new Date());
  const publishedAt = new Date().toISOString();
  const { data: collection, error: collectionError } = await context.serviceClient
    .from("weekly_collections")
    .upsert(
      {
        week_start_date: weekStartDate,
        status: "published",
        published_at: publishedAt,
        created_by: context.userId,
      },
      {
        onConflict: "week_start_date",
      }
    )
    .select("id")
    .single<{ id: string }>();

  if (collectionError || !collection) {
    return problem({
      type: "urn:parsecast:problems:curation-publish-failed",
      title: "Curation publish failed",
      status: 500,
      detail: collectionError?.message ?? "Could not upsert weekly collection.",
      instance: `urn:parsecast:req:${requestId}`,
    }, request);
  }

  const { error: deleteExistingError } = await context.serviceClient
    .from("weekly_collection_picks")
    .delete()
    .eq("collection_id", collection.id);

  if (deleteExistingError) {
    return problem({
      type: "urn:parsecast:problems:curation-publish-failed",
      title: "Curation publish failed",
      status: 500,
      detail: `Could not clear existing weekly picks: ${deleteExistingError.message}`,
      instance: `urn:parsecast:req:${requestId}`,
    }, request);
  }

  const { error: insertPickError } = await context.serviceClient.from("weekly_collection_picks").insert(
    resolvedPicks.map((pick) => ({
      collection_id: collection.id,
      rank: pick.rank,
      episode_id: pick.episodeId,
      candidate_id: null,
      title: pick.title,
      subreddit: pick.subreddit,
      reason: pick.reason,
    }))
  );

  if (insertPickError) {
    return problem({
      type: "urn:parsecast:problems:curation-publish-failed",
      title: "Curation publish failed",
      status: 500,
      detail: insertPickError.message,
      instance: `urn:parsecast:req:${requestId}`,
    }, request);
  }

  const { error: runUpdateError } = await context.serviceClient
    .from("curation_runs")
    .update({
      status: "completed",
      finished_at: publishedAt,
      diagnostics: {
        mode: "manual-curation",
        publicationPath: "manual-picks-only",
        weekStartDate,
        picksPublished: resolvedPicks.length,
      },
    })
    .eq("id", parsedPayload.runId);

  if (runUpdateError) {
    return problem({
      type: "urn:parsecast:problems:curation-publish-failed",
      title: "Curation publish failed",
      status: 500,
      detail: `Weekly picks were stored but run update failed: ${runUpdateError.message}`,
      instance: `urn:parsecast:req:${requestId}`,
    }, request);
  }

  await context.serviceClient.from("admin_audit_log").insert({
    actor_user_id: context.userId,
    action: "admin-curation-publish",
    target: collection.id,
    details: {
      runId: parsedPayload.runId,
      weekStartDate,
      publicationPath: "manual-picks-only",
      picks: resolvedPicks.map((pick) => ({
        rank: pick.rank,
        episodeId: pick.episodeId,
        title: pick.title,
        subreddit: pick.subreddit,
      })),
    },
  });

  return json(
    {
      success: true,
      action: "admin-curation-publish",
      updatedAt: new Date().toISOString(),
      runId: parsedPayload.runId,
    },
    200,
    {
      "x-parsecast-request-id": requestId,
    }
  );
});
