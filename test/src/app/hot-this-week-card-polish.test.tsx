import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { Alert, StyleSheet } from "react-native";

import HomeScreen from "@/app/(tabs)/index";
import { useDownloads, type DownloadsState } from "@/src/features/downloads";
import { useHotStoriesFeed } from "@/src/features/hot-stories";
import type { HotStoryCardModel, UseHotStoriesFeedResult } from "@/src/features/hot-stories/hooks/useHotStoriesFeed";
import { useOfflineState } from "@/src/hooks/useOfflineState";
import { useAudioStore, useUserStore } from "@/src/store";
import type { AppStore } from "@/src/store/store.types";

jest.mock("expo-router", () => ({
  router: {
    push: jest.fn(),
  },
  useFocusEffect: jest.fn(),
  useLocalSearchParams: () => ({}),
}));

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
  }),
}));

jest.mock("@/src/hooks/useColorScheme", () => ({
  useColorScheme: () => "light",
}));

jest.mock("@/src/features/auth", () => ({
  resolveAccountEntryRoute: () => "/(tabs)/account",
}));

jest.mock("@/src/features/hot-stories", () => ({
  ...jest.requireActual("@/src/features/hot-stories"),
  useHotStoriesFeed: jest.fn(),
}));

jest.mock("@/src/features/downloads", () => ({
  useDownloads: jest.fn(),
}));

jest.mock("@/src/hooks/useOfflineState", () => ({
  useOfflineState: jest.fn(),
}));

jest.mock("@/src/store", () => ({
  useAudioStore: jest.fn(),
  useUserStore: jest.fn(),
}));

const mockUseHotStoriesFeed = useHotStoriesFeed as jest.MockedFunction<typeof useHotStoriesFeed>;
const mockUseDownloads = useDownloads as jest.MockedFunction<typeof useDownloads>;
const mockUseOfflineState = useOfflineState as jest.MockedFunction<typeof useOfflineState>;
const mockUseAudioStore = useAudioStore as jest.MockedFunction<typeof useAudioStore>;
const mockUseUserStore = useUserStore as jest.MockedFunction<typeof useUserStore>;

type UserState = Pick<AppStore, "isAnonymous" | "profile" | "safetyToggles" | "blockBadLanguageEnabled" | "setBlockBadLanguageEnabled">;
type AudioState = Pick<AppStore, "setCurrentEpisode" | "setQueue">;

const baseUserState: UserState = {
  isAnonymous: false,
  profile: {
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
    trialGenerationsRemaining: 0,
    subscriptionCredits: 0,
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
    preferredVoice: null,
    preferredPlaybackSpeed: 1,
    preferredAudioQuality: "standard",
  },
  safetyToggles: {
    hotStoriesEnabled: true,
    accountTabEnabled: true,
    sessionDiagnosticsEnabled: false,
    bannerMessage: null,
    bannerType: null,
    readOnlyModeEnabled: false,
    adsEnabled: true,
  },
  blockBadLanguageEnabled: false,
  setBlockBadLanguageEnabled: jest.fn(),
};

const baseAudioState: AudioState = {
  setCurrentEpisode: jest.fn(),
  setQueue: jest.fn(),
};

const baseCard: HotStoryCardModel = {
  key: "1-story",
  rank: 1,
  title: "Story title",
  subreddit: "r/test",
  reason: "Rising in the feed...",
  cacheHitCount: 10,
  likeCount: 321,
  playCount: 456,
  likedByMe: false,
  trendScore: 100,
  ageHours: 2,
  createdAt: "2026-01-01T00:00:00.000Z",
  durationSeconds: 120,
  voiceId: "Puck",
  audioMimeType: "audio/wav",
  redditUrlHash: "hash-1",
  episodeId: "episode-1",
  redditUrl: "https://www.reddit.com/r/test/comments/1",
  sourceAuthor: "alice",
  sourcePostId: "post-1",
  iconUrl: "https://example.com/icon.png",
  audioUrl: "https://example.com/audio.wav",
  generationMode: "narration",
  podcastHostVoiceId: null,
  podcastGuestVoiceId: null,
  containsSwearing: false,
};

function createDownloadsState(overrides?: Partial<DownloadsState>): DownloadsState {
  return {
    downloads: [],
    downloadByEpisodeId: {},
    progressByEpisodeId: {},
    quota: null,
    loading: false,
    errorMessage: null,
    refresh: async () => undefined,
    isDownloaded: () => false,
    downloadEpisode: async () => false,
    removeDownload: async () => false,
    resolvePlaybackEpisode: (episode) => episode,
    ...overrides,
  };
}

function createHotStoriesState(overrides?: Partial<UseHotStoriesFeedResult>): UseHotStoriesFeedResult {
  return {
    status: "success",
    feed: null,
    cards: [baseCard],
    error: null,
    errorMessage: null,
    isFetching: false,
    hasPicks: true,
    lastSuccessfulFetchAt: "2026-01-01T00:00:00.000Z",
    refetch: async () => undefined,
    retry: async () => undefined,
    toggleLike: async () => null,
    ...overrides,
  };
}

function mockStores(overrides?: { user?: Partial<UserState>; audio?: Partial<AudioState> }): void {
  const userState = {
    ...baseUserState,
    ...overrides?.user,
  };
  const audioState = {
    ...baseAudioState,
    ...overrides?.audio,
  };

  mockUseUserStore.mockImplementation(
    ((selector: (store: AppStore) => unknown) => selector(userState as unknown as AppStore)) as typeof useUserStore
  );
  mockUseAudioStore.mockImplementation(
    ((selector: (store: AppStore) => unknown) => selector(audioState as unknown as AppStore)) as typeof useAudioStore
  );
}

