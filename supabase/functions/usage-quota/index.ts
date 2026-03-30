import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { requireAnonymousDeviceId, requireAuthContext } from "../_shared/auth.ts";
import { handleCors, json, problem } from "../_shared/http.ts";

interface UsageQuotaResponse {
  charsUsedToday: number;
  baseCharLimit: number;
  adRewardChars: number;
  totalBudgetChars: number;
  remainingChars: number;
  resetAt: string;
}

interface GenerationCharQuotaRow {
  chars_used_today?: number;
  char_limit?: number;
  ad_reward_chars?: number;
  total_budget?: number;
  remaining?: number;
  reset_at?: string;
}

function normalizeQuotaRow(row: GenerationCharQuotaRow | null): UsageQuotaResponse | null {
  if (!row) {
    return null;
  }

  if (
    typeof row.chars_used_today !== "number" ||
    typeof row.char_limit !== "number" ||
    typeof row.ad_reward_chars !== "number" ||
    typeof row.total_budget !== "number" ||
    typeof row.remaining !== "number" ||
    typeof row.reset_at !== "string"
  ) {
    return null;
  }

  return {
    charsUsedToday: row.chars_used_today,
    baseCharLimit: row.char_limit,
    adRewardChars: row.ad_reward_chars,
    totalBudgetChars: row.total_budget,
    remainingChars: row.remaining,
    resetAt: row.reset_at,
  };
}

Deno.serve(async (request) => {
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

  if (authContext.isAnonymous) {
    const anonymousDeviceId = requireAnonymousDeviceId(authContext);
    if (anonymousDeviceId instanceof Response) {
      return anonymousDeviceId;
    }

    const { data: anonymousRows, error: anonymousError } = await authContext.serviceClient.rpc<GenerationCharQuotaRow>(
      "get_anonymous_generation_char_quota",
      {
        p_device_id: anonymousDeviceId,
      }
    );

    if (anonymousError || !anonymousRows) {
      return problem({
        type: "urn:parsecast:problems:anonymous-quota-query",
        title: "Anonymous quota query failed",
        status: 500,
        detail: anonymousError?.message ?? "Could not load anonymous usage quota.",
        instance: `urn:parsecast:req:${requestId}`,
      });
    }

    const normalized = normalizeQuotaRow(anonymousRows[0] ?? null);
    if (!normalized) {
      return problem({
        type: "urn:parsecast:problems:anonymous-quota-empty",
        title: "Anonymous quota unavailable",
        status: 500,
        detail: "Anonymous quota function returned no result.",
        instance: `urn:parsecast:req:${requestId}`,
      });
    }

    return json(normalized, 200, {
      "x-parsecast-request-id": requestId,
    });
  }

  const { data: rows, error } = await authContext.serviceClient.rpc<GenerationCharQuotaRow>(
    "get_generation_char_quota",
    {
      p_user_id: authContext.userId,
    }
  );

  if (error || !rows) {
    return problem({
      type: "urn:parsecast:problems:profile-query",
      title: "Profile query failed",
      status: 500,
      detail: error?.message ?? "Could not load generation quota.",
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  const normalized = normalizeQuotaRow(rows[0] ?? null);
  if (!normalized) {
    return problem({
      type: "urn:parsecast:problems:profile-query",
      title: "Profile query failed",
      status: 500,
      detail: "Generation quota function returned no result.",
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  return json(normalized, 200, {
    "x-parsecast-request-id": requestId,
  });
});
