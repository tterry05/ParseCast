import type { CacheStatus, EpisodeSummary, GenerationMode, VoiceId } from "@/src/types/episode";

export interface GenerateAudioRequest {
  redditUrl: string;
  voiceId: VoiceId;
  mode?: GenerationMode;
  podcastHostVoiceId?: VoiceId;
  podcastGuestVoiceId?: VoiceId;
  confirmVoiceVariant?: boolean;
  requestId?: string;
  reddit?: GenerateAudioInternalRequest["reddit"];
}

export interface GenerateAudioInternalRequest {
  reddit: {
    canonicalUrl: string;
    title: string;
    body: string;
    author?: string;
    subreddit?: string;
    sourcePostId?: string;
    mediaHints?: {
      mediaType?: "self" | "image" | "video" | "link" | "gallery" | "unknown";
      hasMedia?: boolean;
      hasImage?: boolean;
      hasVideo?: boolean;
      isNsfw?: boolean;
      domain?: string;
      outboundUrl?: string;
    };
  };
  voiceId: VoiceId;
  mode?: GenerationMode;
  podcastHostVoiceId?: VoiceId;
  podcastGuestVoiceId?: VoiceId;
  requestId?: string;
}

export interface GenerateAudioSuccessResponse {
  success: true;
  cache: CacheStatus;
  episode: EpisodeSummary;
  resolvedReddit?: {
    canonicalUrl: string;
    redditUrlHash: string;
  };
  usage?: UsageQuotaResponse;
  cachePolicy?: {
    mode: "return_cached_any_voice" | "match_requested_voice" | "prefer_requested_voice_with_budget_guard";
      requestedVoiceId: VoiceId;
      selectedVoiceId: VoiceId;
      voiceOverriddenByCache: boolean;
  };
  cacheHit?: CacheHitResolutionMetadata;
}

export type GenerationJobStatus = "pending" | "in_progress" | "succeeded" | "failed";
export type GenerationJobTriggerSource = "home" | "search";

export interface GenerationJobCreateRequest {
  redditUrl: string;
  voiceId: VoiceId;
  mode?: GenerationMode;
  podcastHostVoiceId?: VoiceId;
  podcastGuestVoiceId?: VoiceId;
  confirmVoiceVariant?: boolean;
  triggerSource?: GenerationJobTriggerSource;
  requestId?: string;
  reddit?: GenerateAudioInternalRequest["reddit"];
}

export interface GenerationJobResolvedRedditIdentity {
  canonicalUrl: string;
  redditUrlHash: string;
}

export interface GenerationJobCachedEpisodeMetadata {
  id: string;
  canonicalUrl: string;
  redditUrlHash: string;
  title: string;
  subreddit: string;
  sourcePostId: string | null;
  sourceAuthor: string | null;
  audioUrl: string;
  audioMimeType: string;
  durationSeconds: number | null;
  voiceId: VoiceId;
  generationMode: GenerationMode;
  podcastHostVoiceId: VoiceId | null;
  podcastGuestVoiceId: VoiceId | null;
  generationModel: string;
  generationPromptVersion: string;
  createdAt: string;
}

export type CacheHitRefundReason =
  | "refunded"
  | "already_refunded"
  | "missing_ledger"
  | "entitlement_source_invalid"
  | "entitlement_denied"
  | "entitlement_check_failed"
  | "refund_failed";

export type CacheHitLibraryAddReason = "saved" | "anonymous" | "save_failed";

export interface CacheHitRefundResolution {
  attempted: boolean;
  refunded: boolean;
  reason: CacheHitRefundReason;
  message: string;
}

export interface CacheHitLibraryAddResolution {
  attempted: boolean;
  addedToLibrary: boolean;
  reason: CacheHitLibraryAddReason;
  message: string;
}

export interface CacheHitResolutionMetadata {
  detail: string;
  refund: CacheHitRefundResolution;
  libraryAdd: CacheHitLibraryAddResolution;
}

export interface GenerationJobQueuedResponse {
  requestId: string;
  accepted: true;
  outcome: "queued";
  job: {
    id: string;
    status: GenerationJobStatus;
    generationMode: GenerationMode;
    requestedVoiceId: VoiceId;
    podcastHostVoiceId: VoiceId | null;
    podcastGuestVoiceId: VoiceId | null;
    createdAt: string;
  };
}

