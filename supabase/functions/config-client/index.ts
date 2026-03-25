import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { requireAuthContext } from "../_shared/auth.ts";
import { handleCors, json, problem } from "../_shared/http.ts";

interface RemoteConfigRow {
  key: string;
  value: unknown;
  version: number;
  updated_at: string;
}

interface FeatureFlagRow {
  key: string;
  enabled: boolean;
  updated_at: string;
}

Deno.serve(async (request) => {
  const corsResponse = handleCors(request);
  if (corsResponse) {
    return corsResponse;
  }

  const requestId = crypto.randomUUID();
  if (request.method !== "GET" && request.method !== "POST") {
    return problem({
      type: "https://threadcast.app/problems/method-not-allowed",
      title: "Method Not Allowed",
      status: 405,
      detail: "Use GET or POST for this endpoint.",
      instance: `urn:threadcast:req:${requestId}`,
    });
  }

  const authContext = await requireAuthContext(request, requestId);
  if (authContext instanceof Response) {
    return authContext;
  }

  const [configResult, flagsResult] = await Promise.all([
    authContext.serviceClient
      .from("remote_config")
      .select("key, value, version, updated_at")
      .eq("is_public", true)
      .order("key", { ascending: true }),
    authContext.serviceClient
      .from("feature_flags")
      .select("key, enabled, updated_at")
      .eq("is_public", true)
      .order("key", { ascending: true }),
  ]);

  if (configResult.error) {
    return problem({
      type: "https://threadcast.app/problems/config-query-failed",
      title: "Config query failed",
      status: 500,
      detail: configResult.error.message,
      instance: `urn:threadcast:req:${requestId}`,
    });
  }

  if (flagsResult.error) {
    return problem({
      type: "https://threadcast.app/problems/config-query-failed",
      title: "Config query failed",
      status: 500,
      detail: flagsResult.error.message,
      instance: `urn:threadcast:req:${requestId}`,
    });
  }

  const configRows = (configResult.data ?? []) as RemoteConfigRow[];
  const flagRows = (flagsResult.data ?? []) as FeatureFlagRow[];
  const mergedConfig = [
    ...configRows.map((row) => ({
      key: row.key,
      value: row.value,
    })),
    ...flagRows.map((row) => ({
      key: `feature:${row.key}`,
      value: row.enabled,
    })),
  ];

  const maxVersion = configRows.reduce((max, row) => (row.version > max ? row.version : max), 1);

  return json(
    {
      version: `v${maxVersion}`,
      fetchedAt: new Date().toISOString(),
      config: mergedConfig,
    },
    200,
    {
      "x-threadcast-request-id": requestId,
    }
  );
});
