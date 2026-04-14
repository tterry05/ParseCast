import { deriveHotStoriesFacetOptions, filterHotStoryCards, type HotStoriesFilterState } from "@/src/features/hot-stories/filters";
import { HOT_STORIES_AUTO_REFETCH_COOLDOWN_MS, shouldSkipHotStoriesAutoRefetch } from "@/src/features/hot-stories/refresh";
import type { HotStoryCardModel } from "@/src/features/hot-stories/hooks/useHotStoriesFeed";
import { useHotStoriesFeed } from "@/src/features/hot-stories/hooks/useHotStoriesFeed";
import { audioService, hasActiveSupabaseSession, subredditIconService } from "@/src/services";
import { useAppStore } from "@/src/store";
import type { UserProfile } from "@/src/types";
import { act, renderHook, waitFor } from "@testing-library/react-native";

let mockHotStoriesLogger: {
  debug: jest.Mock;
  info: jest.Mock;
  warn: jest.Mock;
  error: jest.Mock;
};

jest.mock("@/src/services", () => ({
  audioService: {
    getHotStories: jest.fn(),
    toggleEpisodeLike: jest.fn(),
  },
  subredditIconService: {
    getIconUrl: jest.fn(),
    getCachedIconUrl: jest.fn(),
  },
  hasActiveSupabaseSession: jest.fn(),
}));

jest.mock("@/src/utils/client-logger", () => ({
  createClientLogger: jest.fn(() => {
    if (!mockHotStoriesLogger) {
      mockHotStoriesLogger = {
        debug: jest.fn(),
        info: jest.fn(),
        warn: jest.fn(),
        error: jest.fn(),
      };
    }
    return mockHotStoriesLogger;
  }),
}));

function makeCard(overrides: Partial<HotStoryCardModel>): HotStoryCardModel {
  const baseCard: HotStoryCardModel = {
    key: "1",
    rank: 1,
    title: "Story",
    subreddit: "r/test",
    reason: "Trending now",
    cacheHitCount: 10,
    likeCount: 4,
    playCount: 12,
    likedByMe: false,
    trendScore: 10,
    ageHours: 2,
    createdAt: "2026-04-02T12:00:00.000Z",
    durationSeconds: 120,
    voiceId: "Puck",
    audioMimeType: "audio/wav",
    redditUrlHash: "abc123",
    episodeId: "ep1",
    redditUrl: "https://www.reddit.com/comments/abc123/",
    sourceAuthor: "alice",
    sourcePostId: "abc123",
    iconUrl: null,
    audioUrl: "https://example.com/audio.wav",
    generationMode: "narration",
    podcastHostVoiceId: null,
    podcastGuestVoiceId: null,
    containsSwearing: false,
  };

  return {
    ...baseCard,
    ...overrides,
  };
}

const defaultFilters: HotStoriesFilterState = {
  query: "",
  subreddit: "all",
  voiceId: "all",
  generationMode: "all",
  age: "all",
  sort: "popular",
};

const authenticatedProfile: UserProfile = {
  id: "user-1",
  role: "user",
  planTier: "free",
  dailyCount: 0,
  dailyLimit: 5,
  dailyCharsUsed: 0,
  dailyCharLimit: 20000,
  adRewardChars: 0,
  adRewardCounter: 0,
  lastResetAt: "2026-04-02T12:30:00.000Z",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  quota: {
    charsUsedToday: 0,
    baseCharLimit: 20000,
    adRewardChars: 0,
    totalBudgetChars: 20000,
    remainingChars: 20000,
    resetAt: "2026-04-02T12:30:00.000Z",
  },
  trialGenerationsRemaining: 0,
  subscriptionCredits: 0,
  isPremium: false,
  premiumExpiresAt: null,
  rewardedGrantCount: 0,
  libraryItemCount: 0,
  preferredVoice: null,
  preferredPlaybackSpeed: 1,
  preferredAudioQuality: "standard",
};

