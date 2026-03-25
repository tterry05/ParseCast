import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { handleCors, json, problem } from "../_shared/http.ts";
import { getConfigValue } from "../_shared/config.ts";
import { requireAuthContext } from "../_shared/auth.ts";

interface GenerateAudioRequest {
  redditUrl: string;
  voiceId?: string;
  requestId?: string;
}

interface QuotaReservationResult {
  allowed: boolean;
  usedToday: number;
  dailyLimit: number;
  remaining: number;
  resetAt: string;
  denialReason: string | null;
  countedAsUsage: boolean;
}

interface EpisodeSuccessResponse {
  success: true;
  cache: "hit" | "miss";
  episode: {
    id: string;
    title: string;
    subreddit: string;
    audioUrl: string;
    durationSeconds: number | null;
    voiceId: string;
    generationModel: string;
    createdAt: string;
  };
  usage: {
    usedToday: number;
    dailyLimit: number;
    remaining: number;
    resetAt: string;
  };
  cachePolicy: {
    mode: "return_cached_any_voice" | "match_requested_voice" | "prefer_requested_voice_with_budget_guard";
    requestedVoiceId: string;
    selectedVoiceId: string;
    voiceOverriddenByCache: boolean;
  };
}

interface EpisodeRecord {
  id: string;
  reddit_url: string;
  reddit_url_hash: string;
  subreddit: string;
  title: string;
  source_post_id: string | null;
  source_author: string | null;
  audio_url: string;
  audio_mime_type: string;
  duration_seconds: number | null;
  voice_id: string;
  generation_model: string;
  generation_prompt_version: string;
  content_fingerprint: string | null;
  cache_hit_count: number;
  created_at: string;
}

const DEFAULT_GEMINI_TTS_MODEL = "gemini-2.5-flash-preview-tts";
const PROMPT_VERSION = "v1";
const DEFAULT_VOICE = "Puck";

