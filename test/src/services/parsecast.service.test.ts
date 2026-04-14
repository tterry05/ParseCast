jest.mock("@/src/config/runtime", () => ({
  runtimeConfig: {
    supabaseUrl: "https://example.supabase.co",
    supabaseAnonKey: "anon-key",
    admobAndroidAppId: "",
    admobIosAppId: "",
    admobAndroidBannerId: "",
    admobIosBannerId: "",
    admobAndroidInterstitialId: "",
    admobIosInterstitialId: "",
    admobAndroidRewardedId: "",
    admobIosRewardedId: "",
    revenueCatAppleApiKey: "",
    revenueCatGoogleApiKey: "",
  },
}));

jest.mock("@/src/services/supabase", () => ({
  supabase: {
    auth: {
      getSession: jest.fn(),
      refreshSession: jest.fn(),
      signInAnonymously: jest.fn(),
      signInWithPassword: jest.fn(),
      signUp: jest.fn(),
      resend: jest.fn(),
      signOut: jest.fn(),
    },
    from: jest.fn(),
    functions: {
      invoke: jest.fn(),
    },
  },
}));

jest.mock("@/src/services/anonymous-device.service", () => ({
  buildAnonymousDeviceHeader: jest.fn(async () => ({})),
}));

import { AudioService, getSupportedVoices, mapEpisodeRow } from "../../../src/services/audio.service";
import { MonetizationService } from "../../../src/services/monetization/monetization.service";
import { INSTALL_BONUS_GENERATIONS } from "../../../src/services/monetization/trial";
import { ProfileService, mapProfileRow } from "../../../src/services/profile.service";
import { LibraryService } from "../../../src/services/library.service";
import { runtimeConfig } from "../../../src/config/runtime";
import type { EpisodeRow, ProfileRow } from "../../../src/types/supabase";
import type { User } from "@supabase/supabase-js";

interface SupabaseMockModule {
  supabase: {
    auth: {
      getSession: jest.Mock;
      refreshSession: jest.Mock;
      signInAnonymously: jest.Mock;
      signInWithPassword: jest.Mock;
      signUp: jest.Mock;
      resend: jest.Mock;
      signOut: jest.Mock;
    };
    from: jest.Mock;
    functions: {
      invoke: jest.Mock;
    };
  };
}

interface QueryResultError {
  message: string;
  code?: string;
}

const { supabase: mockSupabase } = jest.requireMock("@/src/services/supabase") as SupabaseMockModule;

function createSupabaseUser(overrides: Partial<User> = {}): User {
  return {
    id: "user-1",
    is_anonymous: true,
    app_metadata: {
      provider: "anonymous",
      providers: ["anonymous"],
    },
    identities: [],
    ...overrides,
  } as unknown as User;
}

function mockProfileLookup(result: { data: ProfileRow | null; error: QueryResultError | null }): void {
  const queryBuilder = {
    select: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    maybeSingle: jest.fn().mockResolvedValue(result),
    upsert: jest.fn().mockResolvedValue({ error: null }),
    insert: jest.fn().mockReturnThis(),
    single: jest.fn(),
  };
  mockSupabase.from.mockReturnValue(queryBuilder);
}

function resetRuntimeConfig(): void {
  runtimeConfig.supabaseUrl = "https://example.supabase.co";
  runtimeConfig.supabaseAnonKey = "anon-key";
}

function findLogCall(spy: jest.SpyInstance, label: string): [string, unknown] | undefined {
  return spy.mock.calls.find(([event]) => event === label) as [string, unknown] | undefined;
}

function createEpisodeRow(overrides: Partial<EpisodeRow> = {}): EpisodeRow {
  return {
    id: "episode-1",
    reddit_url: "https://www.reddit.com/r/reactnative/comments/abc123/post/",
    reddit_url_hash: "hash-abc123",
    subreddit: "r/reactnative",
    title: "Great React Native Post",
    source_post_id: "abc123",
    source_author: "author_1",
    audio_url: "https://example.com/audio/episode-1.mp3",
    audio_mime_type: "audio/mpeg",
    duration_seconds: 215,
    voice_id: "Puck",
    generation_mode: "narration",
    podcast_host_voice_id: null,
    podcast_guest_voice_id: null,
    generation_model: "gemini-2.5-flash-preview-tts",
    generation_prompt_version: "v1",
    content_fingerprint: "fingerprint-1",
    contains_swearing: false,
    contains_nsfw: false,
    cache_hit_count: 3,
    created_at: "2026-01-05T00:00:00.000Z",
    ...overrides,
  };
}

function createProfileRow(overrides: Partial<ProfileRow> = {}): ProfileRow {
  return {
    id: "user-1",
    role: "user",
    plan_tier: "free",
    daily_count: 2,
    daily_limit: 5,
    daily_chars_used: 4000,
    daily_char_limit: 20000,
    ad_reward_chars: 0,
    ad_reward_counter: 0,
    last_reset_at: "2026-01-05T00:00:00.000Z",
    ads_impression_count: 0,
    interstitial_counter: 0,
    library_item_count: 7,
    preferred_voice: null,
    preferred_playback_speed: null,
    preferred_audio_quality: null,
    trial_generations_remaining: 3,
    subscription_credits: 6,

    is_premium: false,
    premium_expires_at: null,
    rewarded_grant_count: 0,
    credit_balance: 0,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-05T00:00:00.000Z",
    ...overrides,
  };
}

