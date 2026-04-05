import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { requireAuthContext } from "../_shared/auth.ts";
import { handleCors, json, problem } from "../_shared/http.ts";
import { createRequestLogger, elapsedMs } from "../_shared/log.ts";
import { initSentry, serveWithSentry } from "../_shared/sentry.ts";

interface DeleteAccountResponse {
  deleted: true;
  userId: string;
  deletedAt: string;
}

const FUNCTION_NAME = "delete-account";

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
        title: "Authentication required",
        status: 403,
        detail: "Sign in to delete your account.",
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  const { error } = await authContext.serviceClient.auth.admin.deleteUser(authContext.userId);
  if (error) {
    logger.error("delete-account.failed", {
      userId: authContext.userId,
      errorMessage: error.message,
      errorCode: error.code ?? null,
      durationMs: elapsedMs(startedAt),
    });
    return problem(
      {
        type: "urn:parsecast:problems:delete-account-failed",
        title: "Account deletion failed",
        status: 500,
        detail: error.message,
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  const payload: DeleteAccountResponse = {
    deleted: true,
    userId: authContext.userId,
    deletedAt: new Date().toISOString(),
  };

  logger.info("delete-account.success", {
    userId: authContext.userId,
    durationMs: elapsedMs(startedAt),
  });

  return json(
    payload,
    200,
    {
      "x-parsecast-request-id": requestId,
    },
    request
  );
});
