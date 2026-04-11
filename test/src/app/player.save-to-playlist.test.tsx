import React from "react";
import { Alert } from "react-native";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import PlayerScreen from "@/app/player";
import { useDownloads, type DownloadsState } from "@/src/features/downloads";
import { usePlaylists } from "@/src/features/library";
import { usePlayer } from "@/src/features/player";
import { useAudioStore, useUserStore } from "@/src/store";
import type { AppStore } from "@/src/store/store.types";
import type { Episode } from "@/src/types/episode";

jest.mock("expo-router", () => ({
  router: {
    canDismiss: jest.fn(() => true),
    dismiss: jest.fn(),
    dismissTo: jest.fn(),
    canGoBack: jest.fn(() => true),
    replace: jest.fn(),
    push: jest.fn(),
  },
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

jest.mock("expo-constants", () => ({
  appOwnership: "standalone",
}));

jest.mock("expo-symbols", () => ({
  SymbolView: () => null,
}));

jest.mock("@/src/hooks/useColorScheme", () => ({
  useColorScheme: () => "light",
}));

jest.mock("@/src/features/library", () => ({
  usePlaylists: jest.fn(),
}));

jest.mock("@/src/features/downloads", () => ({
  useDownloads: jest.fn(),
}));

jest.mock("@/src/features/player", () => ({
  usePlayer: jest.fn(),
}));

jest.mock("@/src/store", () => ({
  useAudioStore: jest.fn(),
  useUserStore: jest.fn(),
}));

jest.mock("@/src/services", () => ({
  subredditIconService: {
    getIconUrl: jest.fn().mockResolvedValue(null),
  },
}));

const mockUsePlaylists = usePlaylists as jest.MockedFunction<typeof usePlaylists>;
const mockUseDownloads = useDownloads as jest.MockedFunction<typeof useDownloads>;
const mockUsePlayer = usePlayer as jest.MockedFunction<typeof usePlayer>;
const mockUseAudioStore = useAudioStore as jest.MockedFunction<typeof useAudioStore>;
const mockUseUserStore = useUserStore as jest.MockedFunction<typeof useUserStore>;

const episodeFixture: Episode = {
  id: "episode-1",
  redditUrl: "https://www.reddit.com/r/reactnative/comments/abc123/example_post/",
  redditUrlHash: "hash-abc123",
  subreddit: "r/reactnative",
  title: "Example post for playlist save",
  sourcePostId: "abc123",
  sourceAuthor: "author-1",
  audioUrl: "https://cdn.example.com/audio/episode-1.mp3",
  audioMimeType: "audio/mpeg",
  durationSeconds: 185,
  voiceId: "Puck",
  generationMode: "narration",
  podcastHostVoiceId: null,
  podcastGuestVoiceId: null,
  generationModel: "gemini-2.5-flash",
  generationPromptVersion: "v1",
  createdAt: "2026-01-01T00:00:00.000Z",
};

function mockAudioState(episode: Episode | null): void {
  const state = {
    currentEpisode: episode,
    progress: {
      positionMillis: 0,
      durationMillis: 0,
    },
    errorMessage: null,
  } as Pick<AppStore, "currentEpisode" | "progress" | "errorMessage">;

  mockUseAudioStore.mockImplementation(
    ((selector: (store: AppStore) => unknown) => selector(state as unknown as AppStore)) as typeof useAudioStore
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
    refresh: jest.fn(async () => undefined),
    isDownloaded: () => false,
    downloadEpisode: jest.fn(async () => false),
    removeDownload: jest.fn(async () => false),
    resolvePlaybackEpisode: (episode) => episode,
    ...overrides,
  };
}

describe("Player save-to-playlist actions", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Alert, "alert").mockImplementation(jest.fn());
    mockAudioState(episodeFixture);
    mockUseUserStore.mockImplementation(
      ((selector: (state: AppStore) => unknown) =>
        selector({
          isAnonymous: false,
          safetyToggles: {
            accountTabEnabled: true,
          },
          monetization: {
            planTier: "pro",
            entitlements: {
              proAccess: "active",
            },
          },
          profile: {
            role: "user",
            planTier: "pro",
            isPremium: true,
          },
        } as unknown as AppStore)) as typeof useUserStore
    );
    mockUsePlaylists.mockReturnValue({
      loading: false,
      playlists: [],
      errorMessage: null,
      refresh: jest.fn().mockResolvedValue(undefined),
      createPlaylist: jest.fn().mockResolvedValue(undefined),
      updatePlaylist: jest.fn().mockResolvedValue(undefined),
      deletePlaylist: jest.fn().mockResolvedValue(undefined),
      addEpisodeToPlaylist: jest.fn().mockResolvedValue(undefined),
      removeEpisodeFromPlaylist: jest.fn().mockResolvedValue(undefined),
    });
    mockUseDownloads.mockReturnValue(createDownloadsState());
    mockUsePlayer.mockReturnValue({
      isReady: true,
      isPlaying: false,
      loading: false,
      playbackMessage: null,
      playbackSpeed: 1,
      togglePlayback: jest.fn(async () => undefined),
      seekBy: jest.fn(async () => undefined),
      setPlaybackSpeed: jest.fn(),
      skipNext: jest.fn(),
      skipPrevious: jest.fn(),
      handlePlayerExit: jest.fn(async () => undefined),
    });
  });

  it("opens playlist choices and adds the episode to the selected playlist", async () => {
    const addEpisodeToPlaylist = jest.fn().mockResolvedValue(undefined);
    mockUsePlaylists.mockReturnValue({
      loading: false,
      playlists: [
        {
          id: "playlist-1",
          userId: "user-1",
          name: "Favorites",
          description: null,
          isSystem: false,
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
          items: [],
          episodeCount: 0,
        },
      ],
      errorMessage: null,
      refresh: jest.fn().mockResolvedValue(undefined),
      createPlaylist: jest.fn().mockResolvedValue(undefined),
      updatePlaylist: jest.fn().mockResolvedValue(undefined),
      deletePlaylist: jest.fn().mockResolvedValue(undefined),
      addEpisodeToPlaylist,
      removeEpisodeFromPlaylist: jest.fn().mockResolvedValue(undefined),
    });

    render(<PlayerScreen />);

    fireEvent.press(screen.getByText("Save to Playlist"));

    expect(Alert.alert).toHaveBeenCalledWith(
      "Add to Playlist",
      expect.stringContaining("Choose a playlist"),
      expect.any(Array)
    );

    const alertButtons = (Alert.alert as jest.Mock).mock.calls[0]?.[2] as Array<{
      text?: string;
      onPress?: () => void;
    }>;
    const playlistButton = alertButtons.find((button) => button.text === "Favorites");
    expect(playlistButton?.onPress).toBeDefined();

    playlistButton?.onPress?.();

    await waitFor(() => {
      expect(addEpisodeToPlaylist).toHaveBeenCalledWith("playlist-1", "episode-1");
    });
  });

  it("shows premium upgrade prompt when playlist entitlement is not active", () => {
    mockUseUserStore.mockImplementation(
      ((selector: (state: AppStore) => unknown) =>
        selector({
          isAnonymous: false,
          safetyToggles: {
            accountTabEnabled: true,
          },
          monetization: {
            planTier: "free",
            entitlements: {
              proAccess: "inactive",
            },
          },
        } as unknown as AppStore)) as typeof useUserStore
    );
    mockUsePlaylists.mockReturnValue({
      loading: false,
      playlists: [],
      errorMessage: null,
      refresh: jest.fn().mockResolvedValue(undefined),
      createPlaylist: jest.fn().mockResolvedValue(undefined),
      updatePlaylist: jest.fn().mockResolvedValue(undefined),
      deletePlaylist: jest.fn().mockResolvedValue(undefined),
      addEpisodeToPlaylist: jest.fn().mockResolvedValue(undefined),
      removeEpisodeFromPlaylist: jest.fn().mockResolvedValue(undefined),
    });

    render(<PlayerScreen />);

    fireEvent.press(screen.getByText("Save to Playlist"));

    expect(Alert.alert).toHaveBeenCalledWith(
      "Premium required",
      expect.stringContaining("Premium feature"),
      expect.any(Array)
    );
  });

  it("starts now-playing download and shows success feedback", async () => {
    const downloadEpisode = jest.fn().mockResolvedValue(true);
    mockUseDownloads.mockReturnValue(
      createDownloadsState({
        downloadEpisode,
      })
    );

    render(<PlayerScreen />);

    fireEvent.press(screen.getByText("Download"));

    await waitFor(() => {
      expect(downloadEpisode).toHaveBeenCalledWith(episodeFixture);
    });

    await waitFor(() => {
      expect(Alert.alert).toHaveBeenCalledWith(
        "Downloaded",
        expect.stringContaining("is now available offline")
      );
    });
  });

  it("disables the now-playing download button while a download is in progress", () => {
    const downloadEpisode = jest.fn().mockResolvedValue(true);
    mockUseDownloads.mockReturnValue(
      createDownloadsState({
        downloadEpisode,
        progressByEpisodeId: {
          "episode-1": {
            episodeId: "episode-1",
            status: "downloading",
            progress: 0.52,
            bytesDownloaded: 520,
            totalBytes: 1000,
            errorMessage: null,
          },
        },
      })
    );

    render(<PlayerScreen />);

    expect(screen.getByText("Downloading 52%")).toBeTruthy();
    fireEvent.press(screen.getByTestId("player-download-action"));

    expect(downloadEpisode).not.toHaveBeenCalled();
  });

  it("handles duplicate now-playing downloads idempotently", () => {
    const downloadEpisode = jest.fn().mockResolvedValue(true);
    mockUseDownloads.mockReturnValue(
      createDownloadsState({
        downloadEpisode,
        isDownloaded: () => true,
      })
    );

    render(<PlayerScreen />);

    fireEvent.press(screen.getByText("Downloaded"));

    expect(downloadEpisode).not.toHaveBeenCalled();
    expect(Alert.alert).toHaveBeenCalledWith(
      "Already downloaded",
      expect.stringContaining("already available offline")
    );
  });

  it("shows error feedback when now-playing download fails", async () => {
    const downloadEpisode = jest.fn().mockResolvedValue(false);
    mockUseDownloads.mockReturnValue(
      createDownloadsState({
        downloadEpisode,
      })
    );

    render(<PlayerScreen />);

    fireEvent.press(screen.getByText("Download"));

    await waitFor(() => {
      expect(Alert.alert).toHaveBeenCalledWith(
        "Download failed",
        expect.stringContaining("Unable to download this episode right now")
      );
    });
  });
});