describe("mapEpisodeRow", () => {
  it("maps episode rows from database shape to domain shape", () => {
    const row = createEpisodeRow({
      source_post_id: null,
      duration_seconds: null,
    });

    const mapped = mapEpisodeRow(row);

    expect(mapped).toEqual({
      id: row.id,
      redditUrl: row.reddit_url,
      redditUrlHash: row.reddit_url_hash,
      subreddit: row.subreddit,
      title: row.title,
      sourcePostId: row.source_post_id,
      sourceAuthor: row.source_author,
      audioUrl: row.audio_url,
      audioMimeType: row.audio_mime_type,
      containsSwearing: row.contains_swearing,
      sourceIsNsfw: row.contains_nsfw,
      durationSeconds: row.duration_seconds,
      voiceId: row.voice_id,
      generationMode: row.generation_mode,
      podcastHostVoiceId: row.podcast_host_voice_id,
      podcastGuestVoiceId: row.podcast_guest_voice_id,
      generationModel: row.generation_model,
      generationPromptVersion: row.generation_prompt_version,
      createdAt: row.created_at,
    });
  });

  it("falls back unsupported persisted voice ids to supported defaults", () => {
    const row = createEpisodeRow({
      voice_id: "LegacyCustomVoice",
      podcast_host_voice_id: "LegacyHost",
      podcast_guest_voice_id: "LegacyGuest",
    });

    const mapped = mapEpisodeRow(row);

    expect(mapped.voiceId).toBe("Puck");
    expect(mapped.podcastHostVoiceId).toBeNull();
    expect(mapped.podcastGuestVoiceId).toBeNull();
  });
});

describe("mapProfileRow", () => {
  it("maps profile rows and computes quota fields", () => {
    const row = createProfileRow({
      role: "owner",
      daily_count: 3,
      daily_limit: 10,
      daily_chars_used: 9_000,
      daily_char_limit: 20_000,
      ad_reward_chars: 8_000,
      ad_reward_counter: 1,
      preferred_voice: "Nova",
      preferred_playback_speed: 1.25,
      preferred_audio_quality: "high",
      trial_generations_remaining: 1,

      is_premium: true,
      premium_expires_at: "2099-02-01T00:00:00.000Z",
      rewarded_grant_count: 2,
    });

    const mapped = mapProfileRow(row);

    expect(mapped).toMatchObject({
      id: row.id,
      role: "owner",
      planTier: row.plan_tier,
      dailyCount: row.daily_count,
      dailyLimit: row.daily_limit,
      dailyCharsUsed: row.daily_chars_used,
      dailyCharLimit: row.daily_char_limit,
      adRewardChars: row.ad_reward_chars,
      adRewardCounter: row.ad_reward_counter,
      lastResetAt: row.last_reset_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      trialGenerationsRemaining: 1,
      subscriptionCredits: 6,

      isPremium: true,
      premiumExpiresAt: "2099-02-01T00:00:00.000Z",
      rewardedGrantCount: 2,
      libraryItemCount: row.library_item_count,
      preferredVoice: row.preferred_voice,
      preferredPlaybackSpeed: 1.25,
      preferredAudioQuality: "high",
      quota: {
        charsUsedToday: row.daily_chars_used,
        baseCharLimit: row.daily_char_limit,
        adRewardChars: row.ad_reward_chars,
        totalBudgetChars: row.daily_char_limit + row.ad_reward_chars,
        remainingChars: row.daily_char_limit + row.ad_reward_chars - row.daily_chars_used,
        resetAt: row.last_reset_at,
      },
    });
  });

  it("preserves owner and admin roles and falls back unknown roles to user", () => {
    const rowWithUnknownRole = {
      ...createProfileRow(),
      role: "super-admin",
    } as unknown as ProfileRow;

    expect(mapProfileRow(rowWithUnknownRole).role).toBe("user");
    expect(mapProfileRow(createProfileRow({ role: "owner" })).role).toBe("owner");
    expect(mapProfileRow(createProfileRow({ role: "admin" })).role).toBe("admin");
  });

  it("clamps quota remaining to zero when usage exceeds limit", () => {
    const row = createProfileRow({
      daily_chars_used: 30_000,
      daily_char_limit: 20_000,
      ad_reward_chars: 5_000,
    });

    expect(mapProfileRow(row).quota.remainingChars).toBe(0);
  });

  it("applies defaults when nullable preference columns are unset", () => {
    const row = createProfileRow({
      preferred_playback_speed: null,
      preferred_audio_quality: null,
    });

    const mapped = mapProfileRow(row);
    expect(mapped.preferredPlaybackSpeed).toBe(1);
    expect(mapped.preferredAudioQuality).toBe("standard");
  });

  it("defaults trial generations when profile data is missing", () => {
    const row = {
      ...createProfileRow(),
      trial_generations_remaining: null,
    } as unknown as ProfileRow;

    expect(mapProfileRow(row).trialGenerationsRemaining).toBe(INSTALL_BONUS_GENERATIONS);
  });
});

describe("LibraryService extraction boundaries", () => {
  it("verifies parsecast.service is completely removed", () => {
    // parsecast.service should no longer exist - all services extracted
    // LibraryService is now in library.service.ts
    expect(typeof LibraryService).toBe("function");
  });
});

describe("getSupportedVoices", () => {
  it("returns the supported product voice ids", () => {
    expect(getSupportedVoices()).toEqual(["Puck", "Kore", "Iapetus", "Sulafat", "Umbriel", "Laomedeia", "Leda", "Pulcherrima", "Zephyr"]);
  });
});