export interface GenerationJobCacheReusedResponse {
  requestId: string;
  accepted: false;
  outcome: "cache_reused";
  resolvedReddit: GenerationJobResolvedRedditIdentity;
  episode: GenerationJobCachedEpisodeMetadata;
  detail: string;
  cacheHit: CacheHitResolutionMetadata;
}

export interface GenerationJobVoiceVariantConfirmationRequiredResponse {
  requestId: string;
  accepted: false;
  outcome: "voice_variant_confirmation_required";
  resolvedReddit: GenerationJobResolvedRedditIdentity;
  requestedVoiceId: VoiceId;
  existingVoices: VoiceId[];
  existingEpisode: GenerationJobCachedEpisodeMetadata;
  detail: string;
}

export type GenerationJobCreateResponse =
  | GenerationJobQueuedResponse
  | GenerationJobCacheReusedResponse
  | GenerationJobVoiceVariantConfirmationRequiredResponse;

export interface GenerationJobListRequest {
  statuses?: GenerationJobStatus[];
  limit?: number;
}

export interface GenerationJobListItem {
  id: string;
  status: GenerationJobStatus;
  generationMode: GenerationMode;
  requestedVoiceId: VoiceId;
  podcastHostVoiceId: VoiceId | null;
  podcastGuestVoiceId: VoiceId | null;
  canonicalUrl: string;
  redditUrlHash: string;
  triggerSource: GenerationJobTriggerSource;
  requestId: string | null;
  episodeId: string | null;
  errorMessage: string | null;
  retryable: boolean;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
}

export interface GenerationJobListResponse {
  fetchedAt: string;
  jobs: GenerationJobListItem[];
}

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail?: string;
  instance?: string;
  retryAfterSeconds?: number;
  code?: string;
  limitKind?: "quota" | "abuse";
  resetAt?: string;
  blockedUntil?: string;
  entitlement?: {
    reason: EntitlementDenialReason;
    requiredCredits?: number;
    subscriptionCredits?: number;
    trialRemaining?: number;
    proGenerationsRemaining?: number;
    proGenerationsUsed?: number;
    proGenerationsCap?: number;
    rewardedGrantCount?: number;
    premiumRequired?: boolean;
  };
}

