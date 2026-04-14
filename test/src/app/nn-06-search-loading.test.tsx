import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import HomeScreen from "@/app/(tabs)/index";
import { useDownloads, type DownloadsState } from "@/src/features/downloads";
import { useHotStoriesFeed, type HotStoryCardModel, type UseHotStoriesFeedResult } from "@/src/features/hot-stories";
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

const audioState: Pick<AppStore, "setCurrentEpisode" | "setQueue"> = {
  setCurrentEpisode: jest.fn(),
  setQueue: jest.fn(),
};

const userState: Pick<AppStore, "isAnonymous" | "profile" | "safetyToggles"> = {
  isAnonymous: false,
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
  key: "1-episode-1",
  rank: 1,
  title: "Story",
  subreddit: "r/test",
  reason: "Trending",
  cacheHitCount: 1,
  likeCount: 0,
  playCount: 0,
  likedByMe: false,
  trendScore: 0,
  ageHours: 1,
  createdAt: "2026-01-01T00:00:00.000Z",
  durationSeconds: 60,
  voiceId: "Puck",
  audioMimeType: "audio/wav",
  redditUrlHash: "hash",
  episodeId: "episode-1",
  redditUrl: "https://www.reddit.com/r/test/comments/1/story",
  sourceAuthor: "author",
  sourcePostId: "post-1",
  containsSwearing: false,
  iconUrl: "https://example.com/icon.png",
  audioUrl: "https://example.com/audio.wav",
  generationMode: "narration",
  podcastHostVoiceId: null,
  podcastGuestVoiceId: null,
};

interface DeferredPromise {
  promise: Promise<void>;
  resolve: () => void;
}

function createDeferredPromise(): DeferredPromise {
  let resolvePromise: (() => void) | undefined;
  const promise = new Promise<void>((resolve) => {
    resolvePromise = resolve;
  });

  return {
    promise,
    resolve: () => {
      resolvePromise?.();
    },
  };
}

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

describe("NN-06 search loading state", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseDownloads.mockReturnValue(createDownloadsState());
    mockUseHotStoriesFeed.mockReturnValue(createHotStoriesState());
    mockUseAudioStore.mockImplementation(
      ((selector: (state: AppStore) => unknown) => selector(audioState as unknown as AppStore)) as typeof useAudioStore
    );
    mockUseUserStore.mockImplementation(
      ((selector: (state: AppStore) => unknown) => selector(userState as unknown as AppStore)) as typeof useUserStore
    );
  });

  it(
    "shows a loading spinner in the search button while manual search is in flight",
    async () => {
    const deferred = createDeferredPromise();
    const refetchMock = jest.fn<Promise<void>, Parameters<UseHotStoriesFeedResult["refetch"]>>((reason) => {
      if (reason === "manual") {
        return deferred.promise;
      }

      return Promise.resolve();
    });

    mockUseHotStoriesFeed.mockReturnValue(
      createHotStoriesState({
        refetch: refetchMock,
      })
    );

    render(<HomeScreen />);

    fireEvent.changeText(screen.getByPlaceholderText("Search stories..."), "haunted house");
    fireEvent.press(screen.getByText(/^Search$/));

    await waitFor(() => {
      expect(screen.getByTestId("hot-stories-search-loading-indicator")).toBeTruthy();
    });
    expect(screen.getByText("Searching…")).toBeTruthy();

    await waitFor(() => {
      expect(refetchMock).toHaveBeenCalledWith("manual", {
        sort: "popular",
        window: "all",
      });
    });

    await act(async () => {
      deferred.resolve();
      await deferred.promise;
    });

    await waitFor(() => {
      expect(screen.queryByTestId("hot-stories-search-loading-indicator")).toBeNull();
    });
    expect(screen.getByText(/^Search$/)).toBeTruthy();
    },
    10000
  );
});
