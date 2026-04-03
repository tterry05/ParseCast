import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import HomeScreen, {
  HOME_AUTO_REFRESH_COOLDOWN_MS,
  shouldRunAutoRefresh,
} from "@/app/(tabs)/index";
import HotStoriesScreen from "@/app/(tabs)/hot-stories";
import { useHotStoriesFeed } from "@/src/features/hot-stories";
import { useAudioStore, useSystemStore, useUserStore } from "@/src/store";
import type { AppStore } from "@/src/store/store.types";
import type { UserProfile } from "@/src/types";
import { useFocusEffect } from "expo-router";

jest.mock("expo-router", () => ({
  router: {
    push: jest.fn(),
  },
  useFocusEffect: jest.fn(),
}));

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
  }),
}));

jest.mock("expo-image", () => ({
  Image: "Image",
}));

jest.mock("@/src/features/hot-stories", () => ({
  useHotStoriesFeed: jest.fn(),
  filterHotStoryCards: (cards: unknown) => cards,
}));

jest.mock("@/src/features/generation", () => ({
  useGenerateAudio: () => ({
    loading: false,
    problem: null,
    statusMessage: null,
    generate: jest.fn(async () => true),
  }),
}));

jest.mock("@/src/features/library", () => ({
  useLibrary: () => ({
    episodes: [],
    loading: false,
    errorMessage: null,
    refresh: jest.fn(async () => undefined),
    removeEpisode: jest.fn(async () => undefined),
  }),
  useSaveToLibrary: () => ({
    saveCurrentEpisode: jest.fn(async () => false),
    isSaving: false,
    saveError: null,
  }),
}));

jest.mock("@/src/components/ui/MiniPlayer", () => ({
  MiniPlayer: () => null,
}));

jest.mock("@/src/components/ui/AlbumCard", () => ({
  AlbumCard: () => null,
}));

jest.mock("@/src/components/ui/TrackRow", () => ({
  TrackRow: () => null,
}));

jest.mock("@/src/components/ui/SectionHeader", () => ({
  SectionHeader: ({ title }: { title: string }) => <>{title}</>,
}));

jest.mock("@/src/services", () => {
  const mockAudioService = {
    searchStory: jest.fn(),
    getHotStories: jest.fn(),
    getClientConfig: jest.fn(),
    getLockdownStatus: jest.fn(),
    listGenerationJobs: jest.fn(async () => ({
      error: null,
      data: {
        fetchedAt: "2026-01-01T00:00:00.000Z",
        jobs: [],
      },
    })),
    trackPlaybackAdEvent: jest.fn(async () => ({ data: {}, error: null })),
    claimGenerationReward: jest.fn(async () => ({ data: { rewardApplied: false, quota: null }, error: null })),
    checkEntitlement: jest.fn(async () => ({ data: { allowed: true, source: "trial" }, error: null })),
    grantRewardedGeneration: jest.fn(async () => ({ data: { granted: true }, error: null })),
    recordPlay: jest.fn(async () => ({
      data: { episodeId: "ep-1", playCount: 1, recordedAt: "2026-01-01T00:00:00.000Z" },
      error: null,
    })),
  };

  return {
    __mockAudioService: mockAudioService,
    audioService: mockAudioService,
    subredditIconService: {
      getIconUrl: jest.fn(async () => "https://example.com/icon.png"),
    },
  };
});

jest.mock("@/src/services/monetization", () => ({
  showRewardedAd: jest.fn(async () => ({
    completed: false,
    errorReason: "No ad available",
  })),
}));

jest.mock("@/src/store", () => ({
  useAudioStore: jest.fn(),
  useSystemStore: jest.fn(),
  useUserStore: jest.fn(),
}));

type HotStoriesFeedResult = ReturnType<typeof useHotStoriesFeed>;
type ServicesMockModule = {
  __mockAudioService: {
    searchStory: jest.Mock;
    getHotStories: jest.Mock;
    getClientConfig: jest.Mock;
    getLockdownStatus: jest.Mock;
    listGenerationJobs: jest.Mock;
    trackPlaybackAdEvent: jest.Mock;
    claimGenerationReward: jest.Mock;
    checkEntitlement: jest.Mock;
    grantRewardedGeneration: jest.Mock;
    recordPlay: jest.Mock;
  };
};

const mockUseHotStoriesFeed = useHotStoriesFeed as jest.MockedFunction<typeof useHotStoriesFeed>;
const mockUseAudioStore = useAudioStore as jest.MockedFunction<typeof useAudioStore>;
const mockUseSystemStore = useSystemStore as jest.MockedFunction<typeof useSystemStore>;
const mockUseUserStore = useUserStore as jest.MockedFunction<typeof useUserStore>;
const mockUseFocusEffect = useFocusEffect as jest.MockedFunction<typeof useFocusEffect>;
const servicesMock = jest.requireMock("@/src/services") as ServicesMockModule;
const mockAudioService = servicesMock.__mockAudioService;
let registeredFocusEffects: Array<() => void | (() => void)> = [];