function makeHotStoriesResponse(overrides?: { likedByMe?: boolean; likeCount?: number }) {
  return {
    data: {
      fetchedAt: "2026-04-02T12:30:00.000Z",
      totalStories: 1,
      picks: [
        {
          rank: 1,
          title: "Story",
          subreddit: "r/test",
          reason: "Trending now",
          cacheHitCount: 10,
          likeCount: overrides?.likeCount ?? 4,
          playCount: 12,
          likedByMe: overrides?.likedByMe ?? false,
          trendScore: 10,
          ageHours: 2,
          createdAt: "2026-04-02T12:00:00.000Z",
          durationSeconds: 120,
          voiceId: "Puck",
          audioMimeType: "audio/wav",
          redditUrlHash: "abc123",
          episodeId: "ep1",
          redditUrl: "https://www.reddit.com/comments/abc123/",
          sourceAuthor: "alice",
          sourcePostId: "abc123",
          audioUrl: "https://example.com/audio.wav",
          generationMode: "narration",
          podcastHostVoiceId: null,
          podcastGuestVoiceId: null,
          generationModel: "model-a",
          generationPromptVersion: "v1",
        },
      ],
    },
    error: null,
  };
}

function createDeferred<T>() {
  let resolvePromise: ((value: T) => void) | null = null;
  const promise = new Promise<T>((resolve) => {
    resolvePromise = resolve;
  });

  return {
    promise,
    resolve: (value: T) => {
      if (!resolvePromise) {
        throw new Error("Deferred promise was not initialized.");
      }
      resolvePromise(value);
    },
  };
}

async function runPendingTimers(iterations = 8): Promise<void> {
  for (let index = 0; index < iterations; index += 1) {
    await act(async () => {
      jest.runOnlyPendingTimers();
      await Promise.resolve();
    });
  }
}

function getEventCalls(method: jest.Mock, eventName: string): unknown[][] {
  return method.mock.calls.filter(([event]) => event === eventName);
}

