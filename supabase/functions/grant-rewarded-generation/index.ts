import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import type { AuthContext } from "../_shared/auth.ts";
import { requireAuthContext } from "../_shared/auth.ts";
import { handleCors, json, problem } from "../_shared/http.ts";
import {
  createRequestLogger,
  elapsedMs,
  errorToLog,
  sanitizeUrl,
} from "../_shared/log.ts";
import { initSentry, serveWithSentry } from "../_shared/sentry.ts";

interface GrantRewardedGenerationRequest {
  ad_impression_id?: unknown;
  adImpressionId?: unknown;
  ssv_token?: unknown;
  ssvToken?: unknown;
}

interface RewardedGrantInsertRow {
  id: string;
  user_id: string;
  ad_impression_id: string;
  granted_at: string;
  consumed: boolean;
}

interface GrantRewardedGenerationResponse {
  granted: boolean;
  already_granted: boolean;
  ad_impression_id: string;
  grant_id: string;
  granted_at: string;
}

const FUNCTION_NAME = "grant-rewarded-generation";
const AD_IMPRESSION_ID_PATTERN = /^[A-Za-z0-9._\-:]{8,200}$/;
const SSV_TOKEN_MIN_LENGTH = 12;
const SSV_TOKEN_MAX_LENGTH = 4096;

