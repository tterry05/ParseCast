import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { requireAdminContext } from "../_shared/auth.ts";
import { initSentry, serveWithSentry } from "../_shared/sentry.ts";
import { handleCors, json, problem } from "../_shared/http.ts";

interface CurationRunNowRequest {
  dryRun?: boolean;
}

initSentry();

serveWithSentry("admin-curation-run-now", async (request) => {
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
      type: "urn:parsecast:problems:curation-run-in-progress",
      title: "Curation run check failed",
      status: 500,
      detail: runningError.message,
      instance: `urn:parsecast:req:${requestId}`,
    }, request);
  }

  if (running) {
    return problem({
      type: "urn:parsecast:problems:curation-run-in-progress",
      title: "Curation run already in progress",
      status: 409,
      detail: "Wait for current run to finish before starting another.",
      instance: `urn:parsecast:req:${requestId}`,
    }, request);
  }

  const startedAt = new Date().toISOString();
  const { data: run, error: insertError } = await context.serviceClient
    .from("curation_runs")
    .insert({
      status: dryRun ? "completed" : "running",
      dry_run: dryRun,
      started_at: startedAt,
      finished_at: dryRun ? startedAt : null,
      triggered_by: context.userId,
      diagnostics: {
        mode: dryRun ? "dry-run" : "manual-curation",
        publicationPath: "manual-picks-only",
        note: dryRun
          ? "Dry run completed without generating ranked candidates."
          : "Manual curation run created. Admin must provide explicit picks to publish.",
      },
    })
    .select("id")
    .single<{ id: string }>();

  if (insertError || !run) {
    return problem({
      type: "urn:parsecast:problems:curation-run-create-failed",
      title: "Curation run create failed",
      status: 500,
      detail: insertError?.message ?? "Could not create curation run.",
      instance: `urn:parsecast:req:${requestId}`,
    }, request);
  }

  await context.serviceClient.from("admin_audit_log").insert({
    actor_user_id: context.userId,
    action: "admin-curation-run-now",
    target: run.id,
    details: {
      dryRun,
      mode: "manual-curation",
      publicationPath: "manual-picks-only",
    },
  });

  return json(
    {
      success: true,
      action: "admin-curation-run-now",
      updatedAt: new Date().toISOString(),
      runId: run.id,
      candidateCount: 0,
    },
    200,
    {
      "x-parsecast-request-id": requestId,
    }
  );
});