describe("hot stories filtering helpers", () => {
  const cards: HotStoryCardModel[] = [
    makeCard({
      key: "1",
      rank: 1,
      title: "TypeScript tips from power users",
      subreddit: "r/typescript",
      voiceId: "Puck",
      cacheHitCount: 140,
      trendScore: 82,
      ageHours: 9,
      createdAt: "2026-04-02T10:00:00.000Z",
      sourceAuthor: "alice",
    }),
    makeCard({
      key: "2",
      rank: 2,
      title: "React Native debugging checklist",
      subreddit: "r/reactnative",
      voiceId: "Kore",
      cacheHitCount: 98,
      trendScore: 91,
      ageHours: 36,
      createdAt: "2026-04-01T10:00:00.000Z",
      sourceAuthor: "bob",
    }),
    makeCard({
      key: "3",
      rank: 3,
      title: "Expo Router launch recap",
      subreddit: "r/expo",
      voiceId: "Umbriel",
      cacheHitCount: 20,
      trendScore: 34,
      ageHours: 120,
      createdAt: "2026-03-28T10:00:00.000Z",
      sourceAuthor: "carol",
    }),
  ];

  it("builds facet options from available card metadata", () => {
    expect(deriveHotStoriesFacetOptions(cards)).toEqual({
      subreddits: ["r/expo", "r/reactnative", "r/typescript"],
      voices: ["Kore", "Puck", "Umbriel"],
      generationModes: ["narration"],
    });
  });

  it("filters by query, subreddit, voice, and age", () => {
    const filtered = filterHotStoryCards(cards, {
      ...defaultFilters,
      query: "debugging",
      subreddit: "r/reactnative",
      voiceId: "Kore",
      age: "3d",
    });

    expect(filtered).toHaveLength(1);
    expect(filtered[0]?.key).toBe("2");
  });

  it("preserves swearing information for use by app-level filtering", () => {
    const filtered = filterHotStoryCards(
      [
        makeCard({ key: "safe", title: "Safe story", containsSwearing: false }),
        makeCard({ key: "flagged", title: "Flagged story", containsSwearing: true }),
      ],
      {
        ...defaultFilters,
      }
    );

    // Both cards pass through - swearing filtering happens at app level via settings
    expect(filtered).toHaveLength(2);
    const safeCard = filtered.find((card) => card.key === "safe");
    const flaggedCard = filtered.find((card) => card.key === "flagged");
    expect(safeCard?.containsSwearing).toBe(false);
    expect(flaggedCard?.containsSwearing).toBe(true);
  });

  it("sorts by trending and newest as expected", () => {
    const trending = filterHotStoryCards(cards, {
      ...defaultFilters,
      sort: "trending",
    });
    expect(trending.map((card) => card.key)).toEqual(["2", "1", "3"]);

    const newest = filterHotStoryCards(cards, {
      ...defaultFilters,
      sort: "newest",
    });
    expect(newest.map((card) => card.key)).toEqual(["1", "2", "3"]);
  });

  it("skips auto refetch when the last successful fetch is within cooldown", () => {
    const nowMs = Date.parse("2026-04-02T12:30:00.000Z");
    const recentFetchAt = new Date(nowMs - HOT_STORIES_AUTO_REFETCH_COOLDOWN_MS + 1000).toISOString();
    expect(shouldSkipHotStoriesAutoRefetch(recentFetchAt, nowMs)).toBe(true);
  });

  it("allows auto refetch when cooldown elapsed or timestamp invalid", () => {
    const nowMs = Date.parse("2026-04-02T12:30:00.000Z");
    const staleFetchAt = new Date(nowMs - HOT_STORIES_AUTO_REFETCH_COOLDOWN_MS - 1000).toISOString();
    expect(shouldSkipHotStoriesAutoRefetch(staleFetchAt, nowMs)).toBe(false);
    expect(shouldSkipHotStoriesAutoRefetch("not-a-date", nowMs)).toBe(false);
    expect(shouldSkipHotStoriesAutoRefetch(null, nowMs)).toBe(false);
  });
});

