import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { requireAuthContext, type AuthContext } from "../_shared/auth.ts";
import { handleCors, json, problem } from "../_shared/http.ts";
import { createRequestLogger, elapsedMs, type RequestLogger } from "../_shared/log.ts";
import { initSentry, serveWithSentry } from "../_shared/sentry.ts";

type DeleteMode = "account" | "data";

interface DeleteAccountRequest {
  mode?: unknown;
  action?: unknown;
}

interface DataDeletionSummary {
  deletedPlaylists: number;
  deletedLibraryItems: number;
  deletedDownloads: number;
  deletedListeningSessions: number;
  cleanedProfile: boolean;
  cleanedUserQuota: boolean;
  softDeletedAuthUser: boolean;
}

interface DeleteAccountResponse {
  deleted: true;
  userId: string;
  deletedAt: string;
  mode: DeleteMode;
  cleanupSummary: DataDeletionSummary | null;
}

const FUNCTION_NAME = "delete-account";

function readOptionalString(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeDeleteMode(value: string): DeleteMode | null {
  const normalized = value.trim().toLowerCase();
  if (normalized === "account" || normalized === "delete-account") {
    return "account";
  }

  if (normalized === "data" || normalized === "delete-data") {
    return "data";
  }

  return null;
}

function isMissingRelationError(
  error: {
    message: string;
    code?: string | null;
  },
  relationName: string
): boolean {
  const normalizedRelation = relationName.trim().toLowerCase();
  const normalizedMessage = error.message.trim().toLowerCase();
  const mentionsRelation =
    normalizedMessage.includes(`'public.${normalizedRelation}'`) ||
    normalizedMessage.includes(`public.${normalizedRelation}`) ||
    normalizedMessage.includes(normalizedRelation);

  if (!mentionsRelation) {
    return false;
  }

  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    normalizedMessage.includes("could not find the table") ||
    normalizedMessage.includes("relation does not exist")
  );
}

