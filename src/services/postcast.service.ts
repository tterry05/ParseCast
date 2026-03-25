import type {
  AdminOperationResponse,
  ApiResult,
  ClientConfigResponse,
  Episode,
  EpisodeRow,
  GenerateAudioRequest,
  GenerateAudioSuccessResponse,
  HotStoriesResponse,
  ProblemDetails,
  ProfileRow,
  SearchStoryRequest,
  SearchStoryResponse,
  SubmitStoryRequest,
  SubmitStoryResponse,
  UsageQuotaResponse,
  UserProfile,
  VoiceId,
} from "@/src/types";
import { runtimeConfig } from "@/src/config/runtime";
import { supabase } from "@/src/services/supabase";
import { canonicalizeAndHashRedditUrl } from "@/src/utils";

function isProblemDetails(value: unknown): value is ProblemDetails {
  if (!value || typeof value !== "object") {
    return false;
  }

  const candidate = value as Partial<ProblemDetails>;
  return (
    typeof candidate.type === "string" &&
    typeof candidate.title === "string" &&
    typeof candidate.status === "number"
  );
}

function mapProblem(status: number, title: string, detail: string, type: string): ProblemDetails {
  return {
    status,
    title,
    detail,
    type,
  };
}

function extractProblemDetail(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") {
    return null;
  }

  const candidate = payload as Record<string, unknown>;
  const directKeys = ["detail", "message", "error", "msg"];

  for (const key of directKeys) {
    const value = candidate[key];
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  }

  const errors = candidate.errors;
  if (Array.isArray(errors)) {
    for (const item of errors) {
      if (typeof item === "string" && item.trim().length > 0) {
        return item.trim();
      }

      if (item && typeof item === "object") {
        const nested = item as Record<string, unknown>;
        const nestedMessage = nested.message;
        if (typeof nestedMessage === "string" && nestedMessage.trim().length > 0) {
          return nestedMessage.trim();
        }
      }
    }
  }

  return null;
}

async function mapFunctionError(error: unknown): Promise<ProblemDetails> {
  if (error && typeof error === "object" && "context" in error) {
    const context = (error as { context?: unknown }).context;
    if (context instanceof Response) {
      const responseStatus = context.status || 500;
      const responseTitle = context.statusText && context.statusText.trim().length > 0 ? context.statusText : "Request failed";

      try {
        const parsed = (await context.clone().json()) as unknown;
        if (isProblemDetails(parsed)) {
          return parsed;
        }

        const extractedDetail = extractProblemDetail(parsed);
        if (extractedDetail) {
          return mapProblem(
            responseStatus,
            responseTitle,
            extractedDetail,
            "https://postcast.app/problems/function-request-failed"
          );
        }
      } catch (parseError) {
        let textBody = "";
        try {
          textBody = (await context.clone().text()).trim();
        } catch {
          textBody = "";
        }

        const detail =
          parseError instanceof Error
            ? parseError.message
            : "The response body could not be parsed as JSON.";

        if (textBody.length > 0) {
          return mapProblem(
            responseStatus,
            responseTitle,
            textBody.slice(0, 300),
            "https://postcast.app/problems/function-request-failed"
          );
        }

        return mapProblem(
          responseStatus,
          responseTitle,
          `The edge function returned a non-JSON error response. ${detail}`,
          "https://postcast.app/problems/function-request-failed"
        );
      }

      return mapProblem(
        responseStatus,
        responseTitle,
        "The edge function returned an unexpected error payload.",
        "https://postcast.app/problems/function-request-failed"
      );
    }
  }

  const message =
    error && typeof error === "object" && "message" in error && typeof (error as { message: unknown }).message === "string"
      ? (error as { message: string }).message
      : "The edge function invocation failed.";

  return mapProblem(500, "Function request failed", message, "https://postcast.app/problems/function-request-failed");
}

export function mapEpisodeRow(row: EpisodeRow): Episode {
  return {
    id: row.id,
    redditUrl: row.reddit_url,
    redditUrlHash: row.reddit_url_hash,
    subreddit: row.subreddit,
    title: row.title,
    sourcePostId: row.source_post_id,
    sourceAuthor: row.source_author,
    audioUrl: row.audio_url,
    audioMimeType: row.audio_mime_type,
    durationSeconds: row.duration_seconds,
    voiceId: row.voice_id,
    generationModel: row.generation_model,
    generationPromptVersion: row.generation_prompt_version,
    createdAt: row.created_at,
  };
}