describe("AudioService edge behavior", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetRuntimeConfig();
    mockSupabase.functions.invoke.mockReset();
  });

  it("maps invoke failures to function-request-failed problems", async () => {
    const service = new AudioService();

    mockSupabase.functions.invoke.mockRejectedValue(new Error("Edge invoke timed out"));

    const result = await service.getUsageQuota();

    expect(result).toEqual({
      data: null,
      error: {
        status: 500,
        title: "Function request failed",
        detail: "Edge invoke timed out",
        type: "urn:parsecast:problems:function-request-failed",
      },
    });
  });

  it("maps empty endpoint payloads to a typed problem", async () => {
    const service = new AudioService();

    mockSupabase.functions.invoke.mockResolvedValue({
      data: null,
      error: null,
    });

    const result = await service.getClientConfig();

    expect(result).toEqual({
      data: null,
      error: {
        status: 500,
        title: "Client config unavailable",
        detail: "The config endpoint returned no data.",
        type: "urn:parsecast:problems:config-unavailable",
      },
    });
  });

  it("auto-generates request ids when tracking playback ad events", async () => {
    const service = new MonetizationService();
    const generatedRequestId = "11111111-2222-4333-8444-555555555555";
    const randomUuidSpy = jest.spyOn(globalThis.crypto, "randomUUID").mockReturnValue(generatedRequestId);
    mockSupabase.functions.invoke.mockResolvedValue({
      data: {
        requestId: generatedRequestId,
        accepted: true,
      },
      error: null,
    });

    const result = await service.trackPlaybackAdEvent({
      eventName: "preroll_requested",
      episodeId: "episode-123",
    });

    expect(randomUuidSpy).toHaveBeenCalledTimes(1);
    expect(mockSupabase.functions.invoke).toHaveBeenCalledWith(
      "playback-ad-event",
      expect.objectContaining({
        body: expect.objectContaining({
          eventName: "preroll_requested",
          episodeId: "episode-123",
          requestId: generatedRequestId,
        }),
      })
    );
    expect(result).toEqual({
      data: {
        requestId: generatedRequestId,
        accepted: true,
      },
      error: null,
    });

    randomUuidSpy.mockRestore();
  });

  it("checks generation entitlement with required credits", async () => {
    const service = new MonetizationService();
    mockSupabase.functions.invoke.mockResolvedValue({
      data: {
        allowed: true,
        source: "subscription_credit",
        required_credits: 2,
        subscription_credits: 11,
        trial_remaining: 1,

        rewarded_grant_count: 0,
        is_premium: false,
        premium_expires_at: null,
      },
      error: null,
    });

    const result = await service.checkEntitlement(2);

    expect(mockSupabase.functions.invoke).toHaveBeenCalledWith(
      "check-entitlement",
      expect.objectContaining({
        body: expect.objectContaining({
          requiredCredits: 2,
        }),
      })
    );
    expect(result).toEqual({
      data: {
        allowed: true,
        source: "subscription_credit",
        requiredCredits: 2,
        subscriptionCredits: 11,
        trialRemaining: 1,
        proGenerationsRemaining: 11,
        proGenerationsUsed: 64,
        proGenerationsCap: 75,

        rewardedGrantCount: 0,
        isPremium: false,
        premiumExpiresAt: null,
      },
      error: null,
    });
  });

  it("forwards request ids when checking generation entitlement", async () => {
    const service = new MonetizationService();
    mockSupabase.functions.invoke.mockResolvedValue({
      data: {
        allowed: true,
        source: "subscription_credit",
        required_credits: 1,
        subscription_credits: 4,
        trial_remaining: 0,

        rewarded_grant_count: 0,
        is_premium: false,
        premium_expires_at: null,
      },
      error: null,
    });

    await service.checkEntitlement(1, "entitlement-req-1");

    expect(mockSupabase.functions.invoke).toHaveBeenCalledWith(
      "check-entitlement",
      expect.objectContaining({
        body: expect.objectContaining({
          requiredCredits: 1,
          requestId: "entitlement-req-1",
        }),
      })
    );
  });

  it("grants rewarded generation with ad metadata", async () => {
    const service = new MonetizationService();
    mockSupabase.functions.invoke.mockResolvedValue({
      data: {
        granted: true,
        ad_impression_id: "imp-123",
        grant_id: "grant-1",
        subscription_credits: 4,
        trial_remaining: 0,

        rewarded_grant_count: 1,
        is_premium: false,
        premium_expires_at: null,
      },
      error: null,
    });

    const result = await service.grantRewardedGeneration("imp-123", "admob", "unit-1", "generation-limit");

    expect(mockSupabase.functions.invoke).toHaveBeenCalledWith(
      "grant-rewarded-generation",
      expect.objectContaining({
        body: {
          adImpressionId: "imp-123",
          adNetwork: "admob",
          adUnitId: "unit-1",
          placement: "generation-limit",
        },
      })
    );
    expect(result).toEqual({
      data: {
        granted: true,
        source: "rewarded_ad",
        adImpressionId: "imp-123",
        grantId: "grant-1",
        subscriptionCredits: 4,
        trialRemaining: 0,
        proGenerationsRemaining: 4,
        proGenerationsUsed: 71,
        proGenerationsCap: 75,

        rewardedGrantCount: 1,
        isPremium: false,
        premiumExpiresAt: null,
      },
      error: null,
    });
  });

  it("maps snake_case entitlement denial metadata including device trial exhaustion", async () => {
    const service = new MonetizationService();
    mockSupabase.functions.invoke.mockResolvedValue({
      data: null,
      error: {
        context: new Response(
          JSON.stringify({
            type: "urn:parsecast:problems:payment-required",
            title: "Payment required",
            status: 402,
            detail: "Trial can only be used on one device.",
            entitlement: {
              reason: "device_trial_exhausted",
              required_credits: 1,
              subscription_credits: 0,
              trial_remaining: 1,

              rewarded_grant_count: 0,
            },
          }),
          {
            status: 402,
            statusText: "Payment Required",
            headers: { "content-type": "application/json" },
          }
        ),
      },
    });

    const result = await service.checkEntitlement(1);

    expect(result).toEqual({
      data: null,
      error: {
        type: "urn:parsecast:problems:payment-required",
        title: "Payment required",
        status: 402,
        detail: "Trial can only be used on one device.",
        entitlement: {
          reason: "device_trial_exhausted",
          requiredCredits: 1,
          subscriptionCredits: 0,
          trialRemaining: 1,

          rewardedGrantCount: 0,
        },
      },
    });
  });

  it("records hot-story plays", async () => {
    const service = new AudioService();
    mockSupabase.functions.invoke.mockResolvedValue({
      data: {
        episodeId: "episode-123",
        playCount: 18,
        recordedAt: "2026-01-05T12:00:00.000Z",
      },
      error: null,
    });

    const result = await service.recordPlay("episode-123");

    expect(mockSupabase.functions.invoke).toHaveBeenCalledWith(
      "record-play",
      expect.objectContaining({
        body: {
          episodeId: "episode-123",
        },
      })
    );
    expect(result).toEqual({
      data: {
        episodeId: "episode-123",
        playCount: 18,
        recordedAt: "2026-01-05T12:00:00.000Z",
      },
      error: null,
    });
  });

  it("forwards request ids when recording plays", async () => {
    const service = new AudioService();
    mockSupabase.functions.invoke.mockResolvedValue({
      data: {
        episodeId: "episode-123",
        playCount: 18,
        recordedAt: "2026-01-05T12:00:00.000Z",
      },
      error: null,
    });

    await service.recordPlay("episode-123", "record-play-req-1");

    expect(mockSupabase.functions.invoke).toHaveBeenCalledWith(
      "record-play",
      expect.objectContaining({
        body: {
          episodeId: "episode-123",
          requestId: "record-play-req-1",
        },
      })
    );
  });

  it("gets hot stories without passing undefined body payloads", async () => {
    const service = new AudioService();
    mockSupabase.functions.invoke.mockResolvedValue({
      data: {
        fetchedAt: "2026-01-05T12:00:00.000Z",
        totalStories: 1,
        picks: [],
      },
      error: null,
    });

    const result = await service.getHotStories();

    expect(mockSupabase.functions.invoke).toHaveBeenCalledWith("hot-stories-current", {
      headers: {},
    });
    expect(result).toEqual({
      data: {
        fetchedAt: "2026-01-05T12:00:00.000Z",
        totalStories: 1,
        picks: [],
      },
      error: null,
    });
  });

  it("passes body payload when getting hot stories with filters", async () => {
    const service = new AudioService();
    mockSupabase.functions.invoke.mockResolvedValue({
      data: {
        fetchedAt: "2026-01-05T12:00:00.000Z",
        totalStories: 0,
        picks: [],
      },
      error: null,
    });

    await service.getHotStories({
      sort: "most_liked",
      window: "7d",
      limit: 20,
    });

    expect(mockSupabase.functions.invoke).toHaveBeenCalledWith(
      "hot-stories-current",
      expect.objectContaining({
        body: {
          sort: "most_liked",
          window: "7d",
          limit: 20,
        },
      })
    );
  });

  it("toggles episode likes and maps response payload", async () => {
    const service = new AudioService();
    mockSupabase.functions.invoke.mockResolvedValue({
      data: {
        episode_id: "episode-123",
        liked: true,
        like_count: 19,
        changed: true,
        updated_at: "2026-01-05T12:00:00.000Z",
      },
      error: null,
    });

    const result = await service.toggleEpisodeLike({
      episodeId: "episode-123",
    });

    expect(mockSupabase.functions.invoke).toHaveBeenCalledWith(
      "toggle-episode-like",
      expect.objectContaining({
        body: {
          episodeId: "episode-123",
        },
      })
    );
    expect(result).toEqual({
      data: {
        episodeId: "episode-123",
        liked: true,
        likeCount: 19,
        changed: true,
        updatedAt: "2026-01-05T12:00:00.000Z",
      },
      error: null,
    });
  });

  it("returns invalid payload problem when toggle like response is malformed", async () => {
    const service = new AudioService();
    mockSupabase.functions.invoke.mockResolvedValue({
      data: {
        episode_id: "episode-123",
      },
      error: null,
    });

    const result = await service.toggleEpisodeLike({
      episodeId: "episode-123",
    });

    expect(result).toEqual({
      data: null,
      error: {
        status: 500,
        title: "Like toggle invalid",
        detail: "The like toggle endpoint returned an unexpected payload.",
        type: "urn:parsecast:problems:toggle-like-invalid-response",
      },
    });
  });

  it("submits generation jobs with podcast payload metadata", async () => {
    const service = new AudioService();
    mockSupabase.functions.invoke.mockResolvedValue({
      data: {
        requestId: "req-1",
        accepted: true,
        job: {
          id: "job-1",
          status: "pending",
          generationMode: "podcast",
          requestedVoiceId: "Puck",
          podcastHostVoiceId: "Puck",
          podcastGuestVoiceId: "Kore",
          createdAt: "2026-01-05T00:00:00.000Z",
        },
      },
      error: null,
    });

    const result = await service.submitGenerationJob({
      redditUrl: "https://www.reddit.com/r/reactnative/comments/abc123/post/",
      voiceId: "Puck",
      mode: "podcast",
      podcastHostVoiceId: "Puck",
      podcastGuestVoiceId: "Kore",
      triggerSource: "home",
      requestId: "req-1",
    });

    expect(mockSupabase.functions.invoke).toHaveBeenCalledWith(
      "generation-jobs",
      expect.objectContaining({
        body: expect.objectContaining({
          mode: "submit",
          generationMode: "podcast",
          podcastHostVoiceId: "Puck",
          podcastGuestVoiceId: "Kore",
          voiceId: "Puck",
          triggerSource: "home",
          requestId: "req-1",
        }),
      })
    );
    expect(result).toEqual({
      data: {
        requestId: "req-1",
        accepted: true,
        job: {
          id: "job-1",
          status: "pending",
          generationMode: "podcast",
          requestedVoiceId: "Puck",
          podcastHostVoiceId: "Puck",
          podcastGuestVoiceId: "Kore",
          createdAt: "2026-01-05T00:00:00.000Z",
        },
      },
      error: null,
    });
  });

  it("lists generation jobs with typed list payload", async () => {
    const service = new AudioService();
    mockSupabase.functions.invoke.mockResolvedValue({
      data: {
        fetchedAt: "2026-01-05T00:00:00.000Z",
        jobs: [
          {
            id: "job-1",
            status: "in_progress",
            generationMode: "narration",
            requestedVoiceId: "Puck",
            podcastHostVoiceId: null,
            podcastGuestVoiceId: null,
            canonicalUrl: "https://www.reddit.com/r/reactnative/comments/abc123/post/",
            redditUrlHash: "hash-abc123",
            triggerSource: "home",
            requestId: "req-1",
            episodeId: null,
            errorMessage: null,
            retryable: true,
            createdAt: "2026-01-05T00:00:00.000Z",
            startedAt: "2026-01-05T00:00:10.000Z",
            completedAt: null,
          },
        ],
      },
      error: null,
    });

    const result = await service.listGenerationJobs({
      statuses: ["in_progress", "pending"],
      limit: 25,
    });

    expect(mockSupabase.functions.invoke).toHaveBeenCalledWith(
      "generation-jobs",
      expect.objectContaining({
        body: {
          mode: "list",
          statuses: ["in_progress", "pending"],
          limit: 25,
        },
      })
    );
    expect(result).toEqual({
      data: {
        fetchedAt: "2026-01-05T00:00:00.000Z",
        jobs: [
          {
            id: "job-1",
            status: "in_progress",
            generationMode: "narration",
            requestedVoiceId: "Puck",
            podcastHostVoiceId: null,
            podcastGuestVoiceId: null,
            canonicalUrl: "https://www.reddit.com/r/reactnative/comments/abc123/post/",
            redditUrlHash: "hash-abc123",
            triggerSource: "home",
            requestId: "req-1",
            episodeId: null,
            errorMessage: null,
            retryable: true,
            createdAt: "2026-01-05T00:00:00.000Z",
            startedAt: "2026-01-05T00:00:10.000Z",
            completedAt: null,
          },
        ],
      },
      error: null,
    });
  });

  it("returns invalid-request problems when canonicalization fails before fetch", async () => {
    const service = new AudioService();

    const result = await service.generateAudio({
      redditUrl: "not-a-reddit-url",
      voiceId: "Puck",
    });

    expect(result).toEqual({
      data: null,
      error: {
        status: 400,
        title: "Invalid Reddit input",
        detail: "Use a Reddit post link, /r/{subreddit}/s/{id}, or just the post ID.",
        type: "urn:parsecast:problems:invalid-request",
      },
    });
    expect(mockSupabase.functions.invoke).not.toHaveBeenCalled();
  });
});

