import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { requireAuthContext } from "../_shared/auth.ts";
import { handleCors, json, problem } from "../_shared/http.ts";
import { createRequestLogger, elapsedMs } from "../_shared/log.ts";
import { initSentry, serveWithSentry } from "../_shared/sentry.ts";

interface RecordPlayRequest {
  episode_id?: unknown;
  episodeId?: unknown;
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

const FUNCTION_NAME = "record-play";
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_UPDATE_RETRIES = 6;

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

  for (let attempt = 0; attempt < MAX_UPDATE_RETRIES; attempt += 1) {
    const { data: currentEpisode, error: readError } = await authContext.serviceClient
      .from("episodes")
      .select("id, play_count")
      .eq("id", episodeId)
      .limit(1)
      .maybeSingle<EpisodePlayCountRow>();

    if (readError) {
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
