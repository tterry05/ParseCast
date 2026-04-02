import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { requireAuthContext } from "../_shared/auth.ts";
import { initSentry, serveWithSentry } from "../_shared/sentry.ts";
import { handleCors, json, problem } from "../_shared/http.ts";

interface RemoteConfigRow {
  key: string;
  value: unknown;
  version: number;
  updated_at: string;
}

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

  const configResult = await authContext.serviceClient
    .from("remote_config")
    .select("key, value, version, updated_at")
    .eq("is_public", true)
    .order("key", { ascending: true });

  if (configResult.error) {
    return problem({
      type: "urn:parsecast:problems:config-query-failed",
      title: "Config query failed",
      status: 500,
      detail: configResult.error.message,
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  const configRows = (configResult.data ?? []) as RemoteConfigRow[];
  const mergedConfig = configRows.map((row) => ({
    key: row.key,
    value: row.value,
  }));

  const maxVersion = configRows.reduce((max, row) => (row.version > max ? row.version : max), 1);

  return json(
    {
      version: `v${maxVersion}`,
      fetchedAt: new Date().toISOString(),
      config: mergedConfig,
    },
    200,
    {
      "x-parsecast-request-id": requestId,
    }
  );
});