function readOptionalString(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function resolveAdImpressionId(payload: GrantRewardedGenerationRequest): string | null {
  const candidates = [
    readOptionalString(payload.ad_impression_id),
    readOptionalString(payload.adImpressionId),
  ];

  for (const candidate of candidates) {
    if (candidate) {
      return candidate;
    }
  }

  return null;
}

function resolveSsvToken(payload: GrantRewardedGenerationRequest, request: Request): string | null {
  const candidates = [
    readOptionalString(payload.ssv_token),
    readOptionalString(payload.ssvToken),
    readOptionalString(request.headers.get("x-admob-ssv-token")),
    readOptionalString(request.headers.get("x-parsecast-admob-ssv-token")),
  ];

  for (const candidate of candidates) {
    if (candidate) {
      return candidate;
    }
  }

  return null;
}

function validateAdImpressionId(adImpressionId: string): string | null {
  if (adImpressionId.length < 8 || adImpressionId.length > 200) {
    return "ad_impression_id must be between 8 and 200 characters.";
  }

  if (!AD_IMPRESSION_ID_PATTERN.test(adImpressionId)) {
    return "ad_impression_id contains unsupported characters.";
  }

  return null;
}

function validateSsvToken(ssvToken: string): string | null {
  if (ssvToken.length < SSV_TOKEN_MIN_LENGTH) {
    return "ssv_token is too short.";
  }

  if (ssvToken.length > SSV_TOKEN_MAX_LENGTH) {
    return "ssv_token is too long.";
  }

  return null;
}

async function verifyRewardServerSide(params: {
  authContext: AuthContext;
  adImpressionId: string;
  ssvToken: string;
  requestId: string;
  request: Request;
  logger: ReturnType<typeof createRequestLogger>;
}): Promise<true | Response> {
  const admobSsvSecret = Deno.env.get("ADMOB_SSV_SECRET")?.trim() ?? "";
  if (admobSsvSecret.length === 0) {
    return problem(
      {
        type: "urn:parsecast:problems:server-config",
        title: "Missing server configuration",
        status: 500,
        detail: "ADMOB_SSV_SECRET is not configured.",
        instance: `urn:parsecast:req:${params.requestId}`,
      },
      params.request
    );
  }

  const verificationUrl = Deno.env.get("ADMOB_SSV_VERIFY_URL")?.trim() ?? "";
  if (verificationUrl.length === 0) {
    if (params.ssvToken !== admobSsvSecret) {
      return problem(
        {
          type: "urn:parsecast:problems:reward-verification-failed",
          title: "Reward verification failed",
          status: 401,
          detail: "Invalid rewarded verification token.",
          instance: `urn:parsecast:req:${params.requestId}`,
        },
        params.request
      );
    }

    params.logger.info("reward-verification-shared-secret", {
      adImpressionId: params.adImpressionId,
    });
    return true;
  }

  let verificationEndpoint: URL;
  try {
    verificationEndpoint = new URL(verificationUrl);
  } catch {
    return problem(
      {
        type: "urn:parsecast:problems:server-config",
        title: "Invalid server configuration",
        status: 500,
        detail: "ADMOB_SSV_VERIFY_URL is not a valid URL.",
        instance: `urn:parsecast:req:${params.requestId}`,
      },
      params.request
    );
  }

  verificationEndpoint.searchParams.set("ad_impression_id", params.adImpressionId);
  verificationEndpoint.searchParams.set("ssv_token", params.ssvToken);

  const response = await fetch(verificationEndpoint.toString(), {
    method: "GET",
    headers: {
      "x-admob-ssv-secret": admobSsvSecret,
      "x-parsecast-user-id": params.authContext.userId,
      "x-parsecast-request-id": params.requestId,
    },
  }).catch((error: unknown) => {
    params.logger.error("reward-verification-network-error", {
      error: errorToLog(error),
      verifyUrl: sanitizeUrl(verificationEndpoint.toString()),
    });
    return null;
  });

  if (!response) {
    return problem(
      {
        type: "urn:parsecast:problems:reward-verification-failed",
        title: "Reward verification failed",
        status: 502,
        detail: "Could not reach rewarded verification provider.",
        instance: `urn:parsecast:req:${params.requestId}`,
      },
      params.request
    );
  }

  if (!response.ok) {
    params.logger.warn("reward-verification-rejected", {
      status: response.status,
      verifyUrl: sanitizeUrl(verificationEndpoint.toString()),
    });
    return problem(
      {
        type: "urn:parsecast:problems:reward-verification-failed",
        title: "Reward verification failed",
        status: 401,
        detail: "Rewarded ad verification provider rejected this impression.",
        instance: `urn:parsecast:req:${params.requestId}`,
      },
      params.request
    );
  }

  return true;
}

initSentry();

serveWithSentry(FUNCTION_NAME, async (request) => {
  const startedAt = performance.now();
  const requestId = crypto.randomUUID();
  const logger = createRequestLogger(FUNCTION_NAME, requestId);

  const corsResponse = handleCors(request);
  if (corsResponse) {
    return corsResponse;
  }

  if (request.method !== "POST") {
    return problem(
      {
        type: "urn:parsecast:problems:method-not-allowed",
        title: "Method Not Allowed",
        status: 405,
        detail: "Use POST for this endpoint.",
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  const authContext = await requireAuthContext(request, requestId);
  if (authContext instanceof Response) {
    return authContext;
  }

  if (authContext.isAnonymous) {
    return problem(
      {
        type: "urn:parsecast:problems:anonymous-not-supported",
        title: "Anonymous rewarded grants are not supported",
        status: 403,
        detail: "Sign in to claim rewarded generations.",
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  let payload: GrantRewardedGenerationRequest;
  try {
    payload = (await request.json()) as GrantRewardedGenerationRequest;
  } catch {
    return problem(
      {
        type: "urn:parsecast:problems:invalid-request",
        title: "Invalid request",
        status: 400,
        detail: "Request body must be valid JSON.",
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  const adImpressionId = resolveAdImpressionId(payload);
  if (!adImpressionId) {
    return problem(
      {
        type: "urn:parsecast:problems:invalid-request",
        title: "Invalid request",
        status: 400,
        detail: "ad_impression_id is required.",
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  const adImpressionValidationError = validateAdImpressionId(adImpressionId);
  if (adImpressionValidationError) {
    return problem(
      {
        type: "urn:parsecast:problems:invalid-request",
        title: "Invalid request",
        status: 400,
        detail: adImpressionValidationError,
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  const ssvToken = resolveSsvToken(payload, request);
  if (!ssvToken) {
    return problem(
      {
        type: "urn:parsecast:problems:invalid-request",
        title: "Invalid request",
        status: 400,
        detail: "ssv_token is required.",
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  const ssvTokenValidationError = validateSsvToken(ssvToken);
  if (ssvTokenValidationError) {
    return problem(
      {
        type: "urn:parsecast:problems:invalid-request",
        title: "Invalid request",
        status: 400,
        detail: ssvTokenValidationError,
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  const verificationResult = await verifyRewardServerSide({
    authContext,
    adImpressionId,
    ssvToken,
    requestId,
    request,
    logger,
  });
  if (verificationResult instanceof Response) {
    return verificationResult;
  }

  const insertPayload = {
    user_id: authContext.userId,
    ad_impression_id: adImpressionId,
    consumed: false,
  };

  const { data: insertedRows, error: insertError } = await authContext.serviceClient
    .from("rewarded_ad_grants")
    .upsert(insertPayload, {
      onConflict: "ad_impression_id",
      ignoreDuplicates: true,
    })
    .select("id, user_id, ad_impression_id, granted_at, consumed")
    .returns<Array<RewardedGrantInsertRow>>();

  if (insertError) {
    logger.error("reward-grant-insert-failed", {
      error: insertError.message,
      code: insertError.code ?? null,
      details: insertError.details ?? null,
      hint: insertError.hint ?? null,
      adImpressionId,
    });
    return problem(
      {
        type: "urn:parsecast:problems:reward-grant-insert-failed",
        title: "Rewarded grant could not be created",
        status: 500,
        detail: insertError.message,
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  const insertedRow = (insertedRows ?? [])[0] ?? null;
  if (insertedRow) {
    logger.info("reward-grant-created", {
      adImpressionId,
      grantId: insertedRow.id,
      durationMs: elapsedMs(startedAt),
    });
    const response: GrantRewardedGenerationResponse = {
      granted: true,
      already_granted: false,
      ad_impression_id: insertedRow.ad_impression_id,
      grant_id: insertedRow.id,
      granted_at: insertedRow.granted_at,
    };

    return json(
      response,
      200,
      {
        "x-parsecast-request-id": requestId,
      },
      request
    );
  }

  const { data: existingRow, error: existingError } = await authContext.serviceClient
    .from("rewarded_ad_grants")
    .select("id, user_id, ad_impression_id, granted_at, consumed")
    .eq("ad_impression_id", adImpressionId)
    .limit(1)
    .maybeSingle<RewardedGrantInsertRow>();

  if (existingError || !existingRow) {
    logger.error("reward-grant-existing-read-failed", {
      error: existingError?.message ?? "Missing row after upsert without insert.",
      adImpressionId,
    });
    return problem(
      {
        type: "urn:parsecast:problems:reward-grant-read-failed",
        title: "Rewarded grant lookup failed",
        status: 500,
        detail: existingError?.message ?? "Could not resolve rewarded grant row.",
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  if (existingRow.user_id !== authContext.userId) {
    logger.warn("reward-grant-ad-impression-already-claimed", {
      adImpressionId,
      existingUserId: existingRow.user_id,
      requestUserId: authContext.userId,
    });
    return problem(
      {
        type: "urn:parsecast:problems:reward-grant-conflict",
        title: "Rewarded grant conflict",
        status: 409,
        detail: "This ad impression has already been claimed.",
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  logger.info("reward-grant-already-exists", {
    adImpressionId,
    grantId: existingRow.id,
    durationMs: elapsedMs(startedAt),
  });

  const response: GrantRewardedGenerationResponse = {
    granted: false,
    already_granted: true,
    ad_impression_id: existingRow.ad_impression_id,
    grant_id: existingRow.id,
    granted_at: existingRow.granted_at,
  };

  return json(
    response,
    200,
    {
      "x-parsecast-request-id": requestId,
    },
    request
  );
});