export function mapProfileRow(row: ProfileRow): UserProfile {
  const remaining = Math.max(0, row.daily_limit - row.daily_count);
  return {
    id: row.id,
    role: row.role === "owner" || row.role === "admin" ? row.role : "user",
    planTier: row.plan_tier,
    dailyCount: row.daily_count,
    dailyLimit: row.daily_limit,
    lastResetAt: row.last_reset_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    quota: {
      usedToday: row.daily_count,
      dailyLimit: row.daily_limit,
      remaining,
      resetAt: row.last_reset_at,
    },
    libraryItemCount: row.library_item_count,
    totalDownloadsBytes: row.total_downloads_bytes,
    preferredVoice: row.preferred_voice,
    preferredPlaybackSpeed: row.preferred_playback_speed ?? 1,
    preferredAudioQuality: row.preferred_audio_quality ?? "standard",
    downloadQuotaBytes: row.download_quota_bytes,
  };
}

export interface IAudioService {
  generateAudio(request: GenerateAudioRequest): Promise<ApiResult<GenerateAudioSuccessResponse>>;
  getUsageQuota(): Promise<ApiResult<UsageQuotaResponse>>;
  getClientConfig(): Promise<ApiResult<ClientConfigResponse>>;
  getHotStories(): Promise<ApiResult<HotStoriesResponse>>;
  searchStory(request: SearchStoryRequest): Promise<ApiResult<SearchStoryResponse>>;
  submitStory(request: SubmitStoryRequest): Promise<ApiResult<SubmitStoryResponse>>;
}

export class AudioService implements IAudioService {
  async generateAudio(request: GenerateAudioRequest): Promise<ApiResult<GenerateAudioSuccessResponse>> {
    if (!runtimeConfig.supabaseUrl || !runtimeConfig.supabaseAnonKey) {
      return {
        data: null,
        error: mapProblem(
          500,
          "Supabase client is not configured",
          "Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY.",
          "https://postcast.app/problems/client-config"
        ),
      };
    }

    const canonicalized = await canonicalizeAndHashRedditUrl(request.redditUrl);

    const { data: responseData, error } =
      await supabase.functions.invoke<GenerateAudioSuccessResponse>("generate-audio", {
        body: {
          redditUrl: canonicalized.normalized.canonicalUrl,
          voiceId: request.voiceId,
          requestId: request.requestId,
        },
      });

    if (error) {
      return {
        data: null,
        error: await mapFunctionError(error),
      };
    }

    if (!responseData) {
      return {
        data: null,
        error: mapProblem(
          500,
          "Generate request returned no data",
          "The edge function returned an empty payload.",
          "https://postcast.app/problems/empty-generate-response"
        ),
      };
    }

    return {
      data: responseData,
      error: null,
    };
  }

  async getUsageQuota(): Promise<ApiResult<UsageQuotaResponse>> {
    const { data, error } = await supabase.functions.invoke<UsageQuotaResponse>("usage-quota", {
      body: {},
    });

    if (error) {
      return {
        data: null,
        error: await mapFunctionError(error),
      };
    }

    if (!data) {
      return {
        data: null,
        error: mapProblem(
          500,
          "Usage quota unavailable",
          "The usage quota endpoint returned no data.",
          "https://postcast.app/problems/usage-quota-unavailable"
        ),
      };
    }

    return { data, error: null };
  }

  async getClientConfig(): Promise<ApiResult<ClientConfigResponse>> {
    const { data, error } = await supabase.functions.invoke<ClientConfigResponse>("config-client");

    if (error) {
      return {
        data: null,
        error: await mapFunctionError(error),
      };
    }

    if (!data) {
      return {
        data: null,
        error: mapProblem(
          500,
          "Client config unavailable",
          "The config endpoint returned no data.",
          "https://postcast.app/problems/config-unavailable"
        ),
      };
    }

    return { data, error: null };
  }

  async getHotStories(): Promise<ApiResult<HotStoriesResponse>> {
    const { data, error } = await supabase.functions.invoke<HotStoriesResponse>("hot-stories-current");

    if (error) {
      return {
        data: null,
        error: await mapFunctionError(error),
      };
    }

    if (!data) {
      return {
        data: null,
        error: mapProblem(
          500,
          "Hot stories unavailable",
          "The hot stories endpoint returned no data.",
          "https://postcast.app/problems/hot-stories-unavailable"
        ),
      };
    }

    return { data, error: null };
  }

  async searchStory(request: SearchStoryRequest): Promise<ApiResult<SearchStoryResponse>> {
    const { data, error } = await supabase.functions.invoke<SearchStoryResponse>("search-story", {
      body: request,
    });

    if (error) {
      return {
        data: null,
        error: await mapFunctionError(error),
      };
    }

    if (!data) {
      return {
        data: null,
        error: mapProblem(
          500,
          "Story search unavailable",
          "The search endpoint returned no data.",
          "https://postcast.app/problems/story-search-unavailable"
        ),
      };
    }

    return { data, error: null };
  }