export interface UsageQuotaResponse {
  charsUsedToday: number;
  baseCharLimit: number;
  adRewardChars: number;
  totalBudgetChars: number;
  remainingChars: number;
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

export interface AdminOperationResponse {
  success: true;
  action: string;
  updatedAt: string;
}

export interface AdminConfigUpdateRequest {
  key: string;
  value: unknown;
}

export interface AdminLockdownToggleRequest {
  enabled: boolean;
  reason?: string;
}

export interface LockdownStatusResponse {
  isLocked: boolean;
  reason: string | null;
  effectiveAt: string | null;
  fetchedAt: string;
}

export interface AdminDashboardRemoteConfigEntry {
  key: string;
  value: unknown;
  description: string | null;
  isPublic: boolean;
  version: number;
  updatedAt: string;
  effectiveAt: string;
  changedBy: string | null;
}

export interface AdminDashboardAuditLogEntry {
  id: string;
  actorUserId: string;
  action: string;
  target: string;
  details: unknown;
  createdAt: string;
}

export interface AdminDashboardLockdownState {
  id: number;
  isEnabled: boolean;
  reason: string | null;
  updatedAt: string;
  updatedBy: string | null;
}

export interface AdminDashboardSnapshotResponse {
  fetchedAt: string;
  remoteConfig: AdminDashboardRemoteConfigEntry[];
  auditLog: AdminDashboardAuditLogEntry[];
  lockdown: AdminDashboardLockdownState | null;
}

export interface AdminConfigResponse {
  fetchedAt: string;
  config: AdminDashboardRemoteConfigEntry[];
}

export interface AdminAuditLogsResponse {
  fetchedAt: string;
  logs: AdminDashboardAuditLogEntry[];
}

export type PrerollDecisionReason =
  | "eligible"
  | "feature_disabled"
  | "pro_entitlement"
  | "initial_grace_period"
  | "signup_grace_period"
  | "frequency_capped"
  | "cooldown_active"
  | "daily_cap_reached"
  | "ad_system_unavailable";

export interface PrerollDecisionRequest {
  requestId?: string;
  episodeId: string;
  sessionPrerollCount?: number;
  dailyPrerollCount?: number;
  lastPrerollServedAt?: string | null;
  dayKey?: string;
}

export interface PrerollAdCreative {
  adId: string;
  audioUrl: string;
  audioMimeType: string;
  durationSeconds: number;
  provider: "admob_test" | "house";
}

export interface PlaybackAdDecisionResponse {
  requestId: string;
  shouldPlayPreroll: boolean;
  reason: PrerollDecisionReason;
  ad: PrerollAdCreative | null;
  policy: {
    cooldownSeconds: number;
    frequencyCap: number;
    dailyCap: number;
    timeoutMs: number;
  };
}

export type PlaybackAdEventName =
  | "preroll_requested"
  | "preroll_played"
  | "preroll_failed"
  | "content_playback_started"
  | "generation_reward_ad_requested"
  | "generation_reward_ad_loaded"
  | "generation_reward_ad_failed"
  | "generation_reward_ad_completed";

export interface PlaybackAdEventRequest {
  requestId?: string;
  eventName: PlaybackAdEventName;
  episodeId?: string;
  adId?: string;
  reason?: string;
  elapsedMs?: number;
  rewardRequestId?: string;
  rewardChars?: number;
  adNetwork?: string;
  adUnitId?: string;
  placement?: string;
}

export interface PlaybackAdEventResponse {
  requestId: string;
  accepted: boolean;
  rewardApplied?: boolean;
  quota?: UsageQuotaResponse;
}

export interface PlaybackVideoAdOutcome {
  completed: boolean;
  adNetwork: "admob";
  adUnitId: string;
  durationSeconds: 30;
  errorReason?: string;
}

export interface HotStoryItem {
  rank: number;
  title: string;
  subreddit: string;
  reason: string;
  cacheHitCount: number;
  likeCount: number;
  playCount: number;
  likedByMe: boolean;
  trendScore: number;
  ageHours: number | null;
  createdAt: string;
  episodeId: string | null;
  audioUrl: string | null;
  audioMimeType: string | null;
  durationSeconds: number | null;
  voiceId: VoiceId | null;
  redditUrl: string | null;
  redditUrlHash: string | null;
  sourcePostId: string | null;
  sourceAuthor: string | null;
  containsSwearing?: boolean;
  generationMode: GenerationMode;
  podcastHostVoiceId: VoiceId | null;
  podcastGuestVoiceId: VoiceId | null;
  generationModel: string | null;
  generationPromptVersion: string | null;
}

export interface HotStoriesResponse {
  fetchedAt: string;
  totalStories: number;
  picks: HotStoryItem[];
}

export type HotStoriesSort = "popular" | "most_liked" | "trending" | "newest";
export type HotStoriesWindow = "all" | "24h" | "3d" | "7d" | "30d";

export interface HotStoriesRequest {
  sort?: HotStoriesSort;
  window?: HotStoriesWindow;
  limit?: number;
  requestId?: string;
}

export type EntitlementSource = "premium" | "trial" | "credit" | "rewarded_ad" | "subscription_credit";
export type EntitlementDenialReason = "no_trial" | "no_credits" | "not_premium" | "device_trial_exhausted";

export interface EntitlementSnapshot {
  subscriptionCredits: number;
  trialRemaining: number;
  proGenerationsRemaining: number;
  proGenerationsUsed: number;
  proGenerationsCap: number;
  rewardedGrantCount: number;
  isPremium: boolean;
  premiumExpiresAt: string | null;
}

export interface CheckEntitlementRequest {
  requiredCredits: number;
  requestId?: string;
}

export type CheckEntitlementResponse =
  | ({
      allowed: true;
      source: EntitlementSource;
      requiredCredits: number;
    } & EntitlementSnapshot)
  | ({
      allowed: false;
      reason: EntitlementDenialReason;
      requiredCredits: number;
    } & EntitlementSnapshot);

export interface GrantRewardedGenerationRequest {
  adImpressionId: string;
  adNetwork?: string;
  adUnitId?: string;
  placement?: string;
}

export interface GrantRewardedGenerationResponse extends EntitlementSnapshot {
  granted: boolean;
  source: "rewarded_ad";
  adImpressionId: string;
  grantId: string;
}

export interface RecordPlayRequest {
  episodeId: string;
  requestId?: string;
}

export interface RecordPlayResponse {
  episodeId: string;
  playCount: number;
  recordedAt: string;
}

export interface ToggleEpisodeLikeRequest {
  episodeId: string;
  like?: boolean;
}

export interface ToggleEpisodeLikeResponse {
  episodeId: string;
  liked: boolean;
  likeCount: number;
  changed: boolean;
  updatedAt: string;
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


