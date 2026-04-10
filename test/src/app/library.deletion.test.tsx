import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Alert, type AlertButton } from "react-native";

import LibraryScreen from "@/app/(tabs)/library";
import { useDownloads, type DownloadsState } from "@/src/features/downloads";
import { useLibrary, usePlaylists } from "@/src/features/library";
import { useAudioStore, useUserStore } from "@/src/store";
import type { AppStore } from "@/src/store/store.types";
import type { Episode, GenerationJobListItem } from "@/src/types";

jest.mock("expo-router", () => ({
  router: {
    push: jest.fn(),
  },
  useFocusEffect: (callback: () => void | (() => void)) => callback(),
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

jest.mock("@/src/store", () => ({
  useAudioStore: jest.fn(),
  useUserStore: jest.fn(),
}));

jest.mock("@/src/services", () => ({
  subredditIconService: {
    getIconUrl: jest.fn(async () => undefined),
  },
}));

jest.mock("@/src/features/library", () => ({
  useLibrary: jest.fn(),
  usePlaylists: jest.fn(),
}));

jest.mock("@/src/features/downloads", () => ({
  useDownloads: jest.fn(),
}));

interface MockTrackRowProps {
  title: string;
  onPress: () => void;
  onPressMore?: () => void;
  onLongPress?: () => void;
}

jest.mock("@/src/components/ui/TrackRow", () => {
  const { Pressable, Text, View } = require("react-native");

  return {
    TrackRow: ({ title, onPress, onPressMore, onLongPress }: MockTrackRowProps) => (
      <View>
        <Text>{title}</Text>
        <Pressable accessibilityLabel={`Play ${title}`} onPress={onPress}>
          <Text>Play</Text>
        </Pressable>
        {onPressMore ? (
          <Pressable accessibilityLabel={`More ${title}`} onPress={onPressMore}>
            <Text>More</Text>
          </Pressable>
        ) : null}
        {onLongPress ? (
          <Pressable accessibilityLabel={`Long press ${title}`} onLongPress={onLongPress}>
            <Text>Long press</Text>
          </Pressable>
        ) : null}
      </View>
    ),
  };
});

type LibraryUserState = Pick<AppStore, "isAnonymous" | "profile" | "safetyToggles">;
type LibraryAudioState = Pick<AppStore, "currentEpisode" | "setCurrentEpisode">;

const mockUseUserStore = useUserStore as jest.MockedFunction<typeof useUserStore>;
const mockUseAudioStore = useAudioStore as jest.MockedFunction<typeof useAudioStore>;
const mockUseLibrary = useLibrary as jest.MockedFunction<typeof useLibrary>;
const mockUsePlaylists = usePlaylists as jest.MockedFunction<typeof usePlaylists>;
const mockUseDownloads = useDownloads as jest.MockedFunction<typeof useDownloads>;

const mockRemoveEpisode = jest.fn(async () => undefined);

const sampleEpisode: Episode = {
  id: "episode-123",
  redditUrl: "https://www.reddit.com/r/test/comments/abc123/story/",
  redditUrlHash: "abc123",
  subreddit: "test",
  title: "Sample episode for deletion",
  sourcePostId: "abc123",
  sourceAuthor: "alice",
  audioUrl: "https://example.com/audio.mp3",
  audioMimeType: "audio/mpeg",
  durationSeconds: 120,
  voiceId: "Puck",
  generationMode: "narration",
  podcastHostVoiceId: null,
  podcastGuestVoiceId: null,
  generationModel: "gemini-2.5-flash-preview-tts",
  generationPromptVersion: "v1",
  createdAt: "2026-01-01T00:00:00.000Z",
};

const samplePremiumProfile: NonNullable<LibraryUserState["profile"]> = {
  id: "user-1",
  role: "user",
  planTier: "pro",
  dailyCount: 0,
  dailyLimit: 5,
  dailyCharsUsed: 0,
  dailyCharLimit: 20000,
  adRewardChars: 0,
  adRewardCounter: 0,
  lastResetAt: "2026-01-01T00:00:00.000Z",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  quota: {
    charsUsedToday: 0,
    baseCharLimit: 20000,
    adRewardChars: 0,
    totalBudgetChars: 20000,
    remainingChars: 20000,
    resetAt: "2026-01-01T00:00:00.000Z",
  },
  trialGenerationsRemaining: 0,
  subscriptionCredits: 0,
  creditBalance: 0,
  isPremium: true,
  premiumExpiresAt: null,
  rewardedGrantCount: 0,
  libraryItemCount: 1,
  preferredVoice: null,
  preferredPlaybackSpeed: 1,
  preferredAudioQuality: "standard",
};

const sampleDownloadedEpisode: DownloadsState["downloads"][number] = {
  id: "download-1",
  userId: "user-1",
  episodeId: sampleEpisode.id,
  localFileUri: "file:///offline/sample-episode.mp3",
  fileSizeBytes: 4096,
  downloadedAt: "2026-01-02T00:00:00.000Z",
  lastAccessedAt: "2026-01-03T00:00:00.000Z",
  episode: sampleEpisode,
};

const samplePendingGeneration: GenerationJobListItem = {
  id: "job-1",
  status: "in_progress",
  generationMode: "narration",
  requestedVoiceId: "Puck",
  podcastHostVoiceId: null,
  podcastGuestVoiceId: null,
  canonicalUrl: "https://www.reddit.com/r/test/comments/pending123/story/",
  redditUrlHash: "pending123",
  triggerSource: "home",
  requestId: "req-pending",
  episodeId: null,
  errorMessage: null,
  retryable: true,
  createdAt: "2026-01-05T00:00:00.000Z",
  startedAt: "2026-01-05T00:00:10.000Z",
  completedAt: null,
};

function mockStores(overrides?: {
  user?: Partial<LibraryUserState>;
  audio?: Partial<LibraryAudioState>;
}): void {
  const userState: LibraryUserState = {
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
    ...overrides?.user,
  };

  const audioState: LibraryAudioState = {
    currentEpisode: null,
    setCurrentEpisode: jest.fn(),
    ...overrides?.audio,
  };

  mockUseUserStore.mockImplementation(
    ((selector: (store: AppStore) => unknown) => selector(userState as unknown as AppStore)) as typeof useUserStore
  );
  mockUseAudioStore.mockImplementation(
    ((selector: (store: AppStore) => unknown) => selector(audioState as unknown as AppStore)) as typeof useAudioStore
  );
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

describe("Library deletion affordance", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockStores();
    mockUseDownloads.mockReturnValue(createDownloadsState());
    mockUseLibrary.mockReturnValue({
      episodes: [sampleEpisode],
      pendingGenerations: [],
      loading: false,
      errorMessage: null,
      refresh: jest.fn(async () => undefined),
      removeEpisode: mockRemoveEpisode,
    });
    mockUsePlaylists.mockReturnValue({
      loading: false,
      playlists: [],
      errorMessage: null,
      refresh: jest.fn(async () => undefined),
      createPlaylist: jest.fn(async () => undefined),
      updatePlaylist: jest.fn(async () => undefined),
      deletePlaylist: jest.fn(async () => undefined),
      addEpisodeToPlaylist: jest.fn(async () => undefined),
      removeEpisodeFromPlaylist: jest.fn(async () => undefined),
    });
  });

  it("shows a delete option on long press and removes after confirmation", async () => {
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);

    render(<LibraryScreen />);

    fireEvent(screen.getByLabelText(`Long press ${sampleEpisode.title}`), "longPress");

    expect(alertSpy).toHaveBeenCalledWith(
      "Delete saved episode?",
      "This removes the story from your library.",
      expect.any(Array)
    );
    expect(mockRemoveEpisode).not.toHaveBeenCalled();

    const deleteButtons = alertSpy.mock.calls[0]?.[2] as AlertButton[] | undefined;
    const deleteButton = deleteButtons?.find((button) => button.text === "Delete");
    expect(deleteButton).toBeDefined();

    await act(async () => {
      deleteButton?.onPress?.();
      await Promise.resolve();
    });

    expect(mockRemoveEpisode).toHaveBeenCalledWith(sampleEpisode.id);

    alertSpy.mockRestore();
  });

  it("renders Downloads tab and plays using offline audio for premium users", () => {
    const setCurrentEpisode = jest.fn();
    mockStores({
      user: {
        isAnonymous: false,
        profile: samplePremiumProfile,
      },
      audio: {
        setCurrentEpisode,
      },
    });
    mockUseDownloads.mockReturnValue(
      createDownloadsState({
        downloads: [sampleDownloadedEpisode],
        resolvePlaybackEpisode: (episode) => ({
          ...episode,
          audioUrl: sampleDownloadedEpisode.localFileUri,
        }),
      })
    );

    render(<LibraryScreen />);

    fireEvent.press(screen.getByText("Downloads"));
    fireEvent.press(screen.getByLabelText(`Play ${sampleEpisode.title}`));

    expect(setCurrentEpisode).toHaveBeenCalledWith(
      expect.objectContaining({
        id: sampleEpisode.id,
        audioUrl: sampleDownloadedEpisode.localFileUri,
      })
    );
  });

  it("shows pending generation jobs above saved episodes", () => {
    mockUseLibrary.mockReturnValue({
      episodes: [],
      pendingGenerations: [samplePendingGeneration],
      loading: false,
      errorMessage: null,
      refresh: jest.fn(async () => undefined),
      removeEpisode: mockRemoveEpisode,
    });

    render(<LibraryScreen />);

    expect(screen.getByText("Generation queue")).toBeTruthy();
    expect(screen.getByText("In progress")).toBeTruthy();
    expect(screen.getByText("r/test")).toBeTruthy();
    expect(screen.queryByText("No saved stories yet")).toBeNull();
  });

  it("auto-refreshes episodes while pending generations are active", async () => {
    jest.useFakeTimers();
    const refreshEpisodes = jest.fn(async () => undefined);
    mockUseLibrary.mockReturnValue({
      episodes: [],
      pendingGenerations: [samplePendingGeneration],
      loading: false,
      errorMessage: null,
      refresh: refreshEpisodes,
      removeEpisode: mockRemoveEpisode,
    });

    render(<LibraryScreen />);

    expect(screen.getByText("Auto-refreshing every 10s while generation completes.")).toBeTruthy();
    expect(refreshEpisodes).toHaveBeenCalledTimes(1);

    await act(async () => {
      jest.advanceTimersByTime(10_000);
      await Promise.resolve();
    });

    expect(refreshEpisodes).toHaveBeenCalledTimes(2);
    jest.useRealTimers();
  });
});
