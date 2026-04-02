import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { handleCors, problem } from "../_shared/http.ts";
import { initSentry, serveWithSentry } from "../_shared/sentry.ts";

initSentry();

serveWithSentry("sentry-test", async (request) => {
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
    });
  }

  throw new Error(`Sentry integration test failure (${requestId})`);
});
