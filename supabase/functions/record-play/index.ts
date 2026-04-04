import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { requireAuthContext } from "../_shared/auth.ts";
import { handleCors, json, problem } from "../_shared/http.ts";
import { createRequestLogger, elapsedMs } from "../_shared/log.ts";
import { initSentry, serveWithSentry } from "../_shared/sentry.ts";

interface RecordPlayRequest {
  episode_id?: unknown;
  episodeId?: unknown;
  request_id?: unknown;
  requestId?: unknown;
}

interface EpisodePlayCountRow {
  id: string;
  play_count: number;
}

interface RecordPlayResponse {
  recorded: boolean;
  episodeId: string;
  playCount: number;
  recordedAt: string;
}

interface IdempotencyMarkerRow {
  key: string;
}

const FUNCTION_NAME = "record-play";
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_UPDATE_RETRIES = 6;
const RECORD_PLAY_REQUEST_PREFIX = "record-play:";

function resolveIdempotencyActor(authContext: { isAnonymous: boolean; anonymousDeviceId: string | null; userId: string }): {
  actorType: "user" | "anonymous";
  actorKey: string;
} {
  if (authContext.isAnonymous && authContext.anonymousDeviceId) {
    return {
      actorType: "anonymous",
      actorKey: authContext.anonymousDeviceId,
    };
  }

  return {
    actorType: "user",
    actorKey: authContext.userId,
  };
}

