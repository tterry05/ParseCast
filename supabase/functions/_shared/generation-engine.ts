import {
  callGeminiAudio,
  type GeminiAudioPayload,
  type GeminiGenerationMode,
  type GeminiRedditPayload,
  type GeminiSpeakerVoiceConfig,
} from "./gemini.ts";
import { elapsedMs, errorToLog, type RequestLogger } from "./log.ts";

export type GenerationEngineStage =
  | "entitlement_check"
  | "quota_check"
  | "cache_lookup"
  | "ai_generation"
  | "audio_post_process"
  | "persistence"
  | "quota_commit";

export interface GenerationEngineInput {
  requestId: string;
  canonicalRequestId: string;
  canonicalUrl: string;
  redditUrlHash: string;
  redditPost: GeminiRedditPayload;
  requestedVoiceId: string;
  generationMode: GeminiGenerationMode;
  podcastHostVoiceId: string | null;
  podcastGuestVoiceId: string | null;
  geminiTextModel: string;
  geminiTtsModel: string;
  promptVersion: string;
  speakerVoiceConfigs: GeminiSpeakerVoiceConfig[] | null;
  requiredCredits: number;
  fetchImpl?: typeof fetch;
}

export interface GenerationEntitlementAllowed {
  allowed: true;
  source: string;
  requiredCredits: number;
  isPremium: boolean;
  trialRemaining: number;
  creditBalance: number;
  subscriptionCredits: number;
}

export interface GenerationEntitlementDenied {
  allowed: false;
  reason: string;
  requiredCredits: number;
  isPremium: boolean;
  trialRemaining: number;
  creditBalance: number;
  subscriptionCredits: number;
}

export type GenerationEntitlementDecision = GenerationEntitlementAllowed | GenerationEntitlementDenied;

export interface GenerationQuotaSnapshot {
  charsUsedToday: number;
  baseCharLimit: number;
  adRewardChars: number;
  totalBudgetChars: number;
  remainingChars: number;
  resetAt: string;
}

export interface GenerationCacheHit<TCachedEpisode> {
  cache: "hit";
  selectedVoiceId: string;
  hadExistingStory: boolean;
  episode: TCachedEpisode;
}

export interface GenerationCacheMiss {
  cache: "miss";
  selectedVoiceId: string;
  hadExistingStory: boolean;
  variantGenerationReason: string | null;
}

export type GenerationCacheLookupResult<TCachedEpisode> = GenerationCacheHit<TCachedEpisode> | GenerationCacheMiss;

export interface GenerationEngineGeminiInput<TQuotaSnapshot extends GenerationQuotaSnapshot> {
  input: GenerationEngineInput;
  entitlement: GenerationEntitlementAllowed;
  quota: TQuotaSnapshot;
  selectedVoiceId: string;
  geminiApiKey: string;
  logger: RequestLogger;
}

export interface GenerationEngineAudioPostProcessInput<TQuotaSnapshot extends GenerationQuotaSnapshot> {
  input: GenerationEngineInput;
  entitlement: GenerationEntitlementAllowed;
  quota: TQuotaSnapshot;
  cache: GenerationCacheMiss;
  selectedVoiceId: string;
  generatedAudio: GeminiAudioPayload;
}

export interface GenerationEnginePersistenceInput<TQuotaSnapshot extends GenerationQuotaSnapshot> {
  input: GenerationEngineInput;
  entitlement: GenerationEntitlementAllowed;
  quota: TQuotaSnapshot;
  cache: GenerationCacheMiss;
  selectedVoiceId: string;
  generatedAudio: GeminiAudioPayload;
  postProcessedAudio: GeminiAudioPayload;
}

export interface GenerationEngineQuotaCommitInput<
  TPersistedEpisode,
  TQuotaSnapshot extends GenerationQuotaSnapshot,
> {
  input: GenerationEngineInput;
  entitlement: GenerationEntitlementAllowed;
  quota: TQuotaSnapshot;
  cache: GenerationCacheMiss;
  selectedVoiceId: string;
  persistedEpisode: TPersistedEpisode;
}

export interface GenerationEngineDependencies<
  TCachedEpisode,
  TPersistedEpisode,
  TQuotaSnapshot extends GenerationQuotaSnapshot,
  TQuotaCommitResult,
