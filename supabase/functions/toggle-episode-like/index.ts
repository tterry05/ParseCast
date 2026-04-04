import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { requireAuthContext } from "../_shared/auth.ts";
import { handleCors, json, problem } from "../_shared/http.ts";
import { createRequestLogger, elapsedMs } from "../_shared/log.ts";
import { initSentry, serveWithSentry } from "../_shared/sentry.ts";

interface ToggleEpisodeLikeRequest {
  episode_id?: unknown;
  episodeId?: unknown;
  like?: unknown;
}

interface EpisodeCounterRow {
  id: string;
  like_count: number;
}

interface EpisodeLikeRow {
  episode_id: string;
}

interface ToggleEpisodeLikeResponse {
  episodeId: string;
  liked: boolean;
  likeCount: number;
  changed: boolean;
  updatedAt: string;
}

const FUNCTION_NAME = "toggle-episode-like";
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_RETRIES = 6;

function readOptionalString(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function resolveEpisodeId(payload: ToggleEpisodeLikeRequest): string | null {
  return readOptionalString(payload.episode_id) ?? readOptionalString(payload.episodeId);
}

function parseDesiredLike(payload: ToggleEpisodeLikeRequest): boolean | null | "invalid" {
  if (typeof payload.like === "undefined") {
    return null;
  }

  if (typeof payload.like !== "boolean") {
    return "invalid";
  }

  return payload.like;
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
        detail: "Sign in to like episodes.",
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  let payload: ToggleEpisodeLikeRequest;
  try {
    payload = (await request.json()) as ToggleEpisodeLikeRequest;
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

  const desiredLike = parseDesiredLike(payload);
  if (desiredLike === "invalid") {
    return problem(
      {
        type: "urn:parsecast:problems:invalid-request",
        title: "Invalid request",
        status: 400,
        detail: "like must be a boolean when provided.",
        instance: `urn:parsecast:req:${requestId}`,
      },
      request
    );
  }

  if (desiredLike instanceof Response) {
    return desiredLike;
  }

  for (let attempt = 0; attempt < MAX_RETRIES; attempt += 1) {
    const { data: episodeRow, error: episodeReadError } = await authContext.serviceClient
      .from("episodes")
      .select("id, like_count")
      .eq("id", episodeId)
      .limit(1)
      .maybeSingle<EpisodeCounterRow>();

    if (episodeReadError) {
      return problem(
        {
          type: "urn:parsecast:problems:toggle-like-failed",
          title: "Like update failed",
          status: 500,
          detail: episodeReadError.message,
          instance: `urn:parsecast:req:${requestId}`,
        },
        request
      );
    }

    if (!episodeRow) {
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

    const { data: existingLikeRow, error: likeReadError } = await authContext.serviceClient
      .from("episode_likes")
      .select("episode_id")
      .eq("episode_id", episodeId)
      .eq("user_id", authContext.userId)
      .limit(1)
      .maybeSingle<EpisodeLikeRow>();

    if (likeReadError) {
      return problem(
        {
          type: "urn:parsecast:problems:toggle-like-failed",
          title: "Like update failed",
          status: 500,
          detail: likeReadError.message,
          instance: `urn:parsecast:req:${requestId}`,
        },
        request
      );
    }

    const currentlyLiked = Boolean(existingLikeRow);
    const targetLiked = desiredLike ?? !currentlyLiked;

    if (targetLiked === currentlyLiked) {
      const unchangedResponse: ToggleEpisodeLikeResponse = {
        episodeId,
        liked: currentlyLiked,
        likeCount: Math.max(0, episodeRow.like_count),
        changed: false,
        updatedAt: new Date().toISOString(),
      };

      return json(
        unchangedResponse,
        200,
        {
          "x-parsecast-request-id": requestId,
        },
        request
      );
    }

    if (targetLiked) {
      const { error: insertError } = await authContext.serviceClient.from("episode_likes").insert({
        episode_id: episodeId,
        user_id: authContext.userId,
      });

      if (insertError && insertError.code !== "23505") {
        return problem(
          {
            type: "urn:parsecast:problems:toggle-like-failed",
            title: "Like update failed",
            status: 500,
            detail: insertError.message,
            instance: `urn:parsecast:req:${requestId}`,
          },
          request
        );
      }
    } else {
      const { error: deleteError } = await authContext.serviceClient
        .from("episode_likes")
        .delete()
        .eq("episode_id", episodeId)
        .eq("user_id", authContext.userId);

      if (deleteError) {
        return problem(
          {
            type: "urn:parsecast:problems:toggle-like-failed",
            title: "Like update failed",
            status: 500,
            detail: deleteError.message,
            instance: `urn:parsecast:req:${requestId}`,
          },
          request
        );
      }
    }

    const { count: likeCount, error: countError } = await authContext.serviceClient
      .from("episode_likes")
      .select("episode_id", {
        count: "exact",
        head: true,
      })
      .eq("episode_id", episodeId);

    if (countError) {
      return problem(
        {
          type: "urn:parsecast:problems:toggle-like-failed",
          title: "Like update failed",
          status: 500,
          detail: countError.message,
          instance: `urn:parsecast:req:${requestId}`,
        },
        request
      );
    }

    const normalizedLikeCount = Math.max(0, likeCount ?? 0);
    const { data: updatedEpisode, error: updateError } = await authContext.serviceClient
      .from("episodes")
      .update({
        like_count: normalizedLikeCount,
      })
      .eq("id", episodeId)
      .select("id, like_count")
      .limit(1)
      .maybeSingle<EpisodeCounterRow>();

    if (updateError) {
      return problem(
        {
          type: "urn:parsecast:problems:toggle-like-failed",
          title: "Like update failed",
          status: 500,
          detail: updateError.message,
          instance: `urn:parsecast:req:${requestId}`,
        },
        request
      );
    }

    if (!updatedEpisode) {
      logger.info("toggle-like-retry", {
        episodeId,
        attempt,
      });
      continue;
    }

    const responsePayload: ToggleEpisodeLikeResponse = {
      episodeId: updatedEpisode.id,
      liked: targetLiked,
      likeCount: Math.max(0, updatedEpisode.like_count),
      changed: true,
      updatedAt: new Date().toISOString(),
    };

    logger.info("toggle-like-success", {
      episodeId,
      userId: authContext.userId,
      liked: targetLiked,
      likeCount: responsePayload.likeCount,
      attempt,
      durationMs: elapsedMs(startedAt),
    });

    return json(
      responsePayload,
      200,
      {
        "x-parsecast-request-id": requestId,
      },
      request
    );
  }

  return problem(
    {
      type: "urn:parsecast:problems:toggle-like-conflict",
      title: "Like update failed",
      status: 409,
      detail: "Concurrent updates prevented saving your like. Retry this request.",
      instance: `urn:parsecast:req:${requestId}`,
    },
    request
  );
});
