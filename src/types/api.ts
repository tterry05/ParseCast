import type { CacheStatus, EpisodeSummary, VoiceId } from "@/src/types/episode";

export interface GenerateAudioRequest {
  redditUrl: string;
  voiceId: VoiceId;
  requestId?: string;
}

export interface GenerateAudioSuccessResponse {
  success: true;
  cache: CacheStatus;
  episode: EpisodeSummary;
  usage?: {
    usedToday: number;
    dailyLimit: number;
    remaining: number;
    resetAt: string;
  };
  cachePolicy?: {
    mode: "return_cached_any_voice" | "match_requested_voice" | "prefer_requested_voice_with_budget_guard";
    requestedVoiceId: VoiceId;
    selectedVoiceId: VoiceId;
    voiceOverriddenByCache: boolean;
  };
}

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail?: string;
  instance?: string;
  retryAfterSeconds?: number;
  code?: string;
}

export interface UsageQuotaResponse {
  usedToday: number;
  dailyLimit: number;
  remaining: number;
  resetAt: string;
}

export interface ClientConfigEntry {
  key: string;
  value: unknown;
}

export interface ClientConfigResponse {
  version: string;
  config: ClientConfigEntry[];
  fetchedAt: string;
}

export interface HotStoryItem {
  rank: number;
  title: string;
  subreddit: string;
  reason: string;
  episodeId: string | null;
  audioUrl: string | null;
  durationSeconds: number | null;
  voiceId: string | null;
}

export interface HotStoriesResponse {
  weekStartDate: string | null;
  picks: HotStoryItem[];
}

export interface SearchStoryRequest {
  query: string;
  subreddit?: string;
}

export interface SearchStoryCandidate {
  redditUrl: string;
  title: string;
  subreddit: string;
  sourcePostId: string | null;
}

export interface SearchStoryResponse {
  query: string;
  candidates: SearchStoryCandidate[];
}

export interface SubmitStoryRequest {
  inputText: string;
  inputType: "url" | "title" | "query" | "share" | "clipboard" | "surprise";
}

export interface SubmitStoryResponse {
  requestId: string;
  status: "pending" | "resolved" | "generated" | "failed";
  resolvedRedditUrl: string | null;
  resolvedRedditUrlHash: string | null;
  notes: string | null;
}

export interface AdminOperationResponse {
  success: true;
  action: string;
  updatedAt: string;
  runId?: string;
  candidateCount?: number;
}

export type ApiResult<TData> =
  | {
      data: TData;
      error: null;
    }
  | {
      data: null;
      error: ProblemDetails;
    };
