import path from "node:path";

interface RequestLogger {
  debug: (event: string, data?: Record<string, unknown>) => void;
  info: (event: string, data?: Record<string, unknown>) => void;
  warn: (event: string, data?: Record<string, unknown>) => void;
  error: (event: string, data?: Record<string, unknown>) => void;
}

interface GeminiAudioPayload {
  mimeType: string;
  bytes: Uint8Array;
}

interface GeminiSpeakerVoiceConfig {
  speaker: string;
  voiceName: string;
}

interface GeminiRedditPayload {
  canonicalUrl: string;
  title: string;
  body: string;
  author: string;
  subreddit: string;
  mediaHints: {
    mediaType: "self" | "image" | "video" | "link" | "gallery" | "unknown";
    hasMedia: boolean;
    hasImage: boolean;
    hasVideo: boolean;
    isNsfw: boolean;
    domain: string | null;
    outboundUrl: string | null;
  };
}

interface GenerationEngineInput {
  requestId: string;
  canonicalRequestId: string;
  canonicalUrl: string;
  redditUrlHash: string;
  redditPost: GeminiRedditPayload;
  requestedVoiceId: string;
  generationMode: "narration" | "podcast";
  podcastHostVoiceId: string | null;
  podcastGuestVoiceId: string | null;
  geminiTextModel: string;
  geminiTtsModel: string;
  promptVersion: string;
  speakerVoiceConfigs: GeminiSpeakerVoiceConfig[] | null;
  requiredCredits: number;
}

interface GenerationEntitlementAllowed {
  allowed: true;
  source: string;
  requiredCredits: number;
  isPremium: boolean;
  trialRemaining: number;
  creditBalance: number;
  subscriptionCredits: number;
}

interface GenerationEntitlementDenied {
  allowed: false;
  reason: string;
  requiredCredits: number;
  isPremium: boolean;
  trialRemaining: number;
  creditBalance: number;
  subscriptionCredits: number;
}

type GenerationEntitlementDecision = GenerationEntitlementAllowed | GenerationEntitlementDenied;

interface GenerationQuotaSnapshot {
  charsUsedToday: number;
  baseCharLimit: number;
  adRewardChars: number;
  totalBudgetChars: number;
  remainingChars: number;
  resetAt: string;
}

interface CacheEpisode {
  id: string;
  voiceId: string;
}

interface PersistedEpisode {
  id: string;
  audioUrl: string;
}

interface QuotaCommitResult {
  committed: boolean;
}

interface GenerationCacheHit<TCachedEpisode> {
  cache: "hit";
  selectedVoiceId: string;
  hadExistingStory: boolean;
  episode: TCachedEpisode;
}

interface GenerationCacheMiss {
  cache: "miss";
  selectedVoiceId: string;
  hadExistingStory: boolean;
  variantGenerationReason: string | null;
}

type GenerationCacheLookupResult<TCachedEpisode> = GenerationCacheHit<TCachedEpisode> | GenerationCacheMiss;