> {
  logger: RequestLogger;
  resolveGeminiApiKey: (input: GenerationEngineInput) => string | null;
  checkEntitlement: (input: GenerationEngineInput) => Promise<GenerationEntitlementDecision>;
  readQuotaSnapshot: (
    input: GenerationEngineInput,
    entitlement: GenerationEntitlementAllowed
  ) => Promise<TQuotaSnapshot>;
  lookupCache: (
    input: GenerationEngineInput,
    entitlement: GenerationEntitlementAllowed,
    quota: TQuotaSnapshot
  ) => Promise<GenerationCacheLookupResult<TCachedEpisode>>;
  onCacheHit?: (
    input: GenerationEngineInput,
    entitlement: GenerationEntitlementAllowed,
    quota: TQuotaSnapshot,
    cacheHit: GenerationCacheHit<TCachedEpisode>
  ) => Promise<void>;
  generateAudio?: (input: GenerationEngineGeminiInput<TQuotaSnapshot>) => Promise<GeminiAudioPayload>;
  postProcessAudio?: (
    input: GenerationEngineAudioPostProcessInput<TQuotaSnapshot>
  ) => Promise<GeminiAudioPayload> | GeminiAudioPayload;
  persistEpisode: (
    input: GenerationEnginePersistenceInput<TQuotaSnapshot>
  ) => Promise<TPersistedEpisode>;
  commitQuotaUsage: (
    input: GenerationEngineQuotaCommitInput<TPersistedEpisode, TQuotaSnapshot>
  ) => Promise<TQuotaCommitResult>;
}

export interface GenerationEngineEntitlementDeniedResult {
  status: "entitlement_denied";
  entitlement: GenerationEntitlementDenied;
}

export interface GenerationEngineCacheHitResult<
  TCachedEpisode,
  TQuotaSnapshot extends GenerationQuotaSnapshot,
> {
  status: "cache_hit";
  entitlement: GenerationEntitlementAllowed;
  quota: TQuotaSnapshot;
  cache: GenerationCacheHit<TCachedEpisode>;
}

export interface GenerationEngineGeneratedResult<
  TPersistedEpisode,
  TQuotaSnapshot extends GenerationQuotaSnapshot,
  TQuotaCommitResult,
> {
  status: "generated";
  entitlement: GenerationEntitlementAllowed;
  quota: TQuotaSnapshot;
  cache: GenerationCacheMiss;
  selectedVoiceId: string;
  generatedAudio: GeminiAudioPayload;
  postProcessedAudio: GeminiAudioPayload;
  persistedEpisode: TPersistedEpisode;
  quotaCommit: TQuotaCommitResult;
}

export type GenerationEngineResult<
  TCachedEpisode,
  TPersistedEpisode,
  TQuotaSnapshot extends GenerationQuotaSnapshot,
  TQuotaCommitResult,
> =
  | GenerationEngineEntitlementDeniedResult
  | GenerationEngineCacheHitResult<TCachedEpisode, TQuotaSnapshot>
  | GenerationEngineGeneratedResult<TPersistedEpisode, TQuotaSnapshot, TQuotaCommitResult>;

export class GenerationEngineError extends Error {
  readonly stage: GenerationEngineStage;
  readonly originalError: unknown;

  constructor(stage: GenerationEngineStage, message: string, originalError: unknown) {
    super(message);
    this.name = "GenerationEngineError";
    this.stage = stage;
    this.originalError = originalError;
  }
}

export class GenerationEngine<
  TCachedEpisode,
  TPersistedEpisode,
  TQuotaSnapshot extends GenerationQuotaSnapshot,
  TQuotaCommitResult,