function readOptionalString(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function resolveEpisodeId(payload: RecordPlayRequest): string | null {
  return readOptionalString(payload.episode_id) ?? readOptionalString(payload.episodeId);
}

function resolveRequestId(payload: RecordPlayRequest): string | null {
  return readOptionalString(payload.request_id) ?? readOptionalString(payload.requestId);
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

  let payload: RecordPlayRequest;
  try {
    payload = (await request.json()) as RecordPlayRequest;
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

  const episodeId = resolveEpisodeId(payload);
  if (!episodeId) {
    return problem(
      {
        type: "urn:parsecast:problems:invalid-request",
        title: "Invalid request",
        status: 400,
        detail: "episode_id is required.",
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  if (!UUID_PATTERN.test(episodeId)) {
    return problem(
      {
        type: "urn:parsecast:problems:invalid-request",
        title: "Invalid request",
        status: 400,
        detail: "episode_id must be a valid UUID.",
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  const clientRequestId = resolveRequestId(payload);
  const idempotencyActor = resolveIdempotencyActor(authContext);
  const idempotencyMarkerKey = clientRequestId
    ? `${RECORD_PLAY_REQUEST_PREFIX}${idempotencyActor.actorType}:${idempotencyActor.actorKey}:${clientRequestId}`
    : null;
  let idempotencyMarkerCreated = false;
  let createdPlayCount: number | null = null;

  const releaseIdempotencyMarker = async (): Promise<void> => {
    if (!idempotencyMarkerCreated || !idempotencyMarkerKey) {
      return;
    }

    const { error: releaseError } = await authContext.serviceClient
      .from("remote_config")
      .delete()
      .eq("key", idempotencyMarkerKey);

    if (releaseError) {
      logger.warn("record-play-idempotency-release-failed", {
        key: idempotencyMarkerKey,
        errorMessage: releaseError.message,
        errorCode: releaseError.code ?? null,
      });
      return;
    }

    idempotencyMarkerCreated = false;
  };

  const respondWithReplayState = async (): Promise<Response> => {
    const { data: replayEpisode, error: replayReadError } = await authContext.serviceClient
      .from("episodes")
      .select("id, play_count")
      .eq("id", episodeId)
      .limit(1)
      .maybeSingle<EpisodePlayCountRow>();

    if (replayReadError) {
      return problem(
        {
          type: "urn:parsecast:problems:record-play-failed",
          title: "Play could not be recorded",
          status: 500,
          detail: replayReadError.message,
          instance: `urn:parsecast:req:${requestId}`,
        },
        request
      );
    }

    if (!replayEpisode) {
      return problem(
        {
          type: "urn:parsecast:problems:episode-not-found",
          title: "Episode not found",
          status: 404,
          detail: "No episode exists for the provided episode_id.",
          instance: `urn:parsecast:req:${requestId}`,
        },
        request
      );
    }

    const replayResponse: RecordPlayResponse = {
      recorded: false,
      episodeId,
      playCount: createdPlayCount ?? replayEpisode.play_count,
      recordedAt: new Date().toISOString(),
    };

    return json(
      replayResponse,
      200,
      {
        "x-parsecast-request-id": requestId,
      },
      request
    );
  };

  if (clientRequestId && idempotencyMarkerKey) {
    const nowIso = new Date().toISOString();
    const { data, error: idempotencyAcquireError } = await authContext.serviceClient
      .from("remote_config")
      .upsert(
        {
          key: idempotencyMarkerKey,
          value: {
            actorType: idempotencyActor.actorType,
            actorKey: idempotencyActor.actorKey,
            requestId: clientRequestId,
            recordedAt: nowIso,
          },
          is_public: false,
          description: "record-play idempotency marker",
          version: 1,
          effective_at: nowIso,
        },
        {
          onConflict: "key",
          ignoreDuplicates: true,
        }
      )
      .select("key")
      .maybeSingle<IdempotencyMarkerRow>();

    if (idempotencyAcquireError) {
      return problem(
        {
          type: "urn:parsecast:problems:record-play-idempotency-lookup-failed",
          title: "Play could not be recorded",
          status: 500,
          detail: idempotencyAcquireError.message,
          instance: `urn:parsecast:req:${requestId}`,
        },
        request
      );
    }

    if (!data) {
      return await respondWithReplayState();
    }

    idempotencyMarkerCreated = true;
  }

  for (let attempt = 0; attempt < MAX_UPDATE_RETRIES; attempt += 1) {
    const { data: currentEpisode, error: readError } = await authContext.serviceClient
      .from("episodes")
      .select("id, play_count")
      .eq("id", episodeId)
      .limit(1)
      .maybeSingle<EpisodePlayCountRow>();

    if (readError) {
      await releaseIdempotencyMarker();
      return problem(
        {
          type: "urn:parsecast:problems:record-play-failed",
          title: "Play could not be recorded",
          status: 500,
          detail: readError.message,
          instance: `urn:parsecast:req:${requestId}`,
        },
        request
      );
    }

    if (!currentEpisode) {
      await releaseIdempotencyMarker();
      return problem(
        {
          type: "urn:parsecast:problems:episode-not-found",
          title: "Episode not found",
          status: 404,
          detail: "No episode exists for the provided episode_id.",
          instance: `urn:parsecast:req:${requestId}`,
        },
        request
      );
    }

    const nextPlayCount = currentEpisode.play_count + 1;
    const { data: updatedEpisode, error: updateError } = await authContext.serviceClient
      .from("episodes")
      .update({
        play_count: nextPlayCount,
      })
      .eq("id", episodeId)
      .eq("play_count", currentEpisode.play_count)
      .select("id, play_count")
      .limit(1)
      .maybeSingle<EpisodePlayCountRow>();

    if (updateError) {
      await releaseIdempotencyMarker();
      return problem(
        {
          type: "urn:parsecast:problems:record-play-failed",
          title: "Play could not be recorded",
          status: 500,
          detail: updateError.message,
          instance: `urn:parsecast:req:${requestId}`,
        },
        request
      );
    }

    if (!updatedEpisode) {
      logger.info("record-play-conflict-retry", {
        attempt,
        episodeId,
      });
      continue;
    }

    createdPlayCount = updatedEpisode.play_count;

    logger.info("play-recorded", {
      episodeId,
      playCount: updatedEpisode.play_count,
      attempt,
      durationMs: elapsedMs(startedAt),
    });

    const response: RecordPlayResponse = {
      recorded: true,
      episodeId: updatedEpisode.id,
      playCount: updatedEpisode.play_count,
      recordedAt: new Date().toISOString(),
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

  await releaseIdempotencyMarker();

  if (clientRequestId) {
    return await respondWithReplayState();
  }

  return problem(
    {
      type: "urn:parsecast:problems:record-play-conflict",
      title: "Play could not be recorded",
      status: 409,
      detail: "Concurrent updates prevented recording play count. Retry this request.",
      instance: `urn:parsecast:req:${requestId}`,
    },
    request
  );
});