async function readDeleteMode(request: Request, requestId: string, logger: RequestLogger): Promise<DeleteMode | Response> {
  const rawBody = await request.text();
  if (rawBody.trim().length === 0) {
    logger.info("delete-account.request.mode.defaulted", {
      mode: "account",
    });
    return "account";
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(rawBody);
  } catch {
    logger.warn("delete-account.request.invalid-json", {
      rawLength: rawBody.length,
    });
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

  if (!parsedBody || typeof parsedBody !== "object") {
    logger.warn("delete-account.request.invalid-body", {
      bodyType: typeof parsedBody,
    });
    return problem(
      {
        type: "urn:parsecast:problems:invalid-request",
        title: "Invalid request",
        status: 400,
        detail: "Request body must be a JSON object.",
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  const payload = parsedBody as DeleteAccountRequest;
  const modeRawValue = readOptionalString(payload.mode) ?? readOptionalString(payload.action);
  if (!modeRawValue) {
    return "account";
  }

  const mode = normalizeDeleteMode(modeRawValue);
  if (!mode) {
    logger.warn("delete-account.request.invalid-mode", {
      mode: modeRawValue,
    });
    return problem(
      {
        type: "urn:parsecast:problems:invalid-request",
        title: "Invalid request",
        status: 400,
        detail: "mode must be either 'account' or 'data'.",
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  return mode;
}

async function deleteUserData(
  authContext: AuthContext,
  logger: RequestLogger,
  requestId: string,
  request: Request
): Promise<DataDeletionSummary | Response> {
  const { data: deletedPlaylistRows, error: playlistDeleteError } = await authContext.serviceClient
    .from("playlists")
    .delete()
    .eq("user_id", authContext.userId)
    .select("id");
  if (playlistDeleteError) {
    logger.error("delete-account.delete-data.playlists.failed", {
      userId: authContext.userId,
      errorMessage: playlistDeleteError.message,
      errorCode: playlistDeleteError.code ?? null,
    });
    return problem(
      {
        type: "urn:parsecast:problems:delete-data-failed",
        title: "Data deletion failed",
        status: 500,
        detail: playlistDeleteError.message,
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  const deletedPlaylists = Array.isArray(deletedPlaylistRows) ? deletedPlaylistRows.length : 0;
  logger.info("delete-account.delete-data.playlists.deleted", {
    userId: authContext.userId,
    deletedPlaylists,
  });

  const { data: deletedLibraryRows, error: libraryDeleteError } = await authContext.serviceClient
    .from("user_library")
    .delete()
    .eq("user_id", authContext.userId)
    .select("episode_id");
  if (libraryDeleteError) {
    logger.error("delete-account.delete-data.library.failed", {
      userId: authContext.userId,
      errorMessage: libraryDeleteError.message,
      errorCode: libraryDeleteError.code ?? null,
    });
    return problem(
      {
        type: "urn:parsecast:problems:delete-data-failed",
        title: "Data deletion failed",
        status: 500,
        detail: libraryDeleteError.message,
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  const deletedLibraryItems = Array.isArray(deletedLibraryRows) ? deletedLibraryRows.length : 0;
  logger.info("delete-account.delete-data.library.deleted", {
    userId: authContext.userId,
    deletedLibraryItems,
  });

  const { data: deletedDownloadRows, error: downloadDeleteError } = await authContext.serviceClient
    .from("downloaded_episodes")
    .delete()
    .eq("user_id", authContext.userId)
    .select("id");
  if (downloadDeleteError) {
    logger.error("delete-account.delete-data.downloads.failed", {
      userId: authContext.userId,
      errorMessage: downloadDeleteError.message,
      errorCode: downloadDeleteError.code ?? null,
    });
    return problem(
      {
        type: "urn:parsecast:problems:delete-data-failed",
        title: "Data deletion failed",
        status: 500,
        detail: downloadDeleteError.message,
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  const deletedDownloads = Array.isArray(deletedDownloadRows) ? deletedDownloadRows.length : 0;
  logger.info("delete-account.delete-data.downloads.deleted", {
    userId: authContext.userId,
    deletedDownloads,
  });

  const { data: deletedListeningRows, error: listeningDeleteError } = await authContext.serviceClient
    .from("listening_sessions")
    .delete()
    .eq("user_id", authContext.userId)
    .select("id");
  let deletedListeningSessions = 0;
  if (listeningDeleteError) {
    if (isMissingRelationError(listeningDeleteError, "listening_sessions")) {
      logger.warn("delete-account.delete-data.listening.skipped-missing-table", {
        userId: authContext.userId,
        errorMessage: listeningDeleteError.message,
        errorCode: listeningDeleteError.code ?? null,
      });
    } else {
      logger.error("delete-account.delete-data.listening.failed", {
        userId: authContext.userId,
        errorMessage: listeningDeleteError.message,
        errorCode: listeningDeleteError.code ?? null,
      });
      return problem(
        {
          type: "urn:parsecast:problems:delete-data-failed",
          title: "Data deletion failed",
          status: 500,
          detail: listeningDeleteError.message,
          instance: `urn:parsecast:req:${requestId}`,
        },
        request
      );
    }
  } else {
    deletedListeningSessions = Array.isArray(deletedListeningRows) ? deletedListeningRows.length : 0;
    logger.info("delete-account.delete-data.listening.deleted", {
      userId: authContext.userId,
      deletedListeningSessions,
    });
  }

  const { data: updatedProfileRows, error: profileUpdateError } = await authContext.serviceClient
    .from("profiles")
    .update({
      role: "user",
      plan_tier: "free",
      library_item_count: 0,
      preferred_voice: null,
      preferred_playback_speed: 1,
      preferred_audio_quality: "standard",
    })
    .eq("id", authContext.userId)
    .select("id");
  if (profileUpdateError) {
    logger.error("delete-account.delete-data.profile.failed", {
      userId: authContext.userId,
      errorMessage: profileUpdateError.message,
      errorCode: profileUpdateError.code ?? null,
    });
    return problem(
      {
        type: "urn:parsecast:problems:delete-data-failed",
        title: "Data deletion failed",
        status: 500,
        detail: profileUpdateError.message,
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  const cleanedProfile = Array.isArray(updatedProfileRows) ? updatedProfileRows.length > 0 : false;
  logger.info("delete-account.delete-data.profile.cleaned", {
    userId: authContext.userId,
    cleanedProfile,
  });

  const { error: quotaDeleteError } = await authContext.serviceClient
    .from("user_quotas")
    .delete()
    .eq("user_id", authContext.userId);
  if (quotaDeleteError) {
    logger.error("delete-account.delete-data.user-quotas.failed", {
      userId: authContext.userId,
      errorMessage: quotaDeleteError.message,
      errorCode: quotaDeleteError.code ?? null,
    });
    return problem(
      {
        type: "urn:parsecast:problems:delete-data-failed",
        title: "Data deletion failed",
        status: 500,
        detail: quotaDeleteError.message,
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  logger.info("delete-account.delete-data.user-quotas.cleaned", {
    userId: authContext.userId,
  });

  const { error: softDeleteError } = await authContext.serviceClient.auth.admin.deleteUser(authContext.userId, true);
  if (softDeleteError) {
    logger.error("delete-account.delete-data.soft-delete.failed", {
      userId: authContext.userId,
      errorMessage: softDeleteError.message,
      errorCode: softDeleteError.code ?? null,
    });
    return problem(
      {
        type: "urn:parsecast:problems:delete-data-failed",
        title: "Data deletion failed",
        status: 500,
        detail: softDeleteError.message,
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  return {
    deletedPlaylists,
    deletedLibraryItems,
    deletedDownloads,
    deletedListeningSessions,
    cleanedProfile,
    cleanedUserQuota: true,
    softDeletedAuthUser: true,
  };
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
        title: "Authentication required",
        status: 403,
        detail: "Sign in to delete your account.",
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  const deleteMode = await readDeleteMode(request, requestId, logger);
  if (deleteMode instanceof Response) {
    return deleteMode;
  }

  logger.info("delete-account.request.received", {
    userId: authContext.userId,
    mode: deleteMode,
  });

  let cleanupSummary: DataDeletionSummary | null = null;
  if (deleteMode === "data") {
    const dataDeletionResult = await deleteUserData(authContext, logger, requestId, request);
    if (dataDeletionResult instanceof Response) {
      return dataDeletionResult;
    }
    cleanupSummary = dataDeletionResult;
  } else {
    const { error } = await authContext.serviceClient.auth.admin.deleteUser(authContext.userId, false);
    if (error) {
      logger.warn("delete-account.hard-delete.failed-soft-delete-fallback", {
        userId: authContext.userId,
        mode: deleteMode,
        errorMessage: error.message,
        errorCode: error.code ?? null,
      });

      const { error: softDeleteError } = await authContext.serviceClient.auth.admin.deleteUser(authContext.userId, true);
      if (softDeleteError) {
        logger.error("delete-account.failed", {
          userId: authContext.userId,
          mode: deleteMode,
          errorMessage: softDeleteError.message,
          errorCode: softDeleteError.code ?? null,
          durationMs: elapsedMs(startedAt),
        });
        return problem(
          {
            type: "urn:parsecast:problems:delete-account-failed",
            title: "Account deletion failed",
            status: 500,
            detail: softDeleteError.message,
            instance: `urn:parsecast:req:${requestId}`,
          },
          request
        );
      }

      logger.info("delete-account.soft-delete-fallback.succeeded", {
        userId: authContext.userId,
        mode: deleteMode,
      });
    }
  }

  const payload: DeleteAccountResponse = {
    deleted: true,
    userId: authContext.userId,
    deletedAt: new Date().toISOString(),
    mode: deleteMode,
    cleanupSummary,
  };

  logger.info("delete-account.success", {
    userId: authContext.userId,
    mode: deleteMode,
    cleanupSummary,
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
