import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { handleCors, json, problem } from "../_shared/http.ts";
import { requireAuthContext } from "../_shared/auth.ts";

interface HotStoryRow {
  week_start_date: string;
  rank: number;
  reason: string;
  subreddit: string;
  title: string;
  item_id: string;
  audio_url: string | null;
  duration_seconds: number | null;
  voice_id: string | null;
}

Deno.serve(async (request) => {
  const corsResponse = handleCors(request);
  if (corsResponse) {
    return corsResponse;
  }

  const requestId = crypto.randomUUID();
  if (request.method !== "GET" && request.method !== "POST") {
    return problem({
      type: "https://threadcast.app/problems/method-not-allowed",
      title: "Method Not Allowed",
      status: 405,
      detail: "Use GET or POST for this endpoint.",
      instance: `urn:threadcast:req:${requestId}`,
    });
  }

  const authContext = await requireAuthContext(request, requestId);
  if (authContext instanceof Response) {
    return authContext;
  }

  const { data, error } = await authContext.serviceClient
    .from("weekly_hot_stories_current")
    .select("*")
    .order("rank", { ascending: true });

  if (error) {
    return problem({
      type: "https://threadcast.app/problems/hot-stories-query-failed",
      title: "Hot stories query failed",
      status: 500,
      detail: error.message,
      instance: `urn:threadcast:req:${requestId}`,
    });
  }

  const rows = (data ?? []) as HotStoryRow[];
  return json(
    {
      weekStartDate: rows[0]?.week_start_date ?? null,
      picks: rows.map((row) => ({
        rank: row.rank,
        title: row.title,
        subreddit: row.subreddit,
        reason: row.reason,
        episodeId: row.item_id,
        audioUrl: row.audio_url,
        durationSeconds: row.duration_seconds,
        voiceId: row.voice_id,
      })),
    },
    200,
    {
      "x-threadcast-request-id": requestId,
    }
  );
});
