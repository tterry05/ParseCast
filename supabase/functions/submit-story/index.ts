import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { handleCors, json, problem } from "../_shared/http.ts";
import { requireAuthContext } from "../_shared/auth.ts";

interface SubmitStoryRequest {
  inputText: string;
  inputType: "url" | "title" | "query" | "share" | "clipboard" | "surprise";
}

function normalizeRedditUrl(input: string): { canonicalUrl: string; hash: string } {
  const parsed = new URL(input.trim());
  const host = parsed.hostname.toLowerCase();
  if (!["reddit.com", "www.reddit.com", "old.reddit.com"].includes(host)) {
    throw new Error("Only reddit.com URLs are supported.");
  }

  const path = parsed.pathname.replace(/\/+/g, "/");
  const segments = path.split("/").filter(Boolean);
  if (segments.length < 4 || segments[0] !== "r" || segments[2] !== "comments") {
    throw new Error("Expected Reddit post path /r/{subreddit}/comments/{postId}/...");
  }

  const canonicalUrl = `https://www.reddit.com/${segments.join("/")}/`;
  return {
    canonicalUrl,
    hash: canonicalUrl,
  };
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (request) => {
  const corsResponse = handleCors(request);
  if (corsResponse) {
    return corsResponse;
  }

  const requestId = crypto.randomUUID();
  if (request.method !== "POST") {
    return problem({
      type: "https://threadcast.app/problems/method-not-allowed",
      title: "Method Not Allowed",
      status: 405,
      detail: "Use POST for this endpoint.",
      instance: `urn:threadcast:req:${requestId}`,
    });
  }

  const authContext = await requireAuthContext(request, requestId);
  if (authContext instanceof Response) {
    return authContext;
  }

  const payload = (await request.json()) as SubmitStoryRequest;
  if (!payload?.inputText || payload.inputText.trim().length === 0 || !payload.inputType) {
    return problem({
      type: "https://threadcast.app/problems/invalid-request",
      title: "Invalid request",
      status: 400,
      detail: "inputText and inputType are required.",
      instance: `urn:threadcast:req:${requestId}`,
    });
  }

  const inputText = payload.inputText.trim();
  let resolvedUrl: string | null = null;
  let resolvedHash: string | null = null;
  let status: "pending" | "resolved" | "generated" | "failed" = "pending";
  let notes: string | null = null;

  if (payload.inputType === "url" || payload.inputType === "share" || payload.inputType === "clipboard") {
    try {
      const normalized = normalizeRedditUrl(inputText);
      resolvedUrl = normalized.canonicalUrl;
      resolvedHash = await sha256Hex(normalized.hash);
      status = "resolved";
    } catch (error) {
      status = "failed";
      notes = error instanceof Error ? error.message : "Failed to normalize URL.";
    }
  } else {
    notes = "Non-URL input captured; resolve via search-story before generation.";
  }

  const { data, error } = await authContext.serviceClient
    .from("story_intake_requests")
    .insert({
      user_id: authContext.userId,
      input_text: inputText,
      input_type: payload.inputType,
      status,
      resolved_reddit_url: resolvedUrl,
      resolved_reddit_url_hash: resolvedHash,
      resolution_notes: notes,
    })
    .select("id, status, resolved_reddit_url, resolved_reddit_url_hash, resolution_notes")
    .single<{
      id: string;
      status: "pending" | "resolved" | "generated" | "failed";
      resolved_reddit_url: string | null;
      resolved_reddit_url_hash: string | null;
      resolution_notes: string | null;
    }>();

  if (error || !data) {
    return problem({
      type: "https://threadcast.app/problems/story-submit-failed",
      title: "Story intake submit failed",
      status: 500,
      detail: error?.message ?? "Unknown intake insert error.",
      instance: `urn:threadcast:req:${requestId}`,
    });
  }

  return json(
    {
      requestId: data.id,
      status: data.status,
      resolvedRedditUrl: data.resolved_reddit_url,
      resolvedRedditUrlHash: data.resolved_reddit_url_hash,
      notes: data.resolution_notes,
    },
    200,
    {
      "x-threadcast-request-id": requestId,
    }
  );
});