type HomeUserState = Pick<AppStore, "voicePreference" | "profile" | "isAnonymous" | "safetyToggles" | "setProfile">;
type HomeAudioState = Pick<AppStore, "currentEpisode" | "setCurrentEpisode">;
type HomeSystemState = Pick<AppStore, "isGenerationLocked" | "lockdownReason" | "setGenerationLockdown">;

const baseProfile: UserProfile = {
  id: "user-1",
  role: "user",
  planTier: "free",
  dailyCount: 0,
  dailyLimit: 5,
  dailyCharsUsed: 0,
  dailyCharLimit: 20000,
  adRewardChars: 0,
  adRewardCounter: 0,
  lastResetAt: "2026-01-01T00:00:00.000Z",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  trialGenerationsRemaining: 3,
  creditBalance: 0,
  isPremium: false,
  premiumExpiresAt: null,
  rewardedGrantCount: 0,
  quota: {
    charsUsedToday: 0,
    baseCharLimit: 20000,
    adRewardChars: 0,
    totalBudgetChars: 20000,
    remainingChars: 20000,
    resetAt: "2026-01-01T00:00:00.000Z",
  },
  libraryItemCount: 0,
  totalDownloadsBytes: 0,
  preferredVoice: null,
  preferredPlaybackSpeed: 1,
  preferredAudioQuality: "standard",
  downloadQuotaBytes: 0,
};

const baseUserState: HomeUserState = {
  voicePreference: "Puck",
  profile: baseProfile,
  isAnonymous: false,
  safetyToggles: {
    hotStoriesEnabled: true,
    accountTabEnabled: true,
    sessionDiagnosticsEnabled: false,
    bannerMessage: null,
    bannerType: null,
  },
  setProfile: jest.fn(),
};

const baseAudioState: HomeAudioState = {
  currentEpisode: null,
  setCurrentEpisode: jest.fn(),
};

const baseSystemState: HomeSystemState = {
  isGenerationLocked: false,
  lockdownReason: null,
  setGenerationLockdown: jest.fn(),
};

const baseHotStoriesFeed: HotStoriesFeedResult = {
  status: "success",
  feed: null,
  cards: [
    {
      key: "1",
      rank: 1,
      title: "Story one",
      subreddit: "r/typescript",
      reason: "Trending now",
      cacheHitCount: 14,
      trendScore: 32.5,
      ageHours: 4,
      createdAt: "2026-04-02T12:00:00.000Z",
      durationSeconds: 120,
      voiceId: "Puck",
      audioMimeType: "audio/wav",
      redditUrlHash: "hash-1",
      episodeId: "ep-1",
      redditUrl: "https://www.reddit.com/r/typescript/comments/1/",
      sourceAuthor: "alice",
      sourcePostId: "1",
      iconUrl: null,
      audioUrl: "https://example.com/audio.wav",
      generationMode: "narration",
      podcastHostVoiceId: null,
      podcastGuestVoiceId: null,
    },
  ],
  error: null,
  errorMessage: null,
  isFetching: false,
  hasPicks: true,
  lastSuccessfulFetchAt: "2026-04-02T12:00:00.000Z",
  refetch: jest.fn(async () => undefined),
  retry: jest.fn(async () => undefined),
};

function mockStores(overrides?: {
  user?: Partial<HomeUserState>;
  audio?: Partial<HomeAudioState>;
  system?: Partial<HomeSystemState>;
}): void {
  const userState: HomeUserState = {
    ...baseUserState,
    ...overrides?.user,
  };
  const audioState: HomeAudioState = {
    ...baseAudioState,
    ...overrides?.audio,
  };
  const systemState: HomeSystemState = {
    ...baseSystemState,
    ...overrides?.system,
  };

  mockUseUserStore.mockImplementation(
    ((selector: (store: AppStore) => unknown) => selector(userState as unknown as AppStore)) as typeof useUserStore
  );
  mockUseAudioStore.mockImplementation(
    ((selector: (store: AppStore) => unknown) => selector(audioState as unknown as AppStore)) as typeof useAudioStore
  );
  mockUseSystemStore.mockImplementation(
    ((selector: (store: AppStore) => unknown) => selector(systemState as unknown as AppStore)) as typeof useSystemStore
  );
}