function normalizeRedditUrl(input: string): { canonicalUrl: string; subreddit: string } {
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

  return {
    canonicalUrl: `https://www.reddit.com/${segments.join("/")}/`,
    subreddit: `r/${segments[1]}`,
  };
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function fetchRedditPost(
  canonicalUrl: string
): Promise<{ title: string; author: string | null; postId: string | null; body: string }> {
  const redditJsonUrl = `${canonicalUrl}.json`;
  const response = await fetch(redditJsonUrl, {
    headers: {
      "user-agent": "PostCastEdge/1.0",
    },
  });

  if (!response.ok) {
    throw new Error(`Reddit fetch failed (${response.status}).`);
  }

  const payload = (await response.json()) as unknown;
  const listing = Array.isArray(payload) ? payload[0] : null;
  const firstChild =
    listing && typeof listing === "object" && "data" in listing
      ? (listing as { data?: { children?: Array<{ data?: Record<string, unknown> }> } }).data?.children?.[0]
      : undefined;
  const post = firstChild?.data;

  const title = typeof post?.title === "string" ? post.title : "Untitled Reddit post";
  const selfText = typeof post?.selftext === "string" ? post.selftext : "";
  const author = typeof post?.author === "string" ? post.author : null;
  const postId = typeof post?.id === "string" ? post.id : null;
  const body = selfText.length > 0 ? selfText : title;

  return {
    title,
    author,
    postId,
    body,
  };
}

async function callGeminiAudio(
  geminiApiKey: string,
  inputText: string,
  voiceId: string,
  ttsModel: string
): Promise<{ mimeType: string; bytes: Uint8Array }> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${ttsModel}:generateContent?key=${geminiApiKey}`;

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
    },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            {
              text: `Rewrite and narrate this Reddit story in a podcast tone.\n\n${inputText}`,
            },
          ],
        },
      ],
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: voiceId,
            },
          },
        },
      },
    }),
  });

  if (!response.ok) {
    if (response.status === 429) {
      throw new Error("upstream-gemini-timeout");
    }
    throw new Error(`Gemini request failed (${response.status}).`);
  }

  const payload = await response.json();
  const part = payload?.candidates?.[0]?.content?.parts?.find((item: { inlineData?: { data?: string } }) =>
    Boolean(item.inlineData?.data)
  );

  const base64Audio = part?.inlineData?.data;
  const mimeType = part?.inlineData?.mimeType ?? "audio/wav";

  if (!base64Audio || typeof base64Audio !== "string") {
    throw new Error("Gemini did not return audio data.");
  }

  const binary = Uint8Array.from(atob(base64Audio), (char) => char.charCodeAt(0));
  return {
    mimeType,
    bytes: binary,
  };
}

function extensionForMimeType(mimeType: string): string {
  if (mimeType.includes("mpeg") || mimeType.includes("mp3")) {
    return "mp3";
  }
  if (mimeType.includes("wav")) {
    return "wav";
  }
  if (mimeType.includes("ogg")) {
    return "ogg";
  }
  return "wav";
}

Deno.serve(async (request) => {
  const corsResponse = handleCors(request);
  if (corsResponse) {
    return corsResponse;
  }

  const requestId = crypto.randomUUID();

  if (request.method !== "POST") {
    return problem({
      type: "https://postcast.app/problems/method-not-allowed",
      title: "Method Not Allowed",
      status: 405,
      detail: "Use POST for this endpoint.",
      instance: `urn:postcast:req:${requestId}`,
    });
  }

  const authContext = await requireAuthContext(request, requestId);
  if (authContext instanceof Response) {
    return authContext;
  }

  const geminiApiKey = Deno.env.get("GEMINI_API_KEY");
  if (!geminiApiKey) {
    return problem({
      type: "https://postcast.app/problems/server-config",
      title: "Missing server configuration",
      status: 500,
      detail: "GEMINI_API_KEY is missing.",
      instance: `urn:postcast:req:${requestId}`,
    });
  }

  const payload = (await request.json()) as GenerateAudioRequest;
  if (!payload?.redditUrl || typeof payload.redditUrl !== "string") {
    return problem({
      type: "https://postcast.app/problems/invalid-request",
      title: "Invalid request",
      status: 400,
      detail: "redditUrl is required.",
      instance: `urn:postcast:req:${requestId}`,
    });
  }

  const canonicalRequestId =
    payload.requestId && payload.requestId.trim().length > 0 ? payload.requestId.trim() : requestId;

  let normalized: { canonicalUrl: string; subreddit: string };
  try {
    normalized = normalizeRedditUrl(payload.redditUrl);
  } catch (error) {
    return problem({
      type: "https://postcast.app/problems/invalid-url",
      title: "Invalid reddit URL",
      status: 400,
      detail: error instanceof Error ? error.message : "Could not normalize reddit URL.",
      instance: `urn:postcast:req:${requestId}`,
    });
  }

  const redditUrlHash = await sha256Hex(normalized.canonicalUrl);

  const cacheMode = await getConfigValue<
    "return_cached_any_voice" | "match_requested_voice" | "prefer_requested_voice_with_budget_guard"
  >(authContext.serviceClient, "cache_precedence_mode", "return_cached_any_voice");
  const defaultVoice = await getConfigValue<string>(authContext.serviceClient, "default_voice_id", DEFAULT_VOICE);
  const voiceGenerationAllowedOnCacheHit = await getConfigValue<boolean>(
    authContext.serviceClient,
    "voice_generation_allowed_on_cache_hit",
    false
  );
  const voiceGenerationProOnly = await getConfigValue<boolean>(
    authContext.serviceClient,
    "voice_generation_pro_only",
    false
  );
  const configuredGeminiTtsModel = await getConfigValue<string>(
    authContext.serviceClient,
    "gemini_tts_model",
    DEFAULT_GEMINI_TTS_MODEL
  );
  const geminiTtsModel =
    typeof configuredGeminiTtsModel === "string" && configuredGeminiTtsModel.trim().length > 0
      ? configuredGeminiTtsModel.trim()
      : DEFAULT_GEMINI_TTS_MODEL;
  const premiumVoiceAllowlist = await getConfigValue<string[]>(
    authContext.serviceClient,
    "premium_voice_allowlist",
    ["Sage", "Aoede", "Charon", "Kore"]
  );

  const requestedVoiceId = payload.voiceId?.trim().length ? payload.voiceId.trim() : defaultVoice;

  const { data: profile, error: profileError } = await authContext.serviceClient
    .from("profiles")
    .select("id, role, plan_tier")
    .eq("id", authContext.userId)
    .limit(1)
    .maybeSingle<{ id: string; role: "user" | "admin" | "owner"; plan_tier: "free" | "pro" }>();

  if (profileError) {
    return problem({
      type: "https://postcast.app/problems/profile-query",
      title: "Profile query failed",
      status: 500,
      detail: profileError.message,
      instance: `urn:postcast:req:${requestId}`,
    });
  }

  if (!profile) {
    const { error: insertProfileError } = await authContext.serviceClient.from("profiles").insert({
      id: authContext.userId,
      role: "user",
      plan_tier: "free",
    });

    if (insertProfileError) {
      return problem({
        type: "https://postcast.app/problems/profile-create",
        title: "Profile create failed",
        status: 500,
        detail: insertProfileError.message,
        instance: `urn:postcast:req:${requestId}`,
      });
    }
  }

  const isPremiumVoice = premiumVoiceAllowlist.includes(requestedVoiceId);
  const activePlanTier = profile?.plan_tier ?? "free";
  if (voiceGenerationProOnly && isPremiumVoice && activePlanTier !== "pro") {
    return problem({
      type: "https://postcast.app/problems/voice-not-allowed",
      title: "Voice not allowed",
      status: 403,
      detail: "The selected voice requires a Pro entitlement.",
      instance: `urn:postcast:req:${requestId}`,
    });
  }

  const { data: cacheCandidates, error: cacheError } = await authContext.serviceClient
    .from("episodes")
    .select("*")
    .eq("reddit_url_hash", redditUrlHash)
    .order("created_at", { ascending: false })
    .returns<Array<EpisodeRecord>>();

  if (cacheError) {
    return problem({
      type: "https://postcast.app/problems/cache-query",
      title: "Cache query failed",
      status: 500,
      detail: cacheError.message,
      instance: `urn:postcast:req:${requestId}`,
    });
  }

  const anyCacheEpisode = cacheCandidates?.[0] ?? null;
  const requestedVoiceCacheEpisode = cacheCandidates?.find((row) => row.voice_id === requestedVoiceId) ?? null;

  let selectedCachedEpisode: (typeof anyCacheEpisode) | null = null;
  if (cacheMode === "return_cached_any_voice") {
    selectedCachedEpisode = anyCacheEpisode;
  } else if (cacheMode === "match_requested_voice") {
    selectedCachedEpisode = requestedVoiceCacheEpisode;
  } else {
    selectedCachedEpisode = requestedVoiceCacheEpisode ?? anyCacheEpisode;
  }

  const hasAnyCache = Boolean(anyCacheEpisode);
  const cacheHit = Boolean(selectedCachedEpisode);
  const selectedVoiceId = selectedCachedEpisode?.voice_id ?? requestedVoiceId;
  const voiceOverriddenByCache = cacheHit && selectedVoiceId !== requestedVoiceId;

  if (cacheMode === "prefer_requested_voice_with_budget_guard" && hasAnyCache && !cacheHit) {
    const allowBudgetGuardRegeneration = await getConfigValue<boolean>(
      authContext.serviceClient,
      "voice_generation_allowed_on_cache_hit",
      false
    );
    if (!allowBudgetGuardRegeneration) {
      return problem({
        type: "https://postcast.app/problems/cache-policy-denied-regenerate",
        title: "Cache policy denied regenerate",
        status: 409,
        detail: "Cache policy does not allow generating a new voice variant for cached content.",
        instance: `urn:postcast:req:${requestId}`,
      });
    }
  }

  const quotaReservation = await authContext.serviceClient.rpc<QuotaReservationResult>("reserve_generation_quota", {
    p_user_id: authContext.userId,
    p_request_id: canonicalRequestId,
    p_reddit_url_hash: redditUrlHash,
    p_is_cache_hit: hasAnyCache,
  });

  if (quotaReservation.error || !quotaReservation.data) {
    return problem({
      type: "https://postcast.app/problems/quota-check-failed",
      title: "Quota check failed",
      status: 500,
      detail: quotaReservation.error?.message ?? "Could not reserve generation quota.",
      instance: `urn:postcast:req:${requestId}`,
    });
  }

  const quota = quotaReservation.data[0];
  if (!quota) {
    return problem({
      type: "https://postcast.app/problems/quota-check-failed",
      title: "Quota check failed",
      status: 500,
      detail: "Quota function returned no result.",
      instance: `urn:postcast:req:${requestId}`,
    });
  }

  if (!quota.allowed) {
    const retryAfterSeconds = Math.max(1, Math.floor((new Date(quota.resetAt).getTime() - Date.now()) / 1000));
    return problem({
      type: "https://postcast.app/problems/quota-hard-cap-reached",
      title: "Daily generation limit reached",
      status: 429,
      detail: `Daily limit reached (${quota.dailyLimit}).`,
      instance: `urn:postcast:req:${requestId}`,
      retryAfterSeconds,
      code: quota.denialReason ?? "quota-hard-cap-reached",
    });
  }

  if (cacheHit && !voiceGenerationAllowedOnCacheHit) {
    await authContext.serviceClient
      .from("episodes")
      .update({ cache_hit_count: (selectedCachedEpisode?.cache_hit_count ?? 0) + 1 })
      .eq("id", selectedCachedEpisode?.id);

    await authContext.serviceClient.from("generation_events").insert({
      user_id: authContext.userId,
      request_id: canonicalRequestId,
      reddit_url_hash: redditUrlHash,
      cache_result: "hit",
      http_status: 200,
      latency_ms: 0,
      model_used: selectedCachedEpisode?.generation_model ?? geminiTtsModel,
    });

    const response: EpisodeSuccessResponse = {
      success: true,
      cache: "hit",
      episode: {
        id: selectedCachedEpisode?.id ?? "",
        title: selectedCachedEpisode?.title ?? "Unknown",
        subreddit: selectedCachedEpisode?.subreddit ?? normalized.subreddit,
        audioUrl: selectedCachedEpisode?.audio_url ?? "",
        durationSeconds: selectedCachedEpisode?.duration_seconds ?? null,
        voiceId: selectedCachedEpisode?.voice_id ?? requestedVoiceId,
        generationModel: selectedCachedEpisode?.generation_model ?? geminiTtsModel,
        createdAt: selectedCachedEpisode?.created_at ?? new Date().toISOString(),
      },
      usage: {
        usedToday: quota.usedToday,
        dailyLimit: quota.dailyLimit,
        remaining: quota.remaining,
        resetAt: quota.resetAt,
      },
      cachePolicy: {
        mode: cacheMode,
        requestedVoiceId,
        selectedVoiceId: selectedCachedEpisode?.voice_id ?? requestedVoiceId,
        voiceOverriddenByCache,
      },
    };

    return json(response, 200, {
      "x-postcast-request-id": requestId,
    });
  }

  const start = performance.now();

  let redditData: { title: string; author: string | null; postId: string | null; body: string };
  try {
    redditData = await fetchRedditPost(normalized.canonicalUrl);
  } catch (error) {
    return problem({
      type: "https://postcast.app/problems/upstream-reddit-unavailable",
      title: "Reddit fetch failed",
      status: 502,
      detail: error instanceof Error ? error.message : "Unknown reddit fetch error.",
      instance: `urn:postcast:req:${requestId}`,
    });
  }

  let audioData: { mimeType: string; bytes: Uint8Array };
  try {
    audioData = await callGeminiAudio(geminiApiKey, redditData.body, requestedVoiceId, geminiTtsModel);
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown Gemini error.";
    return problem({
      type:
        detail === "upstream-gemini-timeout"
          ? "https://postcast.app/problems/upstream-gemini-timeout"
          : "https://postcast.app/problems/gemini-generation",
      title: "Gemini generation failed",
      status: detail === "upstream-gemini-timeout" ? 504 : 500,
      detail,
      instance: `urn:postcast:req:${requestId}`,
    });
  }

  const extension = extensionForMimeType(audioData.mimeType);
  const path = `${redditUrlHash}-${requestedVoiceId.toLowerCase()}.${extension}`;

  const { error: uploadError } = await authContext.serviceClient.storage
    .from("audio_cache")
    .upload(path, audioData.bytes, {
      contentType: audioData.mimeType,
      upsert: true,
    });

  if (uploadError) {
    return problem({
      type: "https://postcast.app/problems/storage-upload",
      title: "Storage upload failed",
      status: 500,
      detail: uploadError.message,
      instance: `urn:postcast:req:${requestId}`,
    });
  }

  const { data: publicUrlData } = authContext.serviceClient.storage.from("audio_cache").getPublicUrl(path);

  const { data: insertedEpisode, error: insertEpisodeError } = await authContext.serviceClient
    .from("episodes")
    .insert({
      reddit_url: normalized.canonicalUrl,
      reddit_url_hash: redditUrlHash,
      subreddit: normalized.subreddit,
      title: redditData.title,
      source_post_id: redditData.postId,
      source_author: redditData.author,
      audio_url: publicUrlData.publicUrl,
      audio_mime_type: audioData.mimeType,
      duration_seconds: null,
      voice_id: requestedVoiceId,
      generation_model: geminiTtsModel,
      generation_prompt_version: PROMPT_VERSION,
      content_fingerprint: `${redditUrlHash}:${requestedVoiceId}`,
      cache_hit_count: 0,
    })
    .select("*")
    .single<EpisodeRecord>();

  if (insertEpisodeError || !insertedEpisode) {
    return problem({
      type: "https://postcast.app/problems/episode-insert",
      title: "Episode insert failed",
      status: 500,
      detail: insertEpisodeError?.message ?? "Unknown episode insert error.",
      instance: `urn:postcast:req:${requestId}`,
    });
  }

  await authContext.serviceClient.from("user_library").upsert({
    user_id: authContext.userId,
    episode_id: insertedEpisode.id,
  });

  if (activePlanTier === "free") {
    const interstitialFrequency = await getConfigValue<number>(authContext.serviceClient, "interstitial_frequency", 3);
    const { data: currentProfile } = await authContext.serviceClient
      .from("profiles")
      .select("interstitial_counter")
      .eq("id", authContext.userId)
      .limit(1)
      .maybeSingle<{ interstitial_counter: number }>();

    await authContext.serviceClient
      .from("profiles")
      .update({
        interstitial_counter: (currentProfile?.interstitial_counter ?? 0) + 1 >= interstitialFrequency
          ? 0
          : (currentProfile?.interstitial_counter ?? 0) + 1,
      })
      .eq("id", authContext.userId);
  }

  const latencyMs = Math.round(performance.now() - start);
  await authContext.serviceClient.from("generation_events").insert({
    user_id: authContext.userId,
    request_id: canonicalRequestId,
    reddit_url_hash: redditUrlHash,
    cache_result: "miss",
    http_status: 200,
    latency_ms: latencyMs,
    model_used: geminiTtsModel,
  });

  const response: EpisodeSuccessResponse = {
    success: true,
    cache: "miss",
    episode: {
      id: insertedEpisode.id,
      title: insertedEpisode.title,
      subreddit: insertedEpisode.subreddit,
      audioUrl: insertedEpisode.audio_url,
      durationSeconds: insertedEpisode.duration_seconds,
      voiceId: insertedEpisode.voice_id,
      generationModel: insertedEpisode.generation_model,
      createdAt: insertedEpisode.created_at,
    },
    usage: {
      usedToday: quota.usedToday,
      dailyLimit: quota.dailyLimit,
      remaining: quota.remaining,
      resetAt: quota.resetAt,
    },
    cachePolicy: {
      mode: cacheMode,
      requestedVoiceId,
      selectedVoiceId: requestedVoiceId,
      voiceOverriddenByCache: false,
    },
  };

  return json(response, 200, {
    "x-postcast-request-id": requestId,
  });
});