> {
  private readonly dependencies: GenerationEngineDependencies<
    TCachedEpisode,
    TPersistedEpisode,
    TQuotaSnapshot,
    TQuotaCommitResult
  >;

  constructor(
    dependencies: GenerationEngineDependencies<
      TCachedEpisode,
      TPersistedEpisode,
      TQuotaSnapshot,
      TQuotaCommitResult
    >
  ) {
    this.dependencies = dependencies;
  }

  async execute(
    input: GenerationEngineInput
  ): Promise<GenerationEngineResult<TCachedEpisode, TPersistedEpisode, TQuotaSnapshot, TQuotaCommitResult>> {
    const entitlement = await this.runStage("entitlement_check", async () => this.dependencies.checkEntitlement(input));
    if (!entitlement.allowed) {
      this.dependencies.logger.info("generation-engine-entitlement-denied", {
        requestId: input.requestId,
        canonicalRequestId: input.canonicalRequestId,
        reason: entitlement.reason,
        requiredCredits: entitlement.requiredCredits,
      });
      return {
        status: "entitlement_denied",
        entitlement,
      };
    }

    const quota = await this.runStage("quota_check", async () =>
      this.dependencies.readQuotaSnapshot(input, entitlement)
    );

    const cache = await this.runStage("cache_lookup", async () =>
      this.dependencies.lookupCache(input, entitlement, quota)
    );

    if (cache.cache === "hit") {
      if (this.dependencies.onCacheHit) {
        await this.dependencies.onCacheHit(input, entitlement, quota, cache);
      }
      return {
        status: "cache_hit",
        entitlement,
        quota,
        cache,
      };
    }

    const selectedVoiceId = this.resolveSelectedVoiceId(input.requestedVoiceId, cache.selectedVoiceId);
    const generatedAudio = await this.runStage("ai_generation", async () =>
      this.generateAudio(input, entitlement, quota, selectedVoiceId)
    );

    const postProcessedAudio = await this.runStage("audio_post_process", async () => {
      if (!this.dependencies.postProcessAudio) {
        return generatedAudio;
      }

      return await this.dependencies.postProcessAudio({
        input,
        entitlement,
        quota,
        cache,
        selectedVoiceId,
        generatedAudio,
      });
    });

    const persistedEpisode = await this.runStage("persistence", async () =>
      this.dependencies.persistEpisode({
        input,
        entitlement,
        quota,
        cache,
        selectedVoiceId,
        generatedAudio,
        postProcessedAudio,
      })
    );

    const quotaCommit = await this.runStage("quota_commit", async () =>
      this.dependencies.commitQuotaUsage({
        input,
        entitlement,
        quota,
        cache,
        selectedVoiceId,
        persistedEpisode,
      })
    );

    return {
      status: "generated",
      entitlement,
      quota,
      cache,
      selectedVoiceId,
      generatedAudio,
      postProcessedAudio,
      persistedEpisode,
      quotaCommit,
    };
  }

  private resolveSelectedVoiceId(requestedVoiceId: string, selectedVoiceId: string): string {
    const normalizedSelected = selectedVoiceId.trim();
    if (normalizedSelected.length > 0) {
      return normalizedSelected;
    }

    const normalizedRequested = requestedVoiceId.trim();
    if (normalizedRequested.length > 0) {
      return normalizedRequested;
    }

    return requestedVoiceId;
  }

  private async generateAudio(
    input: GenerationEngineInput,
    entitlement: GenerationEntitlementAllowed,
    quota: TQuotaSnapshot,
    selectedVoiceId: string
  ): Promise<GeminiAudioPayload> {
    const geminiApiKey = this.dependencies.resolveGeminiApiKey(input);
    if (!geminiApiKey) {
      throw new Error("GEMINI_API_KEY is missing.");
    }

    if (this.dependencies.generateAudio) {
      return await this.dependencies.generateAudio({
        input,
        entitlement,
        quota,
        selectedVoiceId,
        geminiApiKey,
        logger: this.dependencies.logger,
      });
    }

    return await callGeminiAudio(
      geminiApiKey,
      input.redditPost,
      selectedVoiceId,
      input.geminiTextModel,
      input.geminiTtsModel,
      input.generationMode,
      input.speakerVoiceConfigs,
      this.dependencies.logger,
      input.fetchImpl
    );
  }

  private async runStage<TResult>(
    stage: GenerationEngineStage,
    operation: () => Promise<TResult>
  ): Promise<TResult> {
    const startedAt = performance.now();
    this.dependencies.logger.debug("generation-engine-stage-start", { stage });

    try {
      const value = await operation();
      this.dependencies.logger.info("generation-engine-stage-success", {
        stage,
        durationMs: elapsedMs(startedAt),
      });
      return value;
    } catch (error) {
      if (error instanceof GenerationEngineError) {
        throw error;
      }

      const detail =
        error instanceof Error && error.message.trim().length > 0
          ? error.message
          : `Generation stage '${stage}' failed.`;

      this.dependencies.logger.error("generation-engine-stage-failed", {
        stage,
        durationMs: elapsedMs(startedAt),
        detail,
        error: errorToLog(error),
      });

      throw new GenerationEngineError(stage, detail, error);
    }
  }
}