describe("Hot stories and search UX updates", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    registeredFocusEffects = [];
    mockUseFocusEffect.mockImplementation((effect) => {
      registeredFocusEffects.push(effect);
      return undefined;
    });

    mockUseHotStoriesFeed.mockReturnValue(baseHotStoriesFeed);
    mockStores();
    mockAudioService.searchStory.mockResolvedValue({
      data: {
        requestId: "request-1",
        query: "react",
        subreddit: "r/technology",
        sort: "best",
        candidates: [],
      },
      error: null,
    });
    mockAudioService.getHotStories.mockResolvedValue({
      data: {
        fetchedAt: "2026-04-02T12:00:00.000Z",
        totalStories: 1,
        picks: [],
      },
      error: null,
    });
    mockAudioService.getClientConfig.mockResolvedValue({
      data: {
        config: [],
      },
      error: null,
    });
    mockAudioService.getLockdownStatus.mockResolvedValue({
      data: {
        isLocked: false,
        reason: null,
      },
      error: null,
    });
  });

  it("keeps filters expanded by default and allows collapsing", () => {
    render(<HotStoriesScreen />);

    expect(screen.getByText("Search and filter")).toBeTruthy();
    expect(screen.getByPlaceholderText("Search title, subreddit, reason, or author")).toBeTruthy();

    fireEvent.press(screen.getByText("Hide filters"));

    expect(screen.getByText("Show filters")).toBeTruthy();
    expect(screen.queryByPlaceholderText("Search title, subreddit, reason, or author")).toBeNull();
  });

  it("removes metadata labels and badges from hot stories screen", () => {
    render(<HotStoriesScreen />);

    expect(screen.queryByText("Community ranked")).toBeNull();
    expect(screen.queryByText(/shown/)).toBeNull();
    expect(screen.queryByText(/Last fetched:/)).toBeNull();
    expect(screen.queryByText(/Trend /)).toBeNull();
    expect(screen.queryByText(/hash /)).toBeNull();
  });

  it("requires subreddit and triggers search from Search button", async () => {
    jest.useFakeTimers();
    try {
      render(<HomeScreen />);

      fireEvent.changeText(screen.getByPlaceholderText("Search by story title"), "react");
      fireEvent.changeText(screen.getByPlaceholderText("Subreddit (required, e.g. r/technology)"), "r/reactjs");

      await act(async () => {
        jest.advanceTimersByTime(1000);
        await Promise.resolve();
      });
      expect(mockAudioService.searchStory).not.toHaveBeenCalled();

      fireEvent.changeText(screen.getByPlaceholderText("Subreddit (required, e.g. r/technology)"), "");
      fireEvent.press(screen.getByText("Search"));

      expect(screen.getByText("Subreddit is required.")).toBeTruthy();
      expect(mockAudioService.searchStory).not.toHaveBeenCalled();

      fireEvent.changeText(screen.getByPlaceholderText("Subreddit (required, e.g. r/technology)"), "r/reactjs");
      fireEvent.press(screen.getByText("Search"));

      await act(async () => {
        await Promise.resolve();
      });

      expect(mockAudioService.searchStory).toHaveBeenCalledTimes(1);
      expect(mockAudioService.searchStory).toHaveBeenCalledWith(
        expect.objectContaining({
          query: "react",
          subreddit: "reactjs",
        })
      );
      expect(screen.queryByText("Refresh")).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it("guards auto-refresh cadence to roughly 30 minutes on tab focus", async () => {
    const nowMs = Date.parse("2026-04-02T12:30:00.000Z");
    const dateNowSpy = jest.spyOn(Date, "now").mockReturnValue(nowMs);

    render(<HomeScreen />);
    await waitFor(() => {
      expect(registeredFocusEffects.length).toBeGreaterThan(0);
    });
    const focusEffect = registeredFocusEffects[0];
    expect(focusEffect).toBeDefined();

    await act(async () => {
      focusEffect?.();
      await Promise.resolve();
    });
    expect(mockAudioService.getHotStories).toHaveBeenCalledTimes(1);

    dateNowSpy.mockReturnValue(nowMs + HOME_AUTO_REFRESH_COOLDOWN_MS - 1000);
    await act(async () => {
      focusEffect?.();
      await Promise.resolve();
    });
    expect(mockAudioService.getHotStories).toHaveBeenCalledTimes(1);

    dateNowSpy.mockReturnValue(nowMs + HOME_AUTO_REFRESH_COOLDOWN_MS + 1000);
    await act(async () => {
      focusEffect?.();
      await Promise.resolve();
    });
    expect(mockAudioService.getHotStories).toHaveBeenCalledTimes(2);
    dateNowSpy.mockRestore();

    expect(shouldRunAutoRefresh(null, nowMs)).toBe(true);
    expect(shouldRunAutoRefresh(nowMs - HOME_AUTO_REFRESH_COOLDOWN_MS - 1000, nowMs)).toBe(true);
    expect(shouldRunAutoRefresh(nowMs - HOME_AUTO_REFRESH_COOLDOWN_MS + 1000, nowMs)).toBe(false);
  });
});