interface GenerationEngineDependencies {
  logger: RequestLogger;
  resolveGeminiApiKey: (input: GenerationEngineInput) => string | null;
  checkEntitlement: (input: GenerationEngineInput) => Promise<GenerationEntitlementDecision>;
  readQuotaSnapshot: (input: GenerationEngineInput, entitlement: GenerationEntitlementAllowed) => Promise<GenerationQuotaSnapshot>;
  lookupCache: (
    input: GenerationEngineInput,
    entitlement: GenerationEntitlementAllowed,
    quota: GenerationQuotaSnapshot
  ) => Promise<GenerationCacheLookupResult<CacheEpisode>>;
  onCacheHit?: (
    input: GenerationEngineInput,
    entitlement: GenerationEntitlementAllowed,
    quota: GenerationQuotaSnapshot,
    cacheHit: GenerationCacheHit<CacheEpisode>
  ) => Promise<void>;
  generateAudio?: (input: {
    input: GenerationEngineInput;
    entitlement: GenerationEntitlementAllowed;
    quota: GenerationQuotaSnapshot;
    selectedVoiceId: string;
    geminiApiKey: string;
    logger: RequestLogger;
  }) => Promise<GeminiAudioPayload>;
  postProcessAudio?: (input: {
    input: GenerationEngineInput;
    entitlement: GenerationEntitlementAllowed;
    quota: GenerationQuotaSnapshot;
    cache: GenerationCacheMiss;
    selectedVoiceId: string;
    generatedAudio: GeminiAudioPayload;
  }) => Promise<GeminiAudioPayload> | GeminiAudioPayload;
  persistEpisode: (input: {
    input: GenerationEngineInput;
    entitlement: GenerationEntitlementAllowed;
    quota: GenerationQuotaSnapshot;
    cache: GenerationCacheMiss;
    selectedVoiceId: string;
    generatedAudio: GeminiAudioPayload;
    postProcessedAudio: GeminiAudioPayload;
  }) => Promise<PersistedEpisode>;
  commitQuotaUsage: (input: {
    input: GenerationEngineInput;
    entitlement: GenerationEntitlementAllowed;
    quota: GenerationQuotaSnapshot;
    cache: GenerationCacheMiss;
    selectedVoiceId: string;
    persistedEpisode: PersistedEpisode;
  }) => Promise<QuotaCommitResult>;
}

type GenerationAudioInput = Parameters<NonNullable<GenerationEngineDependencies["generateAudio"]>>[0];
type PersistEpisodeInput = Parameters<GenerationEngineDependencies["persistEpisode"]>[0];
type CommitQuotaUsageInput = Parameters<GenerationEngineDependencies["commitQuotaUsage"]>[0];

type GenerationEngineResult =
  | {
      status: "entitlement_denied";
      entitlement: GenerationEntitlementDenied;
    }
  | {
      status: "cache_hit";
      entitlement: GenerationEntitlementAllowed;
      quota: GenerationQuotaSnapshot;
      cache: GenerationCacheHit<CacheEpisode>;
    }
  | {
      status: "generated";
      entitlement: GenerationEntitlementAllowed;
      quota: GenerationQuotaSnapshot;
      cache: GenerationCacheMiss;
      selectedVoiceId: string;
      generatedAudio: GeminiAudioPayload;
      postProcessedAudio: GeminiAudioPayload;
      persistedEpisode: PersistedEpisode;
      quotaCommit: QuotaCommitResult;
    };

interface GenerationEngineInstance {
  execute: (input: GenerationEngineInput) => Promise<GenerationEngineResult>;
}

interface GenerationEngineModule {
  GenerationEngine: new (dependencies: GenerationEngineDependencies) => GenerationEngineInstance;
  GenerationEngineError: new (stage: string, message: string, originalError: unknown) => Error & {
    stage: string;
    originalError: unknown;
  };
}

function loadGenerationEngineModule(): GenerationEngineModule {
  const modulePath = path.resolve(__dirname, "../../../../../supabase/functions/_shared/generation-engine.ts");
  return require(modulePath) as GenerationEngineModule;
}

function createLogger(): RequestLogger {
  return {
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  };
}

const REDDIT_POST: GeminiRedditPayload = {
  canonicalUrl: "https://www.reddit.com/r/askreddit/comments/abc123/example/",
  title: "Example title",
  body: "Example body",
  author: "example_author",
  subreddit: "r/askreddit",
  mediaHints: {
    mediaType: "self",
    hasMedia: false,
    hasImage: false,
    hasVideo: false,
    isNsfw: false,
    domain: null,
    outboundUrl: null,
  },
};

const BASE_INPUT: GenerationEngineInput = {
  requestId: "req-1",
  canonicalRequestId: "client-1",
  canonicalUrl: REDDIT_POST.canonicalUrl,
  redditUrlHash: "hash-123",
  redditPost: REDDIT_POST,
  requestedVoiceId: "Puck",
  generationMode: "narration",
  podcastHostVoiceId: null,
  podcastGuestVoiceId: null,
  geminiTextModel: "gemini-3.1-flash-lite-preview",
  geminiTtsModel: "gemini-2.5-flash-preview-tts",
  promptVersion: "v2",
  speakerVoiceConfigs: null,
  requiredCredits: 1,
};

