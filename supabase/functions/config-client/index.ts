import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { requireAuthContext } from "../_shared/auth.ts";
import { buildConfigEntries, readConfigSnapshot } from "../_shared/config.ts";
import { initSentry, serveWithSentry } from "../_shared/sentry.ts";
import { handleCors, json, problem } from "../_shared/http.ts";

initSentry();

serveWithSentry("config-client", async (request) => {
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

  const configSnapshot = await readConfigSnapshot(authContext.serviceClient);
  if (configSnapshot.error) {
    return problem({
      type: "urn:parsecast:problems:config-query-failed",
      title: "Config query failed",
      status: 500,
      detail: configSnapshot.error,
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  const mergedConfig = configSnapshot.row ? buildConfigEntries(configSnapshot.row) : [];

  return json(
    {
      version: `v${configSnapshot.row?.version ?? 1}`,
      fetchedAt: new Date().toISOString(),
      config: mergedConfig,
    },
    200,
    {
      "x-parsecast-request-id": requestId,
    }
  );
});