  async submitStory(request: SubmitStoryRequest): Promise<ApiResult<SubmitStoryResponse>> {
    const { data, error } = await supabase.functions.invoke<SubmitStoryResponse>("submit-story", {
      body: request,
    });

    if (error) {
      return {
        data: null,
        error: await mapFunctionError(error),
      };
    }

    if (!data) {
      return {
        data: null,
        error: mapProblem(
          500,
          "Story submit unavailable",
          "The submit endpoint returned no data.",
          "https://postcast.app/problems/story-submit-unavailable"
        ),
      };
    }

    return { data, error: null };
  }

  async findCachedEpisode(redditUrl: string): Promise<Episode | null> {
    const canonicalized = await canonicalizeAndHashRedditUrl(redditUrl);

    const { data, error } = await supabase
      .from("episodes")
      .select("*")
      .eq("reddit_url_hash", canonicalized.hash.value)
      .limit(1)
      .maybeSingle<EpisodeRow>();

    if (error || !data) {
      return null;
    }

    return mapEpisodeRow(data);
  }
}

export interface IProfileService {
  bootstrapAnonymousProfile(): Promise<UserProfile>;
  refreshProfile(userId: string): Promise<UserProfile>;
}

function isAnonymousProviderDisabled(message: string): boolean {
  const normalizedMessage = message.toLowerCase();
  return (
    normalizedMessage.includes("anonymous sign-ins are disabled") ||
    normalizedMessage.includes("anonymous provider is disabled")
  );
}

export class ProfileService implements IProfileService {
  async bootstrapAnonymousProfile(): Promise<UserProfile> {
    const { data: authData, error: authError } = await supabase.auth.getUser();

    if (authError || !authData.user) {
      const { data: signInData, error: signInError } = await supabase.auth.signInAnonymously();
      if (signInError || !signInData.user) {
        const signInErrorMessage = signInError?.message ?? "Unable to initialize anonymous session.";
        if (isAnonymousProviderDisabled(signInErrorMessage)) {
          throw new Error(
            "Supabase anonymous sign-ins are disabled. Enable them in Supabase Dashboard > Authentication > Providers > Anonymous, then restart Expo."
          );
        }

        throw new Error(signInErrorMessage);
      }
      return this.ensureProfile(signInData.user.id);
    }

    return this.ensureProfile(authData.user.id);
  }

  async refreshProfile(userId: string): Promise<UserProfile> {
    return this.ensureProfile(userId);
  }

  private async ensureProfile(userId: string): Promise<UserProfile> {
    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", userId)
      .limit(1)
      .maybeSingle<ProfileRow>();

    if (error) {
      throw new Error(error.message);
    }

    if (data) {
      return mapProfileRow(data);
    }

    const { data: inserted, error: insertError } = await supabase
      .from("profiles")
      .insert({
        id: userId,
      })
      .select("*")
      .single<ProfileRow>();

    if (insertError || !inserted) {
      throw new Error(insertError?.message ?? "Could not create profile row.");
    }

    return mapProfileRow(inserted);
  }
}

export interface ILibraryService {
  listSavedEpisodes(userId: string): Promise<Episode[]>;
  saveEpisode(userId: string, episodeId: string): Promise<void>;
  removeEpisode(userId: string, episodeId: string): Promise<void>;
}

export interface IAdminService {
  updateConfig(payload: { key: string; value: unknown }): Promise<ApiResult<AdminOperationResponse>>;
  updateFeatureFlag(payload: { key: string; enabled: boolean }): Promise<ApiResult<AdminOperationResponse>>;
  runCurationNow(payload?: { dryRun?: boolean }): Promise<ApiResult<AdminOperationResponse>>;
  publishCuration(payload: { runId: string }): Promise<ApiResult<AdminOperationResponse>>;
  updateVoicePolicy(payload: { mode: string }): Promise<ApiResult<AdminOperationResponse>>;
  updateRatePolicy(payload: { hardDailyLimit: number }): Promise<ApiResult<AdminOperationResponse>>;
  updateSafetyRules(payload: { minimumTextLength?: number; nsfwAllowed?: boolean }): Promise<ApiResult<AdminOperationResponse>>;
  toggleKillSwitch(payload: { enabled: boolean; reason?: string }): Promise<ApiResult<AdminOperationResponse>>;
}