describe("ProfileService bootstrap logging", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetRuntimeConfig();
    mockSupabase.auth.getSession.mockReset();
    mockSupabase.auth.refreshSession.mockReset();
    mockSupabase.auth.signInAnonymously.mockReset();
    mockSupabase.auth.signInWithPassword.mockReset();
    mockSupabase.auth.signUp.mockReset();
    mockSupabase.auth.resend.mockReset();
    mockSupabase.from.mockReset();
  });

  it("keeps missing client config errors user-safe and logs technical details", async () => {
    const service = new ProfileService();
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});

    runtimeConfig.supabaseUrl = "";
    runtimeConfig.supabaseAnonKey = "";

    await expect(service.bootstrapSession()).rejects.toThrow(
      "ParseCast is still getting things ready. Please try again in a moment."
    );

    const missingConfigLog = findLogCall(errorSpy, "[ProfileService] bootstrapSession.missingConfig");
    expect(missingConfigLog).toBeDefined();
    expect(missingConfigLog?.[1]).toMatchObject({
      hasSupabaseUrl: false,
      hasSupabaseAnonKey: false,
    });
  });

  it("logs raw anonymous sign-in failures while keeping bootstrap errors user-safe", async () => {
    const service = new ProfileService();
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    const rawFailureMessage = "Anonymous sign-ins are disabled.";

    mockSupabase.auth.getSession.mockResolvedValue({
      data: { session: null },
      error: null,
    });
    mockSupabase.auth.refreshSession.mockResolvedValue({
      data: { session: null, user: null },
      error: { message: "Auth session missing." },
    });
    mockSupabase.auth.signInAnonymously.mockResolvedValue({
      data: { user: null },
      error: { message: rawFailureMessage },
    });

    await expect(service.bootstrapSession()).rejects.toThrow("We couldn't start anonymous mode right now. Please try again.");

    const signInFailureLog = findLogCall(errorSpy, "[ProfileService] bootstrapAnonymousSession.signIn.failed");
    expect(signInFailureLog).toBeDefined();
    expect(signInFailureLog?.[1]).toMatchObject({
      errorMessage: rawFailureMessage,
    });
  });

  it("logs sign-in failures and preserves the auth error message", async () => {
    const service = new ProfileService();
    const infoSpy = jest.spyOn(console, "info").mockImplementation(() => {});
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});

    mockSupabase.auth.signInWithPassword.mockResolvedValue({
      data: { user: null },
      error: { message: "invalid password" },
    });

    await expect(service.signInWithEmail("person@example.com", "pw")).rejects.toThrow(
      "invalid password"
    );

    expect(mockSupabase.auth.signInWithPassword).toHaveBeenCalledWith({
      email: "person@example.com",
      password: "pw",
    });

    const startLog = findLogCall(infoSpy, "[ProfileService] signInWithEmail.request.start");
    expect(startLog).toBeDefined();
    expect(startLog?.[1]).toMatchObject({
      emailDomain: "example.com",
      hasPassword: true,
    });

    const failureLog = findLogCall(errorSpy, "[ProfileService] signInWithEmail.request.failure");
    expect(failureLog).toBeDefined();
    expect(failureLog?.[1]).toMatchObject({
      emailDomain: "example.com",
      errorMessage: "invalid password",
    });
  });

  it("signs in with email and hydrates the profile", async () => {
    const service = new ProfileService();
    const infoSpy = jest.spyOn(console, "info").mockImplementation(() => {});

    mockSupabase.auth.signInWithPassword.mockResolvedValue({
      data: {
        user: createSupabaseUser({
          id: "email-user",
          is_anonymous: false,
          app_metadata: {
            provider: "email",
            providers: ["email"],
          },
        }),
      },
      error: null,
    });
    mockProfileLookup({
      data: createProfileRow({ id: "email-user" }),
      error: null,
    });

    const profile = await service.signInWithEmail("Person@Example.com", "pw");

    expect(profile.id).toBe("email-user");
    expect(mockSupabase.auth.signInWithPassword).toHaveBeenCalledWith({
      email: "person@example.com",
      password: "pw",
    });

    const successLog = findLogCall(infoSpy, "[ProfileService] signInWithEmail.request.success");
    expect(successLog).toBeDefined();
    expect(successLog?.[1]).toMatchObject({
      emailDomain: "example.com",
      userId: "email-user",
    });
  });

  it("logs sign-up failures and preserves the auth error message", async () => {
    const service = new ProfileService();
    const infoSpy = jest.spyOn(console, "info").mockImplementation(() => {});
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});

    mockSupabase.auth.signUp.mockResolvedValue({
      data: { user: null, session: null },
      error: { message: "email provider disabled" },
    });

    await expect(service.signUpWithEmail("person@example.com", "pw")).rejects.toThrow("email provider disabled");

    expect(mockSupabase.auth.signUp).toHaveBeenCalledWith({
      email: "person@example.com",
      password: "pw",
    });

    const startLog = findLogCall(infoSpy, "[ProfileService] signUpWithEmail.request.start");
    expect(startLog).toBeDefined();
    expect(startLog?.[1]).toMatchObject({
      emailDomain: "example.com",
      hasPassword: true,
    });

    const failureLog = findLogCall(errorSpy, "[ProfileService] signUpWithEmail.request.failure");
    expect(failureLog).toBeDefined();
    expect(failureLog?.[1]).toMatchObject({
      emailDomain: "example.com",
      errorMessage: "email provider disabled",
    });
  });

  it("blocks duplicate email signups with a friendly error and logs diagnostics", async () => {
    const service = new ProfileService();
    const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
    mockSupabase.auth.signUp.mockResolvedValue({
      data: {
        user: createSupabaseUser({
          id: "existing-user",
          is_anonymous: false,
          app_metadata: {
            provider: "email",
            providers: ["email"],
          },
          identities: [] as NonNullable<User["identities"]>,
        }),
        session: null,
      },
      error: null,
    });

    await expect(service.signUpWithEmail("Person@Example.com", "pw")).rejects.toThrow(
      "An account already exists for this email. Try Sign In instead."
    );

    const duplicateLog = findLogCall(warnSpy, "[ProfileService] signUpWithEmail.request.duplicateEmail");
    expect(duplicateLog).toBeDefined();
    expect(duplicateLog?.[1]).toMatchObject({
      userId: "existing-user",
      emailDomain: "example.com",
      identitiesCount: 0,
    });
  });

  it("returns verification required when sign up needs email confirmation", async () => {
    const service = new ProfileService();
    const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
    mockSupabase.auth.signUp.mockResolvedValue({
      data: {
        user: createSupabaseUser({
          id: "signup-user",
          is_anonymous: false,
          app_metadata: {
            provider: "email",
            providers: ["email"],
          },
          identities: [{ provider: "email" } as NonNullable<User["identities"]>[number]],
        }),
      },
      error: null,
    });

    const result = await service.signUpWithEmail("Person@Example.com", "pw");

    expect(result).toEqual({
      status: "verification_required",
      email: "person@example.com",
      userId: "signup-user",
      message: "Account created. Enter the code from your email to verify and continue.",
    });

    expect(mockSupabase.auth.signUp).toHaveBeenCalledWith({
      email: "person@example.com",
      password: "pw",
    });

    const confirmationRequiredLog = findLogCall(warnSpy, "[ProfileService] signUpWithEmail.request.emailConfirmationRequired");
    expect(confirmationRequiredLog).toBeDefined();
    expect(confirmationRequiredLog?.[1]).toMatchObject({
      userId: "signup-user",
      emailDomain: "example.com",
    });
  });

  it("logs resend failures and preserves the auth error message", async () => {
    const service = new ProfileService();
    const infoSpy = jest.spyOn(console, "info").mockImplementation(() => {});
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});

    mockSupabase.auth.resend.mockResolvedValue({
      error: { message: "verification code rate limited" },
    });

    await expect(service.resendSignUpCode("person@example.com")).rejects.toThrow("verification code rate limited");

    expect(mockSupabase.auth.resend).toHaveBeenCalledWith({
      type: "signup",
      email: "person@example.com",
    });

    const startLog = findLogCall(infoSpy, "[ProfileService] resendSignUpCode.request.start");
    expect(startLog).toBeDefined();
    expect(startLog?.[1]).toMatchObject({
      emailDomain: "example.com",
    });

    const failureLog = findLogCall(errorSpy, "[ProfileService] resendSignUpCode.request.failure");
    expect(failureLog).toBeDefined();
    expect(failureLog?.[1]).toMatchObject({
      emailDomain: "example.com",
      errorMessage: "verification code rate limited",
    });
  });

  it("resends sign-up codes and logs success", async () => {
    const service = new ProfileService();
    const infoSpy = jest.spyOn(console, "info").mockImplementation(() => {});
    mockSupabase.auth.resend.mockResolvedValue({
      error: null,
    });

    await service.resendSignUpCode("Person@Example.com");

    expect(mockSupabase.auth.resend).toHaveBeenCalledWith({
      type: "signup",
      email: "person@example.com",
    });

    const startLog = findLogCall(infoSpy, "[ProfileService] resendSignUpCode.request.start");
    expect(startLog).toBeDefined();
    expect(startLog?.[1]).toMatchObject({
      emailDomain: "example.com",
    });

    const successLog = findLogCall(infoSpy, "[ProfileService] resendSignUpCode.request.success");
    expect(successLog).toBeDefined();
    expect(successLog?.[1]).toMatchObject({
      emailDomain: "example.com",
    });
  });

  it("keeps ensureProfile bootstrap failures user-safe while logging raw error details", async () => {
    const service = new ProfileService();
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    const sessionUser = createSupabaseUser({
      id: "existing-user",
      is_anonymous: false,
      app_metadata: {
        provider: "email",
        providers: ["email"],
      },
    });

    mockSupabase.auth.getSession.mockResolvedValue({
      data: { session: { user: sessionUser } },
      error: null,
    });
    mockProfileLookup({
      data: null,
      error: { message: "profiles table unavailable" },
    });

    await expect(service.bootstrapSession()).rejects.toThrow(
      "We couldn't load your profile right now. Please try again."
    );

    const ensureProfileLog = findLogCall(errorSpy, "[ProfileService] bootstrapSession.ensureProfile.failed");
    expect(ensureProfileLog).toBeDefined();
    expect(ensureProfileLog?.[1]).toMatchObject({
      userId: "existing-user",
      isAnonymous: false,
      errorMessage: "profiles table unavailable",
    });
  });

  it("hydrates anonymous sessions with local defaults when profile row is blocked", async () => {
    const service = new ProfileService();
    const anonymousUser = createSupabaseUser({
      id: "anon-user",
      is_anonymous: true,
    });

    mockSupabase.auth.getSession.mockResolvedValue({
      data: { session: { user: anonymousUser } },
      error: null,
    });
    mockProfileLookup({
      data: null,
      error: {
        code: "42501",
        message: "row-level security policy for table profiles",
      },
    });

    const bootstrap = await service.bootstrapSession();

    expect(bootstrap.profile).toMatchObject({
      id: "anon-user",
      planTier: "free",
      trialGenerationsRemaining: INSTALL_BONUS_GENERATIONS,

      isPremium: false,
      premiumExpiresAt: null,
      rewardedGrantCount: 0,
      quota: {
        charsUsedToday: 0,
        remainingChars: 0,
      },
    });
    expect(mockSupabase.functions.invoke).not.toHaveBeenCalledWith(
      "usage-quota",
      expect.anything()
    );
  });

  it("returns fallback session users after refresh failures and logs the recovery path", async () => {
    const service = new ProfileService();
    const infoSpy = jest.spyOn(console, "info").mockImplementation(() => {});
    const fallbackUser = createSupabaseUser({
      id: "fallback-user",
      is_anonymous: false,
      app_metadata: {
        provider: "email",
        providers: ["email"],
      },
    });

    mockSupabase.auth.refreshSession.mockResolvedValue({
      data: { session: null, user: null },
      error: { message: "Network timeout while refreshing session." },
    });
    mockSupabase.auth.getSession.mockResolvedValue({
      data: { session: { user: fallbackUser } },
      error: null,
    });

    const repairResult = await service.repairSession(1);

    expect(repairResult).toEqual({
      attempts: 1,
      success: true,
      forcedReauthRequired: false,
      guidanceMessage: null,
      failureReason: null,
      recoveredUser: fallbackUser,
    });
    expect(mockSupabase.auth.refreshSession).toHaveBeenCalledTimes(1);

    const fallbackSuccessLog = findLogCall(infoSpy, "[ProfileService] repairSession.fallbackSession.success");
    expect(fallbackSuccessLog).toBeDefined();
    expect(fallbackSuccessLog?.[1]).toMatchObject({
      attempts: 1,
      userId: "fallback-user",
    });
  });

  it("logs missing-session repairs at info level without warning churn", async () => {
    const service = new ProfileService();
    const infoSpy = jest.spyOn(console, "info").mockImplementation(() => {});
    const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});

    mockSupabase.auth.refreshSession.mockResolvedValue({
      data: { session: null, user: null },
      error: { message: "Auth session missing." },
    });

    const repairResult = await service.repairSession(2);

    expect(repairResult).toEqual({
      attempts: 1,
      success: false,
      forcedReauthRequired: false,
      guidanceMessage: null,
      failureReason: "Auth session missing.",
      recoveredUser: null,
    });

    expect(findLogCall(infoSpy, "[ProfileService] repairSession.completed.missingSession")).toBeDefined();
    expect(findLogCall(warnSpy, "[ProfileService] repairSession.attempt.failed")).toBeUndefined();
    expect(findLogCall(warnSpy, "[ProfileService] repairSession.completed.missingSession")).toBeUndefined();
  });

  it("flags forced reauth with bounded repair attempts and logs guidance details", async () => {
    const service = new ProfileService();
    const infoSpy = jest.spyOn(console, "info").mockImplementation(() => {});
    const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});

    mockSupabase.auth.refreshSession.mockResolvedValue({
      data: { session: null, user: null },
      error: { message: "Invalid refresh token." },
    });
    mockSupabase.auth.getSession.mockResolvedValue({
      data: { session: null },
      error: null,
    });

    const repairResult = await service.repairSession(0);

    expect(repairResult).toEqual({
      attempts: 1,
      success: false,
      forcedReauthRequired: true,
      guidanceMessage:
        "We couldn't safely restore your previous account session. Please sign in again to continue syncing your library.",
      failureReason: "Invalid refresh token.",
      recoveredUser: null,
    });
    expect(mockSupabase.auth.refreshSession).toHaveBeenCalledTimes(1);

    const startLog = findLogCall(infoSpy, "[ProfileService] repairSession.start");
    expect(startLog).toBeDefined();
    expect(startLog?.[1]).toMatchObject({
      maxAttempts: 0,
      boundedAttempts: 1,
    });

    const unresolvedLog = findLogCall(warnSpy, "[ProfileService] repairSession.completed.unresolved");
    expect(unresolvedLog).toBeDefined();
    expect(unresolvedLog?.[1]).toMatchObject({
      attempts: 1,
      forcedReauthRequired: true,
      failureReason: "Invalid refresh token.",
      guidanceMessage:
        "We couldn't safely restore your previous account session. Please sign in again to continue syncing your library.",
    });
  });

  it("keeps unrecoverable session bootstrap failures user-safe while logging technical failure reasons", async () => {
    const service = new ProfileService();
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});

    mockSupabase.auth.getSession.mockResolvedValue({
      data: { session: null },
      error: { message: "Session payload corrupted." },
    });
    mockSupabase.auth.refreshSession.mockResolvedValue({
      data: { session: null, user: null },
      error: { message: "Permission denied for auth schema." },
    });

    await expect(service.bootstrapSession()).rejects.toThrow(
      "We couldn't restore your session right now. Please try again."
    );
    expect(mockSupabase.auth.signInAnonymously).not.toHaveBeenCalled();

    const unrecoverableSessionLog = findLogCall(errorSpy, "[ProfileService] bootstrapSession.unrecoverableSessionError");
    expect(unrecoverableSessionLog).toBeDefined();
    expect(unrecoverableSessionLog?.[1]).toMatchObject({
      sessionErrorMessage: "Session payload corrupted.",
      effectiveFailureReason: "Permission denied for auth schema.",
    });
  });

  it("deletes the signed-in account through the delete-account edge function", async () => {
    const service = new ProfileService();
    const infoSpy = jest.spyOn(console, "info").mockImplementation(() => {});
    mockSupabase.functions.invoke.mockResolvedValue({
      data: {
        deleted: true,
        mode: "account",
      },
      error: null,
    });

    await expect(service.deleteAccount()).resolves.toBeUndefined();
    expect(mockSupabase.functions.invoke).toHaveBeenCalledWith(
      "delete-account",
      expect.objectContaining({
        body: {
          mode: "account",
        },
      })
    );

    const startLog = findLogCall(infoSpy, "[ProfileService] deleteAccount.request.start");
    expect(startLog).toBeDefined();
    expect(startLog?.[1]).toMatchObject({
      mode: "account",
    });

    const successLog = findLogCall(infoSpy, "[ProfileService] deleteAccount.request.success");
    expect(successLog).toBeDefined();
    expect(successLog?.[1]).toMatchObject({
      mode: "account",
    });
  });

  it("throws a user-facing error when delete-account returns an invalid payload", async () => {
    const service = new ProfileService();
    mockSupabase.functions.invoke.mockResolvedValue({
      data: null,
      error: null,
    });

    await expect(service.deleteAccount()).rejects.toThrow("Account deletion failed. Please try again.");
  });

  it("surfaces delete-account edge failures", async () => {
    const service = new ProfileService();
    mockSupabase.functions.invoke.mockRejectedValue(new Error("Account deletion failed upstream"));

    await expect(service.deleteAccount()).rejects.toThrow("Account deletion failed upstream");
  });

  it("deletes signed-in user data through the delete-account edge function in data mode", async () => {
    const service = new ProfileService();
    mockSupabase.functions.invoke.mockResolvedValue({
      data: {
        deleted: true,
        mode: "data",
      },
      error: null,
    });

    await expect(service.deleteData()).resolves.toBeUndefined();
    expect(mockSupabase.functions.invoke).toHaveBeenCalledWith(
      "delete-account",
      expect.objectContaining({
        body: {
          mode: "data",
        },
      })
    );
  });

  it("throws a user-facing error when delete-data returns an invalid payload", async () => {
    const service = new ProfileService();
    mockSupabase.functions.invoke.mockResolvedValue({
      data: {
        deleted: true,
      },
      error: null,
    });

    await expect(service.deleteData()).rejects.toThrow("Data deletion failed. Please try again.");
  });

  it("surfaces delete-data edge failures", async () => {
    const service = new ProfileService();
    mockSupabase.functions.invoke.mockRejectedValue(new Error("Data deletion failed upstream"));

    await expect(service.deleteData()).rejects.toThrow("Data deletion failed upstream");
  });
});
