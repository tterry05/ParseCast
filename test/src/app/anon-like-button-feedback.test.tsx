import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { Alert, type AlertButton } from "react-native";

import HomeScreen from "@/app/(tabs)/index";
import { useDownloads, type DownloadsState } from "@/src/features/downloads";
import { useHotStoriesFeed, type HotStoryCardModel, type UseHotStoriesFeedResult } from "@/src/features/hot-stories";
import { useAudioStore, useUserStore } from "@/src/store";
import type { AppStore } from "@/src/store/store.types";
import { router } from "expo-router";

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

jest.mock("@/src/features/downloads", () => ({
  useDownloads: jest.fn(),
}));

jest.mock("@/src/features/hot-stories", () => ({
  ...jest.requireActual("@/src/features/hot-stories"),
  useHotStoriesFeed: jest.fn(),
}));

jest.mock("@/src/store", () => ({
  useAudioStore: jest.fn(),
  useSystemStore: jest.fn(),
  useUserStore: jest.fn(),
}));

const mockUseDownloads = useDownloads as jest.MockedFunction<typeof useDownloads>;
const mockUseHotStoriesFeed = useHotStoriesFeed as jest.MockedFunction<typeof useHotStoriesFeed>;
const mockUseAudioStore = useAudioStore as jest.MockedFunction<typeof useAudioStore>;
const mockUseUserStore = useUserStore as jest.MockedFunction<typeof useUserStore>;
const mockRouterPush = router.push as jest.MockedFunction<typeof router.push>;

const mockAudioState: Pick<AppStore, "setCurrentEpisode" | "setQueue"> = {
  setCurrentEpisode: jest.fn(),
  setQueue: jest.fn(),
};

const mockUserState: Pick<AppStore, "isAnonymous" | "profile" | "safetyToggles"> = {
  isAnonymous: true,
  profile: null,
  safetyToggles: {
    hotStoriesEnabled: true,
    accountTabEnabled: true,
    sessionDiagnosticsEnabled: false,
    bannerMessage: null,
    bannerType: null,
    readOnlyModeEnabled: false,
    adsEnabled: true,
  },
};

const hotStoryCardFixture: HotStoryCardModel = {
  key: "1-ep1",
  rank: 1,
  title: "Story",
  subreddit: "r/test",
  reason: "Trending now",
  cacheHitCount: 1,
  likeCount: 4,
  playCount: 12,
  likedByMe: false,
  trendScore: 10,
  ageHours: 2,
  createdAt: "2026-01-01T00:00:00.000Z",
  durationSeconds: 120,
  voiceId: "Puck",
  audioMimeType: "audio/wav",
  redditUrlHash: "abc123",
  episodeId: "ep1",
  redditUrl: "https://www.reddit.com/comments/abc123/",
  sourceAuthor: "alice",
  sourcePostId: "abc123",
  containsSwearing: false,
  iconUrl: "https://example.com/icon.png",
  audioUrl: "https://example.com/audio.wav",
  generationMode: "narration",
  podcastHostVoiceId: null,
  podcastGuestVoiceId: null,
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
    cards: [hotStoryCardFixture],
    error: null,
    errorMessage: null,
    isFetching: false,
    hasPicks: true,
    lastSuccessfulFetchAt: "2026-01-01T00:00:00.000Z",
    refetch: async () => undefined,
    retry: async () => undefined,
    toggleLike: jest.fn(async () => null),
    ...overrides,
  };
}

describe("LP-08 anonymous like button feedback", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseDownloads.mockReturnValue(createDownloadsState());
    mockUseHotStoriesFeed.mockReturnValue(createHotStoriesState());
    mockUseAudioStore.mockImplementation(
      ((selector: (state: AppStore) => unknown) => selector(mockAudioState as unknown as AppStore)) as typeof useAudioStore
    );
    mockUseUserStore.mockImplementation(
      ((selector: (state: AppStore) => unknown) => selector(mockUserState as unknown as AppStore)) as typeof useUserStore
    );
  });

  it("shows sign-in messaging on the like button and routes to account from the prompt", () => {
    const hotStoriesState = createHotStoriesState();
    mockUseHotStoriesFeed.mockReturnValue(hotStoriesState);
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);

    render(<HomeScreen />);

    fireEvent.press(screen.getByText(/^\s*Sign in to like\s*$/i));

    expect(alertSpy).toHaveBeenLastCalledWith(
      "Sign in to like stories",
      "Create an account to like stories from the feed.",
      expect.any(Array)
    );
    const lastAlertCall = alertSpy.mock.calls[alertSpy.mock.calls.length - 1];
    const buttons = lastAlertCall?.[2] as AlertButton[] | undefined;
    const signInButton = buttons?.find((button) => button.text === "Sign In");
    expect(signInButton).toBeDefined();
    signInButton?.onPress?.();

    expect(mockRouterPush).toHaveBeenCalledWith("/(tabs)/account");
    expect(hotStoriesState.toggleLike).not.toHaveBeenCalled();

    alertSpy.mockRestore();
  });
});
