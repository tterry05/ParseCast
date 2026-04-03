import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { requireAuthContext } from "../_shared/auth.ts";
import { initSentry, serveWithSentry } from "../_shared/sentry.ts";
import { handleCors, json, problem } from "../_shared/http.ts";

interface LockdownStatusResponse {
  isLocked: boolean;
  reason: string | null;
  effectiveAt: string | null;
  fetchedAt: string;
}

initSentry();

serveWithSentry("lockdown-status", async (request) => {
  const corsResponse = handleCors(request);
  if (corsResponse) {
    return corsResponse;
  }

  const requestId = crypto.randomUUID();
  if (request.method !== "GET") {
    return problem({
      type: "urn:parsecast:problems:method-not-allowed",
      title: "Method Not Allowed",
      status: 405,
      detail: "Use GET for this endpoint.",
      instance: `urn:parsecast:req:${requestId}`,
    }, request);
  }

  const context = await requireAuthContext(request, requestId);
  if (context instanceof Response) {
    return context;
  }

  const { data, error } = await context.client
    .from("admin_lockdown")
    .select("is_enabled, reason, updated_at")
    .eq("id", 1)
    .maybeSingle();

  if (error) {
    return problem({
      type: "urn:parsecast:problems:lockdown-query-failed",
      title: "Lockdown status check failed",
      status: 500,
      detail: error.message,
      instance: `urn:parsecast:req:${requestId}`,
    }, request);
  }

  const isLocked = data?.is_enabled ?? false;
  const reason = isLocked ? (data?.reason ?? null) : null;
  const effectiveAt = isLocked ? (data?.updated_at ?? null) : null;

  const response: LockdownStatusResponse = {
    isLocked,
    reason,
    effectiveAt,
    fetchedAt: new Date().toISOString(),
  };

  return json(response, 200, {
    "x-parsecast-request-id": requestId,
  });
});
