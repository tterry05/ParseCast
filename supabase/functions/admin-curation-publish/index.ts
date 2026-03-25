import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { requireAdminContext } from "../_shared/auth.ts";
import { handleCors, json, problem } from "../_shared/http.ts";

interface PublishRequest {
  runId: string;
}

function weekStartUtc(date: Date): string {
  const day = date.getUTCDay();
  const offset = day === 0 ? 6 : day - 1;
  const monday = new Date(date);
  monday.setUTCDate(date.getUTCDate() - offset);
  monday.setUTCHours(0, 0, 0, 0);
  return monday.toISOString().slice(0, 10);
}

Deno.serve(async (request) => {
  const corsResponse = handleCors(request);
  if (corsResponse) {
    return corsResponse;
  }

  const requestId = crypto.randomUUID();
  if (request.method !== "POST") {
    return problem({
      type: "https://threadcast.app/problems/method-not-allowed",
      title: "Method Not Allowed",
      status: 405,
      detail: "Use POST for this endpoint.",
      instance: `urn:threadcast:req:${requestId}`,
    });
  }

  const context = await requireAdminContext(request, requestId);
  if (context instanceof Response) {
    return context;
  }

  const payload = (await request.json()) as PublishRequest;
  if (!payload?.runId || payload.runId.trim().length === 0) {
    return problem({
      type: "https://threadcast.app/problems/invalid-request",
      title: "Invalid request",
      status: 400,
      detail: "runId is required.",
      instance: `urn:threadcast:req:${requestId}`,
    });
  }

  const { data: candidates, error: candidateError } = await context.serviceClient
    .from("curation_candidates")
    .select("id, title, subreddit, reason")
    .eq("run_id", payload.runId)
    .order("score", { ascending: false })
    .limit(5);

  if (candidateError) {
    return problem({
      type: "https://threadcast.app/problems/curation-publish-failed",
      title: "Curation publish failed",
      status: 500,
      detail: candidateError.message,
      instance: `urn:threadcast:req:${requestId}`,
    });
  }

  const picks = (candidates ?? []).slice(0, 5);
  if (picks.length !== 5) {
    return problem({
      type: "https://threadcast.app/problems/curation-publish-failed",
      title: "Curation publish failed",
      status: 400,
      detail: "Exactly 5 candidates are required to publish weekly picks.",
      instance: `urn:threadcast:req:${requestId}`,
    });
  }

  const weekStartDate = weekStartUtc(new Date());
  const { data: collection, error: collectionError } = await context.serviceClient
    .from("weekly_collections")
    .upsert(
      {
        week_start_date: weekStartDate,
        status: "published",
        published_at: new Date().toISOString(),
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
      type: "https://threadcast.app/problems/curation-publish-failed",
      title: "Curation publish failed",
      status: 500,
      detail: collectionError?.message ?? "Could not upsert weekly collection.",
      instance: `urn:threadcast:req:${requestId}`,
    });
  }

  const pickRows = picks.map((pick, index) => ({
    collection_id: collection.id,
    rank: index + 1,
    candidate_id: pick.id,
    title: pick.title,
    subreddit: pick.subreddit ?? "r/unknown",
    reason: pick.reason ?? "Auto-curated pick",
  }));

  await context.serviceClient
    .from("weekly_collection_picks")
    .delete()
    .eq("collection_id", collection.id);

  const { error: insertPickError } = await context.serviceClient
    .from("weekly_collection_picks")
    .insert(pickRows);

  if (insertPickError) {
    return problem({
      type: "https://threadcast.app/problems/curation-publish-failed",
      title: "Curation publish failed",
      status: 500,
      detail: insertPickError.message,
      instance: `urn:threadcast:req:${requestId}`,
    });
  }

  await context.serviceClient.from("curation_runs").update({
    status: "completed",
    finished_at: new Date().toISOString(),
  }).eq("id", payload.runId);

  await context.serviceClient.from("admin_audit_log").insert({
    actor_user_id: context.userId,
    action: "admin-curation-publish",
    target: collection.id,
    details: {
      runId: payload.runId,
      weekStartDate,
    },
  });

  return json(
    {
      success: true,
      action: "admin-curation-publish",
      updatedAt: new Date().toISOString(),
    },
    200,
    {
      "x-threadcast-request-id": requestId,
    }
  );
});
