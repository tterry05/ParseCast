import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { handleCors, json, problem } from "../_shared/http.ts";
import { requireAuthContext } from "../_shared/auth.ts";

interface SearchStoryRequest {
  query: string;
  subreddit?: string;
}

function escapeIlike(value: string): string {
  return value.replace(/[%_]/g, "\\$&");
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

  const payload = (await request.json()) as SearchStoryRequest;
  if (!payload?.query || payload.query.trim().length < 3) {
    return problem({
      type: "https://threadcast.app/problems/invalid-request",
      title: "Invalid request",
      status: 400,
      detail: "query must be at least 3 characters.",
      instance: `urn:threadcast:req:${requestId}`,
    });
  }

  const query = payload.query.trim();
  const escapedQuery = escapeIlike(query);
  const subredditFilter = payload.subreddit?.trim();

  let dbQuery = authContext.serviceClient
    .from("episodes")
    .select("reddit_url, title, subreddit, source_post_id")
    .ilike("title", `%${escapedQuery}%`)
    .order("created_at", { ascending: false })
    .limit(20);

  if (subredditFilter) {
    dbQuery = dbQuery.eq("subreddit", subredditFilter);
  }

  const { data, error } = await dbQuery;

  if (error) {
    return problem({
      type: "https://threadcast.app/problems/story-resolution-failed",
      title: "Story search failed",
      status: 500,
      detail: error.message,
      instance: `urn:threadcast:req:${requestId}`,
    });
  }

  return json(
    {
      query,
      candidates: (data ?? []).map((row) => ({
        redditUrl: row.reddit_url,
        title: row.title,
        subreddit: row.subreddit,
        sourcePostId: row.source_post_id,
      })),
    },
    200,
    {
      "x-threadcast-request-id": requestId,
    }
  );
});
