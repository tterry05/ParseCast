import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { requireAdminContext } from "../_shared/auth.ts";
import { handleCors, json, problem } from "../_shared/http.ts";

interface CurationRunNowRequest {
  dryRun?: boolean;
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
      type: "https://threadcast.app/problems/curation-run-in-progress",
      title: "Curation run check failed",
      status: 500,
      detail: runningError.message,
      instance: `urn:threadcast:req:${requestId}`,
    });
  }

  if (running) {
    return problem({
      type: "https://threadcast.app/problems/curation-run-in-progress",
      title: "Curation run already in progress",
      status: 409,
      detail: "Wait for current run to finish before starting another.",
      instance: `urn:threadcast:req:${requestId}`,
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
      type: "https://threadcast.app/problems/curation-run-in-progress",
      title: "Curation run create failed",
      status: 500,
      detail: insertError?.message ?? "Could not create curation run.",
      instance: `urn:threadcast:req:${requestId}`,
    });
  }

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
    },
    200,
    {
      "x-threadcast-request-id": requestId,
    }
  );
});