describe("Hot This Week card polish", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseOfflineState.mockReturnValue(false);
    mockStores();
    mockUseDownloads.mockReturnValue(createDownloadsState());
    mockUseHotStoriesFeed.mockReturnValue({
      status: "success",
      feed: null,
      cards: [baseCard],
      error: null,
      errorMessage: null,
      isFetching: false,
      hasPicks: true,
      lastSuccessfulFetchAt: "2026-01-01T00:00:00.000Z",
      refetch: async () => undefined,
      retry: async () => undefined,
      toggleLike: async () => null,
    });
  });

  it("hides repetitive reason/meta text while preserving required card elements", () => {
    render(<HomeScreen />);

    expect(screen.getByText("#1")).toBeTruthy();
    expect(screen.getByText("Story title")).toBeTruthy();
    expect(screen.getByText("321 likes • 456 plays")).toBeTruthy();
    expect(screen.getByText(/^\s*Like\s*$/)).toBeTruthy();
    expect(screen.getByText(/^\s*Download\s*$/)).toBeTruthy();
    expect(screen.queryByText(/rising in the feed/i)).toBeNull();
    // IMP-18: Metadata is now displayed on cards
    expect(screen.getByText(/r\/test/i)).toBeTruthy();
    expect(screen.getByText(/puck/i)).toBeTruthy();
    expect(screen.getByText(/narration/i)).toBeTruthy();
  });

  it("keeps sign in and create account buttons visually aligned for anonymous users", () => {
    mockStores({
      user: {
        isAnonymous: true,
      },
    });

    render(<HomeScreen />);

    const signInButton = screen.getByTestId("hot-this-week-sign-in-cta");
    const createAccountButton = screen.getByTestId("hot-this-week-create-account-cta");

    const signInStyle = StyleSheet.flatten(signInButton.props.style);
    const createAccountStyle = StyleSheet.flatten(createAccountButton.props.style);

    expect(signInStyle.minHeight).toBe(createAccountStyle.minHeight);
    expect(createAccountStyle.marginTop ?? 0).toBe(0);
  });

  it("shows skeleton placeholders while initial hot stories are loading", () => {
    mockUseHotStoriesFeed.mockReturnValue({
      status: "loading",
      feed: null,
      cards: [],
      error: null,
      errorMessage: null,
      isFetching: true,
      hasPicks: false,
      lastSuccessfulFetchAt: null,
      refetch: async () => undefined,
      retry: async () => undefined,
      toggleLike: async () => null,
    });

    render(<HomeScreen />);

    expect(screen.getByTestId("hot-stories-loading-skeleton")).toBeTruthy();
    expect(screen.getByTestId("hot-story-skeleton-1")).toBeTruthy();
    expect(screen.getByText("Loading hot stories...")).toBeTruthy();
  });

  it("reveals the filter controls when the filter toggle is expanded", () => {
    const olderCard: HotStoryCardModel = {
      ...baseCard,
      key: "2-story",
      rank: 2,
      title: "Older story",
      subreddit: "r/other",
      ageHours: 100,
      createdAt: "2025-12-31T00:00:00.000Z",
      cacheHitCount: 4,
      likeCount: 12,
      playCount: 18,
      voiceId: "Kore",
      generationMode: "podcast",
    };

    mockUseHotStoriesFeed.mockReturnValue(
      createHotStoriesState({
        cards: [baseCard, olderCard],
      })
    );

    render(<HomeScreen />);

    fireEvent.press(screen.getByText("Show Filters"));
    expect(screen.getByText("24h")).toBeTruthy();
    expect(screen.getByText("Reset All")).toBeTruthy();

    fireEvent.press(screen.getByText("24h"));

    expect(screen.getByText("Story title")).toBeTruthy();
    expect(screen.queryByText("Older story")).toBeNull();
  });

  it("hides stories flagged for swearing when block bad language is enabled", () => {
    const swearingCard: HotStoryCardModel = {
      ...baseCard,
      key: "2-story",
      title: "Swearing story",
      containsSwearing: true,
    };

    mockStores({
      user: {
        blockBadLanguageEnabled: true,
      },
    });
    mockUseHotStoriesFeed.mockReturnValue({
      status: "success",
      feed: null,
      cards: [baseCard, swearingCard],
      error: null,
      errorMessage: null,
      isFetching: false,
      hasPicks: true,
      lastSuccessfulFetchAt: "2026-01-01T00:00:00.000Z",
      refetch: async () => undefined,
      retry: async () => undefined,
      toggleLike: async () => null,
    });

    render(<HomeScreen />);

    expect(screen.getByText("Story title")).toBeTruthy();
    expect(screen.queryByText("Swearing story")).toBeNull();
  });

  it("shows offline mode and blocks like actions without connectivity", () => {
    const toggleLike = jest.fn(async () => null);
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);

    mockUseOfflineState.mockReturnValue(true);
    mockUseHotStoriesFeed.mockReturnValue(
      createHotStoriesState({
        toggleLike,
      })
    );

    render(<HomeScreen />);

    expect(screen.getByTestId("hot-this-week-offline-card")).toBeTruthy();
    fireEvent.press(screen.getByText(/^\s*Like\s*$/));

    expect(toggleLike).not.toHaveBeenCalled();
    expect(alertSpy).toHaveBeenCalledWith("You're offline", "Likes are unavailable offline. Reconnect to save likes.");
    alertSpy.mockRestore();
  });
});
