import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { requireAnonymousDeviceId, requireAuthContext } from "../_shared/auth.ts";
import { handleCors, json, problem } from "../_shared/http.ts";

type PlaybackAdEventName =
  | "preroll_requested"
  | "preroll_played"
  | "preroll_failed"
  | "content_playback_started";

interface PlaybackAdEventRequest {
  requestId?: string;
  eventName: PlaybackAdEventName;
  episodeId: string;
  adId?: string;
  reason?: string;
  elapsedMs?: number;
}

interface PlaybackAdEventResponse {
  requestId: string;
  accepted: boolean;
}

function parseOptionalString(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseEventName(value: unknown): PlaybackAdEventName | null {
  if (
    value === "preroll_requested" ||
    value === "preroll_played" ||
    value === "preroll_failed" ||
    value === "content_playback_started"
  ) {
    return value;
  }

  return null;
}

function parseElapsedMs(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return null;
  }

  const rounded = Math.round(value);
  return rounded >= 0 ? rounded : null;
}

function toCanonicalRequestId(value: unknown): string {
  return parseOptionalString(value) ?? crypto.randomUUID();
}

Deno.serve(async (request) => {
  const corsResponse = handleCors(request);
  if (corsResponse) {
    return corsResponse;
  }

  const requestId = crypto.randomUUID();
  if (request.method !== "POST") {
    return problem({
      type: "urn:parsecast:problems:method-not-allowed",
      title: "Method Not Allowed",
      status: 405,
      detail: "Use POST for this endpoint.",
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  const authContext = await requireAuthContext(request, requestId);
  if (authContext instanceof Response) {
    return authContext;
  }

  let payload: PlaybackAdEventRequest;
  try {
    payload = (await request.json()) as PlaybackAdEventRequest;
  } catch {
    return problem({
      type: "urn:parsecast:problems:invalid-request",
      title: "Invalid request",
      status: 400,
      detail: "Request body must be valid JSON.",
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  const eventName = parseEventName(payload.eventName);
  const episodeId = parseOptionalString(payload.episodeId);
  if (!eventName || !episodeId) {
    return problem({
      type: "urn:parsecast:problems:invalid-request",
      title: "Invalid request",
      status: 400,
      detail: "eventName and episodeId are required.",
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  const canonicalRequestId = toCanonicalRequestId(payload.requestId);
  const adId = parseOptionalString(payload.adId);
  const reason = parseOptionalString(payload.reason);
  const elapsedMs = parseElapsedMs(payload.elapsedMs);

  let actorType: "user" | "anonymous" = "user";
  let actorKey = authContext.userId;
  let anonymousDeviceId: string | null = null;

  if (authContext.isAnonymous) {
    const requiredAnonymousDeviceId = requireAnonymousDeviceId(authContext);
    if (requiredAnonymousDeviceId instanceof Response) {
      return requiredAnonymousDeviceId;
    }

    actorType = "anonymous";
    actorKey = requiredAnonymousDeviceId;
    anonymousDeviceId = requiredAnonymousDeviceId;
  }

  const insertPayload: Record<string, unknown> = {
    request_id: canonicalRequestId,
    event_name: eventName,
    episode_id: episodeId,
    actor_type: actorType,
    actor_key: actorKey,
    user_id: authContext.isAnonymous ? null : authContext.userId,
    anonymous_device_id: anonymousDeviceId,
    ad_id: adId,
    reason,
    elapsed_ms: elapsedMs,
  };

  const { error: insertError } = await authContext.serviceClient.from("playback_ad_events").upsert(insertPayload, {
    onConflict: "actor_type,actor_key,request_id,event_name",
    ignoreDuplicates: true,
  });

  if (insertError) {
    return problem({
      type: "urn:parsecast:problems:playback-ad-event-store-failed",
      title: "Playback ad event could not be recorded",
      status: 500,
      detail: insertError.message,
      instance: `urn:parsecast:req:${requestId}`,
    });
  }

  const response: PlaybackAdEventResponse = {
    requestId: canonicalRequestId,
    accepted: true,
  };

  return json(response, 200, {
    "x-parsecast-request-id": requestId,
  });
});