function toEpisodeRow(value: unknown): EpisodeRow | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const candidate = value as Partial<EpisodeRow>;
  if (
    typeof candidate.id !== "string" ||
    typeof candidate.reddit_url !== "string" ||
    typeof candidate.reddit_url_hash !== "string" ||
    typeof candidate.subreddit !== "string" ||
    typeof candidate.title !== "string" ||
    typeof candidate.audio_url !== "string" ||
    typeof candidate.audio_mime_type !== "string" ||
    typeof candidate.voice_id !== "string" ||
    typeof candidate.generation_model !== "string" ||
    typeof candidate.generation_prompt_version !== "string" ||
    typeof candidate.created_at !== "string"
  ) {
    return null;
  }

  return candidate as EpisodeRow;
}

export class LibraryService implements ILibraryService {
  async listSavedEpisodes(userId: string): Promise<Episode[]> {
    const { data, error } = await supabase
      .from("user_library")
      .select("saved_at, episodes(*)")
      .eq("user_id", userId)
      .order("saved_at", { ascending: false });

    if (error) {
      throw new Error(error.message);
    }

    if (!data) {
      return [];
    }

    const episodes: Episode[] = [];
    for (const row of data) {
      const nestedEpisode = Array.isArray(row.episodes) ? row.episodes[0] : row.episodes;
      const episode = toEpisodeRow(nestedEpisode);
      if (episode) {
        episodes.push(mapEpisodeRow(episode));
      }
    }

    return episodes;
  }

  async saveEpisode(userId: string, episodeId: string): Promise<void> {
    // Check if user can add to library (enforces free tier limit)
    const { data: canAdd, error: checkError } = await supabase.rpc("can_add_to_library", {
      p_user_id: userId,
    });

    if (checkError) {
      throw new Error("Failed to check library limits");
    }

    if (!canAdd) {
      throw new Error("Library limit reached. Upgrade to Pro for unlimited saves.");
    }

    const { error } = await supabase.from("user_library").upsert(
      {
        user_id: userId,
        episode_id: episodeId,
      },
      {
        onConflict: "user_id,episode_id",
      }
    );

    if (error) {
      throw new Error(error.message);
    }
  }

  async removeEpisode(userId: string, episodeId: string): Promise<void> {
    const { error } = await supabase
      .from("user_library")
      .delete()
      .eq("user_id", userId)
      .eq("episode_id", episodeId);

    if (error) {
      throw new Error(error.message);
    }
  }
}

async function invokeAdminEndpoint<TPayload extends object>(
  endpoint: string,
  payload: TPayload
): Promise<ApiResult<AdminOperationResponse>> {
  const { data, error } = await supabase.functions.invoke<AdminOperationResponse>(endpoint, {
    body: payload,
  });

  if (error) {
    return {
      data: null,
      error: await mapFunctionError(error),
    };
  }

  if (!data) {
    return {
      data: null,
      error: mapProblem(500, "Admin action failed", "The admin endpoint returned no data.", "https://postcast.app/problems/admin-action-failed"),
    };
  }

  return { data, error: null };
}

export class AdminService implements IAdminService {
  updateConfig(payload: { key: string; value: unknown }): Promise<ApiResult<AdminOperationResponse>> {
    return invokeAdminEndpoint("admin-config-update", payload);
  }

  updateFeatureFlag(payload: { key: string; enabled: boolean }): Promise<ApiResult<AdminOperationResponse>> {
    return invokeAdminEndpoint("admin-feature-flag-update", payload);
  }

  runCurationNow(payload: { dryRun?: boolean } = {}): Promise<ApiResult<AdminOperationResponse>> {
    return invokeAdminEndpoint("admin-curation-run-now", payload);
  }

  publishCuration(payload: { runId: string }): Promise<ApiResult<AdminOperationResponse>> {
    return invokeAdminEndpoint("admin-curation-publish", payload);
  }

  updateVoicePolicy(payload: { mode: string }): Promise<ApiResult<AdminOperationResponse>> {
    return invokeAdminEndpoint("admin-voice-policy-update", payload);
  }

  updateRatePolicy(payload: { hardDailyLimit: number }): Promise<ApiResult<AdminOperationResponse>> {
    return invokeAdminEndpoint("admin-rate-policy-update", payload);
  }

  updateSafetyRules(payload: {
    minimumTextLength?: number;
    nsfwAllowed?: boolean;
  }): Promise<ApiResult<AdminOperationResponse>> {
    return invokeAdminEndpoint("admin-safety-rules-update", payload);
  }

  toggleKillSwitch(payload: { enabled: boolean; reason?: string }): Promise<ApiResult<AdminOperationResponse>> {
    return invokeAdminEndpoint("admin-kill-switch-toggle", payload);
  }
}

const supportedVoices: VoiceId[] = ["Puck", "Nova", "Sage", "Aoede", "Charon", "Kore"];

export function getSupportedVoices(): VoiceId[] {
  return supportedVoices;
}