const ALLOWED_ENTITLEMENT: GenerationEntitlementAllowed = {
  allowed: true,
  source: "trial",
  requiredCredits: 1,
  isPremium: false,
  trialRemaining: 1,
  creditBalance: 0,
  subscriptionCredits: 0,
};

const QUOTA_SNAPSHOT: GenerationQuotaSnapshot = {
  charsUsedToday: 100,
  baseCharLimit: 2000,
  adRewardChars: 0,
  totalBudgetChars: 2000,
  remainingChars: 1900,
  resetAt: new Date().toISOString(),
};

describe("supabase/functions/_shared/generation-engine", () => {
  const { GenerationEngine } = loadGenerationEngineModule();

  it("executes all orchestration stages in order on cache miss", async () => {
    const stageOrder: string[] = [];
    const logger = createLogger();
    const engine = new GenerationEngine({
      logger,
      resolveGeminiApiKey: () => "gemini-key",
      checkEntitlement: async () => {
        stageOrder.push("entitlement");
        return ALLOWED_ENTITLEMENT;
      },
      readQuotaSnapshot: async () => {
        stageOrder.push("quota");
        return QUOTA_SNAPSHOT;
      },
      lookupCache: async () => {
        stageOrder.push("cache");
        return {
          cache: "miss",
          selectedVoiceId: "Kore",
          hadExistingStory: false,
          variantGenerationReason: null,
        };
      },
      generateAudio: async () => {
        stageOrder.push("ai");
        return {
          mimeType: "audio/wav",
          bytes: Uint8Array.from([1, 2, 3]),
        };
      },
      postProcessAudio: async ({ generatedAudio }) => {
        stageOrder.push("post-process");
        return {
          ...generatedAudio,
          bytes: Uint8Array.from([...generatedAudio.bytes, 4]),
        };
      },
      persistEpisode: async ({ selectedVoiceId, postProcessedAudio }) => {
        stageOrder.push("persist");
        expect(selectedVoiceId).toBe("Kore");
        expect(Array.from(postProcessedAudio.bytes)).toEqual([1, 2, 3, 4]);
        return {
          id: "episode-1",
          audioUrl: "https://cdn.parsecast.app/audio/episode-1.wav",
        };
      },
      commitQuotaUsage: async ({ persistedEpisode }) => {
        stageOrder.push("quota-commit");
        expect(persistedEpisode.id).toBe("episode-1");
        return {
          committed: true,
        };
      },
    });

    const result = await engine.execute(BASE_INPUT);

    expect(result.status).toBe("generated");
    if (result.status !== "generated") {
      throw new Error("Expected generated result.");
    }

    expect(result.selectedVoiceId).toBe("Kore");
    expect(Array.from(result.postProcessedAudio.bytes)).toEqual([1, 2, 3, 4]);
    expect(stageOrder).toEqual([
      "entitlement",
      "quota",
      "cache",
      "ai",
      "post-process",
      "persist",
      "quota-commit",
    ]);
  });

  it("short-circuits generation and persistence on cache hit", async () => {
    const logger = createLogger();
    const generateAudio = jest.fn<Promise<GeminiAudioPayload>, [GenerationAudioInput]>(async () => ({
      mimeType: "audio/wav",
      bytes: Uint8Array.from([9, 9, 9]),
    }));
    const persistEpisode = jest.fn<Promise<PersistedEpisode>, [PersistEpisodeInput]>(async () => ({
      id: "episode-generated",
      audioUrl: "https://cdn.parsecast.app/audio/generated.wav",
    }));
    const commitQuotaUsage = jest.fn<Promise<QuotaCommitResult>, [CommitQuotaUsageInput]>(async () => ({
      committed: true,
    }));
    const onCacheHit = jest.fn<Promise<void>, [GenerationEngineInput, GenerationEntitlementAllowed, GenerationQuotaSnapshot, GenerationCacheHit<CacheEpisode>]>(
      async () => {}
    );

    const cachedEpisode: CacheEpisode = {
      id: "episode-cached",
      voiceId: "Puck",
    };

    const engine = new GenerationEngine({
      logger,
      resolveGeminiApiKey: () => "gemini-key",
      checkEntitlement: async () => ALLOWED_ENTITLEMENT,
      readQuotaSnapshot: async () => QUOTA_SNAPSHOT,
      lookupCache: async () => ({
        cache: "hit",
        selectedVoiceId: "Puck",
        hadExistingStory: true,
        episode: cachedEpisode,
      }),
      onCacheHit,
      generateAudio,
      persistEpisode,
      commitQuotaUsage,
    });

    const result = await engine.execute(BASE_INPUT);

    expect(result.status).toBe("cache_hit");
    if (result.status !== "cache_hit") {
      throw new Error("Expected cache hit result.");
    }

    expect(result.cache.episode.id).toBe("episode-cached");
    expect(onCacheHit).toHaveBeenCalledTimes(1);
    expect(generateAudio).not.toHaveBeenCalled();
    expect(persistEpisode).not.toHaveBeenCalled();
    expect(commitQuotaUsage).not.toHaveBeenCalled();
  });

  it("returns entitlement_denied and skips downstream stages", async () => {
    const logger = createLogger();
    const readQuotaSnapshot = jest.fn<Promise<GenerationQuotaSnapshot>, [GenerationEngineInput, GenerationEntitlementAllowed]>(
      async () => QUOTA_SNAPSHOT
    );
    const lookupCache = jest.fn<
      Promise<GenerationCacheLookupResult<CacheEpisode>>,
      [GenerationEngineInput, GenerationEntitlementAllowed, GenerationQuotaSnapshot]
    >(async () => ({
      cache: "miss",
      selectedVoiceId: "Puck",
      hadExistingStory: false,
      variantGenerationReason: null,
    }));

    const engine = new GenerationEngine({
      logger,
      resolveGeminiApiKey: () => "gemini-key",
      checkEntitlement: async () => ({
        allowed: false,
        reason: "no_credits",
        requiredCredits: 1,
        isPremium: false,
        trialRemaining: 0,
        creditBalance: 0,
        subscriptionCredits: 0,
      }),
      readQuotaSnapshot,
      lookupCache,
      persistEpisode: async () => ({
        id: "episode-never",
        audioUrl: "https://cdn.parsecast.app/audio/never.wav",
      }),
      commitQuotaUsage: async () => ({
        committed: true,
      }),
    });

    const result = await engine.execute(BASE_INPUT);

    expect(result.status).toBe("entitlement_denied");
    if (result.status !== "entitlement_denied") {
      throw new Error("Expected entitlement denied result.");
    }

    expect(result.entitlement.reason).toBe("no_credits");
    expect(readQuotaSnapshot).not.toHaveBeenCalled();
    expect(lookupCache).not.toHaveBeenCalled();
  });

  it("wraps downstream failures with a typed stage error", async () => {
    const logger = createLogger();
    const engine = new GenerationEngine({
      logger,
      resolveGeminiApiKey: () => "gemini-key",
      checkEntitlement: async () => ALLOWED_ENTITLEMENT,
      readQuotaSnapshot: async () => QUOTA_SNAPSHOT,
      lookupCache: async () => ({
        cache: "miss",
        selectedVoiceId: "Puck",
        hadExistingStory: false,
        variantGenerationReason: null,
      }),
      generateAudio: async () => ({
        mimeType: "audio/wav",
        bytes: Uint8Array.from([1, 2, 3]),
      }),
      persistEpisode: async () => ({
        id: "episode-2",
        audioUrl: "https://cdn.parsecast.app/audio/episode-2.wav",
      }),
      commitQuotaUsage: async () => {
        throw new Error("quota commit exploded");
      },
    });

    await expect(engine.execute(BASE_INPUT)).rejects.toMatchObject({
      name: "GenerationEngineError",
      stage: "quota_commit",
      message: "quota commit exploded",
    });
  });
});
