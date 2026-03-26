import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { requireAdminContext } from "../_shared/auth.ts";
import { handleCors, json, problem } from "../_shared/http.ts";

interface CurationRunNowRequest {
  dryRun?: boolean;
}

interface EpisodeSeedRow {
  id: string;
  reddit_url: string;
  reddit_url_hash: string;
  source_post_id: string | null;
  subreddit: string;
  title: string;
  cache_hit_count: number;
  created_at: string;
}

function computeCandidateScore(row: EpisodeSeedRow): number {
  const cacheWeight = Math.min(row.cache_hit_count, 500);
  const createdAt = Date.parse(row.created_at);
  const ageHours = Number.isNaN(createdAt) ? 168 : Math.max(0, (Date.now() - createdAt) / (1000 * 60 * 60));
  const freshnessScore = Math.max(0, 168 - ageHours);
  return cacheWeight * 5 + freshnessScore;
}

Deno.serve(async (request) => {
  const corsResponse = handleCors(request);
  if (corsResponse) {
    return corsResponse;
  }

  const requestId = crypto.randomUUID();
  if (request.method !== "POST") {
    return problem({
      type: "https://postcast.app/problems/method-not-allowed",
      title: "Method Not Allowed",
      status: 405,
      detail: "Use POST for this endpoint.",
      instance: `urn:postcast:req:${requestId}`,
    });
  }

  const context = await requireAdminContext(request, requestId);
  if (context instanceof Response) {
    return context;
  }

  const payload = (await request.json().catch(() => ({}))) as CurationRunNowRequest;
  const dryRun = Boolean(payload.dryRun);

  const { data: running, error: runningError } = await context.serviceClient
    .from("curation_runs")
    .select("id")
    .eq("status", "running")
    .limit(1)
    .maybeSingle<{ id: string }>();

  if (runningError) {
    return problem({
      type: "https://postcast.app/problems/curation-run-in-progress",
      title: "Curation run check failed",
      status: 500,
      detail: runningError.message,
      instance: `urn:postcast:req:${requestId}`,
    });
  }

  if (running) {
    return problem({
      type: "https://postcast.app/problems/curation-run-in-progress",
      title: "Curation run already in progress",
      status: 409,
      detail: "Wait for current run to finish before starting another.",
      instance: `urn:postcast:req:${requestId}`,
    });
  }

  const { data: run, error: insertError } = await context.serviceClient
    .from("curation_runs")
    .insert({
      status: "running",
      dry_run: dryRun,
      triggered_by: context.userId,
      diagnostics: {
        mode: dryRun ? "dry-run" : "execute",
      },
    })
    .select("id")
    .single<{ id: string }>();

  if (insertError || !run) {
    return problem({
      type: "https://postcast.app/problems/curation-run-in-progress",
      title: "Curation run create failed",
      status: 500,
      detail: insertError?.message ?? "Could not create curation run.",
      instance: `urn:postcast:req:${requestId}`,
    });
  }

  const { data: episodeSeeds, error: episodeSeedError } = await context.serviceClient
    .from("episodes")
    .select("id, reddit_url, reddit_url_hash, source_post_id, subreddit, title, cache_hit_count, created_at")
    .order("cache_hit_count", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(120)
    .returns<Array<EpisodeSeedRow>>();

  if (episodeSeedError) {
    await context.serviceClient
      .from("curation_runs")
      .update({
        status: "failed",
        finished_at: new Date().toISOString(),
        diagnostics: {
          mode: dryRun ? "dry-run" : "execute",
          seedQueryError: episodeSeedError.message,
        },
      })
      .eq("id", run.id);

    return problem({
      type: "https://postcast.app/problems/curation-run-in-progress",
      title: "Curation seed query failed",
      status: 500,
      detail: episodeSeedError.message,
      instance: `urn:postcast:req:${requestId}`,
    });
  }

  const uniqueByHash = new Map<string, EpisodeSeedRow>();
  for (const row of episodeSeeds ?? []) {
    if (!uniqueByHash.has(row.reddit_url_hash)) {
      uniqueByHash.set(row.reddit_url_hash, row);
    }
  }

  const rankedCandidates = [...uniqueByHash.values()]
    .map((row) => ({
      ...row,
      score: computeCandidateScore(row),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 25);

  if (!dryRun && rankedCandidates.length > 0) {
    const { error: insertCandidateError } = await context.serviceClient.from("curation_candidates").insert(
      rankedCandidates.map((candidate) => ({
        run_id: run.id,
        reddit_url: candidate.reddit_url,
        reddit_url_hash: candidate.reddit_url_hash,
        source_post_id: candidate.source_post_id,
        subreddit: candidate.subreddit,
        title: candidate.title,
        score: Number(candidate.score.toFixed(4)),
        reason:
          candidate.cache_hit_count > 0
            ? `High engagement signal (${candidate.cache_hit_count} cache hits).`
            : "Recent generated story candidate.",
      }))
    );

    if (insertCandidateError) {
      await context.serviceClient
        .from("curation_runs")
        .update({
          status: "failed",
          finished_at: new Date().toISOString(),
          diagnostics: {
            mode: "execute",
            candidateInsertError: insertCandidateError.message,
            candidateCountAttempted: rankedCandidates.length,
          },
        })
        .eq("id", run.id);

      return problem({
        type: "https://postcast.app/problems/curation-run-in-progress",
        title: "Curation candidate insert failed",
        status: 500,
        detail: insertCandidateError.message,
        instance: `urn:postcast:req:${requestId}`,
      });
    }
  }

  await context.serviceClient
    .from("curation_runs")
    .update({
      status: "completed",
      finished_at: new Date().toISOString(),
      diagnostics: {
        mode: dryRun ? "dry-run" : "execute",
        seedCount: episodeSeeds?.length ?? 0,
        candidateCount: rankedCandidates.length,
      },
    })
    .eq("id", run.id);

  await context.serviceClient.from("admin_audit_log").insert({
    actor_user_id: context.userId,
    action: "admin-curation-run-now",
    target: run.id,
    details: {
      dryRun,
    },
  });

  return json(
    {
      success: true,
      action: "admin-curation-run-now",
      updatedAt: new Date().toISOString(),
      runId: run.id,
      candidateCount: rankedCandidates.length,
    },
    200,
    {
      "x-postcast-request-id": requestId,
    }
  );
});