describe("useHotStoriesFeed cache behavior", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-04-02T12:30:00.000Z"));
    useAppStore.getState().setUserSession({
      userId: "user-1",
      isAnonymous: false,
      profile: authenticatedProfile,
    });
    useAppStore.getState().setBootstrapStatus("ready");
    (subredditIconService.getIconUrl as jest.Mock).mockResolvedValue("https://example.com/icon.png");
    (subredditIconService.getCachedIconUrl as jest.Mock).mockReturnValue(null);
    (hasActiveSupabaseSession as jest.Mock).mockResolvedValue(true);
    (audioService.toggleEpisodeLike as jest.Mock).mockResolvedValue({
      data: {
        episodeId: "ep1",
        liked: true,
        likeCount: 10,
        changed: true,
        updatedAt: "2026-04-02T12:30:00.000Z",
      },
      error: null,
    });
  });

  afterEach(() => {
    useAppStore.getState().clearUserSession();
    jest.useRealTimers();
  });

  it("reuses cached feed within 30 minutes", async () => {
    (audioService.getHotStories as jest.Mock).mockResolvedValue({
      data: {
        fetchedAt: "2026-04-02T12:30:00.000Z",
        totalStories: 1,
        picks: [
          {
            rank: 1,
            title: "Story",
            subreddit: "r/test",
            reason: "Trending now",
            cacheHitCount: 10,
            likeCount: 4,
            playCount: 12,
            likedByMe: false,
            trendScore: 10,
            ageHours: 2,
            createdAt: "2026-04-02T12:00:00.000Z",
            durationSeconds: 120,
            voiceId: "Puck",
            audioMimeType: "audio/wav",
            redditUrlHash: "abc123",
            episodeId: "ep1",
            redditUrl: "https://www.reddit.com/comments/abc123/",
            sourceAuthor: "alice",
            sourcePostId: "abc123",
            audioUrl: "https://example.com/audio.wav",
            generationMode: "narration",
            podcastHostVoiceId: null,
            podcastGuestVoiceId: null,
            generationModel: "model-a",
            generationPromptVersion: "v1",
          },
        ],
      },
      error: null,
    });

    const { result } = renderHook(() => useHotStoriesFeed());

    await act(async () => {
      await result.current.refetch("manual");
    });
    await waitFor(() => {
      expect(result.current.status).toBe("success");
    });
    expect(audioService.getHotStories).toHaveBeenCalledTimes(1);

    await act(async () => {
      await result.current.refetch("manual");
    });
    expect(audioService.getHotStories).toHaveBeenCalledTimes(1);
  });

  it("refreshes after cache TTL expires", async () => {
    (audioService.getHotStories as jest.Mock).mockResolvedValue({
      data: {
        fetchedAt: "2026-04-02T12:30:00.000Z",
        totalStories: 1,
        picks: [
          {
            rank: 1,
            title: "Story",
            subreddit: "r/test",
            reason: "Trending now",
            cacheHitCount: 10,
            likeCount: 4,
            playCount: 12,
            likedByMe: false,
            trendScore: 10,
            ageHours: 2,
            createdAt: "2026-04-02T12:00:00.000Z",
            durationSeconds: 120,
            voiceId: "Puck",
            audioMimeType: "audio/wav",
            redditUrlHash: "abc123",
            episodeId: "ep1",
            redditUrl: "https://www.reddit.com/comments/abc123/",
            sourceAuthor: "alice",
            sourcePostId: "abc123",
            audioUrl: "https://example.com/audio.wav",
            generationMode: "narration",
            podcastHostVoiceId: null,
            podcastGuestVoiceId: null,
            generationModel: "model-a",
            generationPromptVersion: "v1",
          },
        ],
      },
      error: null,
    });

    const { result } = renderHook(() => useHotStoriesFeed());

    await act(async () => {
      await result.current.refetch("manual", {
        sort: "trending",
        window: "7d",
      });
    });
    await waitFor(() => {
      expect(result.current.status).toBe("success");
    });
    expect(audioService.getHotStories).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(30 * 60 * 1000 + 1000);
    await act(async () => {
      await result.current.refetch("manual", {
        sort: "trending",
        window: "7d",
      });
    });
    expect(audioService.getHotStories).toHaveBeenCalledTimes(2);
  });

  it("hydrates subreddit icons in the background after feed cards render", async () => {
    (audioService.getHotStories as jest.Mock).mockResolvedValue(makeHotStoriesResponse());
    const iconDeferred = createDeferred<string>();
    (subredditIconService.getIconUrl as jest.Mock).mockImplementation(() => iconDeferred.promise);
    (subredditIconService.getCachedIconUrl as jest.Mock).mockReturnValue(null);

    const { result } = renderHook(() => useHotStoriesFeed());

    await act(async () => {
      await result.current.refetch("manual", {
        sort: "popular",
        window: "all",
        limit: 8,
      });
    });

    await waitFor(() => {
      expect(result.current.status).toBe("success");
    });
    expect(result.current.cards[0]?.iconUrl).toBeNull();
    expect(subredditIconService.getIconUrl).toHaveBeenCalledTimes(1);

    await act(async () => {
      iconDeferred.resolve("https://example.com/icon-hydrated.png");
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(result.current.cards[0]?.iconUrl).toBe("https://example.com/icon-hydrated.png");
    });
  });

  it("waits for bootstrap readiness before auto refetching", async () => {
    useAppStore.getState().setBootstrapStatus("loading");
    (audioService.getHotStories as jest.Mock).mockResolvedValue({
      data: {
        fetchedAt: "2026-04-02T12:30:00.000Z",
        totalStories: 1,
        picks: [
          {
            rank: 1,
            title: "Story",
            subreddit: "r/test",
            reason: "Trending now",
            cacheHitCount: 10,
            likeCount: 4,
            playCount: 12,
            likedByMe: false,
            trendScore: 10,
            ageHours: 2,
            createdAt: "2026-04-02T12:00:00.000Z",
            durationSeconds: 120,
            voiceId: "Puck",
            audioMimeType: "audio/wav",
            redditUrlHash: "abc123",
            episodeId: "ep1",
            redditUrl: "https://www.reddit.com/comments/abc123/",
            sourceAuthor: "alice",
            sourcePostId: "abc123",
            audioUrl: "https://example.com/audio.wav",
            generationMode: "narration",
            podcastHostVoiceId: null,
            podcastGuestVoiceId: null,
            generationModel: "model-a",
            generationPromptVersion: "v1",
          },
        ],
      },
      error: null,
    });

    const { result } = renderHook(() => useHotStoriesFeed());
    const request = {
      sort: "newest" as const,
      window: "24h" as const,
      limit: 5,
    };

    let refetchPromise: Promise<void> | undefined;
    act(() => {
      refetchPromise = result.current.refetch("mount", request);
    });

    await act(async () => {
      jest.advanceTimersByTime(250);
    });

    expect(audioService.getHotStories).not.toHaveBeenCalled();

    act(() => {
      useAppStore.getState().setBootstrapStatus("ready");
    });

    if (!refetchPromise) {
      throw new Error("Expected refetch promise to be created.");
    }

    await act(async () => {
      jest.advanceTimersByTime(500);
      await refetchPromise;
    });

    await waitFor(() => {
      expect(result.current.status).toBe("success");
    });
    expect(audioService.getHotStories).toHaveBeenCalledTimes(1);
    expect(audioService.getHotStories).toHaveBeenCalledWith(request);
  });

  it("emits fetch.start once when concurrent callers join an in-flight request", async () => {
    const request = {
      sort: "trending" as const,
      window: "7d" as const,
      limit: 9,
    };
    const responseDeferred = createDeferred<ReturnType<typeof makeHotStoriesResponse>>();
    (audioService.getHotStories as jest.Mock).mockImplementation(() => responseDeferred.promise);

    const { result } = renderHook(() => useHotStoriesFeed());

    let firstRefetchPromise: Promise<void> | undefined;
    let secondRefetchPromise: Promise<void> | undefined;
    act(() => {
      firstRefetchPromise = result.current.refetch("manual", request);
      secondRefetchPromise = result.current.refetch("manual", request);
    });

    if (!firstRefetchPromise || !secondRefetchPromise) {
      throw new Error("Expected both refetch promises to be created.");
    }

    await act(async () => {
      responseDeferred.resolve(makeHotStoriesResponse());
      await Promise.all([firstRefetchPromise, secondRefetchPromise]);
    });

    expect(audioService.getHotStories).toHaveBeenCalledTimes(1);
    expect(getEventCalls(mockHotStoriesLogger.debug, "hot-stories.fetch.start")).toHaveLength(1);
    expect(getEventCalls(mockHotStoriesLogger.debug, "hot-stories.fetch.join-inflight")).toHaveLength(1);
  });

  it("deduplicates bootstrap-not-ready warnings for repeated auto refetch attempts", async () => {
    useAppStore.getState().setBootstrapStatus("loading");

    const { result } = renderHook(() => useHotStoriesFeed());
    const request = {
      sort: "newest" as const,
      window: "24h" as const,
      limit: 4,
    };

    let mountRefetchPromise: Promise<void> | undefined;
    let focusRefetchPromise: Promise<void> | undefined;
    act(() => {
      mountRefetchPromise = result.current.refetch("mount", request);
      focusRefetchPromise = result.current.refetch("focus", request);
    });

    if (!mountRefetchPromise || !focusRefetchPromise) {
      throw new Error("Expected both refetch promises to be created.");
    }

    await act(async () => {
      jest.advanceTimersByTime(6500);
      await Promise.all([mountRefetchPromise, focusRefetchPromise]);
    });

    expect(audioService.getHotStories).not.toHaveBeenCalled();
    expect(getEventCalls(mockHotStoriesLogger.debug, "hot-stories.fetch.skipped.bootstrap-not-ready")).toHaveLength(1);
    expect(getEventCalls(mockHotStoriesLogger.debug, "hot-stories.fetch.start")).toHaveLength(0);
  });

  it("waits for auth session token before auto refetching", async () => {
    const request = {
      sort: "most_liked" as const,
      window: "30d" as const,
      limit: 13,
    };
    (audioService.getHotStories as jest.Mock).mockResolvedValue(makeHotStoriesResponse());
    (hasActiveSupabaseSession as jest.Mock)
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(false)
      .mockResolvedValue(true);

    const { result } = renderHook(() => useHotStoriesFeed());

    let refetchPromise: Promise<void> | undefined;
    act(() => {
      refetchPromise = result.current.refetch("mount", request);
    });

    await act(async () => {
      jest.advanceTimersByTime(20);
    });
    expect(audioService.getHotStories).not.toHaveBeenCalled();

    if (!refetchPromise) {
      throw new Error("Expected refetch promise to be created.");
    }

    await runPendingTimers();
    await act(async () => {
      await refetchPromise;
    });

    expect(hasActiveSupabaseSession).toHaveBeenCalled();
    expect(audioService.getHotStories).toHaveBeenCalledTimes(1);
    expect(audioService.getHotStories).toHaveBeenCalledWith(request);
  });

  it("retries auto refetch once when JWT validation fails on first attempt", async () => {
    const request = {
      sort: "newest" as const,
      window: "3d" as const,
      limit: 7,
    };
    (audioService.getHotStories as jest.Mock)
      .mockResolvedValueOnce({
        data: null,
        error: {
          type: "urn:parsecast:problems:unauthorized",
          title: "Unauthorized",
          status: 401,
          detail: "JWT validation failed.",
        },
      })
      .mockResolvedValueOnce(makeHotStoriesResponse());

    const { result } = renderHook(() => useHotStoriesFeed());

    let refetchPromise: Promise<void> | undefined;
    act(() => {
      refetchPromise = result.current.refetch("mount", request);
    });

    if (!refetchPromise) {
      throw new Error("Expected refetch promise to be created.");
    }

    await runPendingTimers();
    await act(async () => {
      await refetchPromise;
    });

    await waitFor(() => {
      expect(result.current.status).toBe("success");
    });
    expect(audioService.getHotStories).toHaveBeenCalledTimes(2);
    expect(result.current.errorMessage).toBeNull();
  });

  it("keeps failed-fetch warnings for real error responses", async () => {
    (audioService.getHotStories as jest.Mock).mockResolvedValue({
      data: null,
      error: {
        type: "about:blank",
        title: "Server error",
        status: 500,
        detail: "Temporary outage",
      },
    });

    const { result } = renderHook(() => useHotStoriesFeed());

    await act(async () => {
      await result.current.refetch("manual", {
        sort: "popular",
        window: "all",
      });
    });

    expect(result.current.status).toBe("error");
    expect(result.current.errorMessage).toBe("Temporary outage");
    expect(getEventCalls(mockHotStoriesLogger.warn, "hot-stories.fetch.failed")).toHaveLength(1);
  });

  it("optimistically toggles likes before the server response resolves", async () => {
    (audioService.getHotStories as jest.Mock).mockResolvedValue(makeHotStoriesResponse());

    const toggleDeferred = createDeferred<{
      data: {
        episodeId: string;
        liked: boolean;
        likeCount: number;
        changed: boolean;
        updatedAt: string;
      };
      error: null;
    }>();
    (audioService.toggleEpisodeLike as jest.Mock).mockImplementation(
      () => toggleDeferred.promise
    );

    const { result } = renderHook(() => useHotStoriesFeed());
    await act(async () => {
      await result.current.refetch("manual", {
        sort: "trending",
        window: "7d",
        limit: 9,
      });
    });
    await waitFor(() => {
      expect(result.current.cards[0]?.likedByMe).toBe(false);
    });

    let togglePromise: Promise<unknown> | null = null;
    act(() => {
      togglePromise = result.current.toggleLike("ep1");
    });

    await waitFor(() => {
      expect(result.current.cards[0]?.likedByMe).toBe(true);
      expect(result.current.cards[0]?.likeCount).toBe(5);
    });

    if (!togglePromise) {
      throw new Error("Expected toggle promise to be created.");
    }

    await act(async () => {
      toggleDeferred.resolve({
        data: {
          episodeId: "ep1",
          liked: true,
          likeCount: 8,
          changed: true,
          updatedAt: "2026-04-02T12:31:00.000Z",
        },
        error: null,
      });
      await togglePromise;
    });

    expect(result.current.cards[0]?.likedByMe).toBe(true);
    expect(result.current.cards[0]?.likeCount).toBe(8);
    expect(audioService.toggleEpisodeLike).toHaveBeenCalledTimes(1);
  });

  it("rolls back optimistic likes when the mutation fails", async () => {
    (audioService.getHotStories as jest.Mock).mockResolvedValue(makeHotStoriesResponse());

    const toggleDeferred = createDeferred<{
      data: null;
      error: {
        type: string;
        title: string;
        status: number;
        detail: string;
      };
    }>();
    (audioService.toggleEpisodeLike as jest.Mock).mockImplementation(
      () => toggleDeferred.promise
    );

    const { result } = renderHook(() => useHotStoriesFeed());
    await act(async () => {
      await result.current.refetch("manual", {
        sort: "newest",
        window: "24h",
        limit: 11,
      });
    });
    await waitFor(() => {
      expect(result.current.cards[0]?.likedByMe).toBe(false);
      expect(result.current.cards[0]?.likeCount).toBe(4);
    });

    let togglePromise: Promise<unknown> | null = null;
    act(() => {
      togglePromise = result.current.toggleLike("ep1");
    });

    await waitFor(() => {
      expect(result.current.cards[0]?.likedByMe).toBe(true);
      expect(result.current.cards[0]?.likeCount).toBe(5);
    });

    if (!togglePromise) {
      throw new Error("Expected toggle promise to be created.");
    }

    await act(async () => {
      toggleDeferred.resolve({
        data: null,
        error: {
          type: "about:blank",
          title: "Like failed",
          status: 500,
          detail: "Unable to save like right now.",
        },
      });
      await togglePromise;
    });

    expect(result.current.cards[0]?.likedByMe).toBe(false);
    expect(result.current.cards[0]?.likeCount).toBe(4);
    expect(result.current.errorMessage).toBe("Unable to save like right now.");
    expect(audioService.toggleEpisodeLike).toHaveBeenCalledTimes(1);
  });

  it("no-ops likes for anonymous users", async () => {
    useAppStore.getState().clearUserSession();
    (audioService.getHotStories as jest.Mock).mockResolvedValue(makeHotStoriesResponse());

    const { result } = renderHook(() => useHotStoriesFeed());
    await act(async () => {
      await result.current.refetch("manual", {
        sort: "popular",
        window: "all",
      });
    });

    const toggleResult = await result.current.toggleLike("ep1");

    expect(toggleResult).toBeNull();
    expect(audioService.toggleEpisodeLike).not.toHaveBeenCalled();
    expect(result.current.cards[0]?.likedByMe).toBe(false);
    expect(result.current.cards[0]?.likeCount).toBe(4);
  });
});
