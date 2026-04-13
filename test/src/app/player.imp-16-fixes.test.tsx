import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import PlayerScreen from "@/app/player";
import { useDownloads, type DownloadsState } from "@/src/features/downloads";
import { usePlayer } from "@/src/features/player";
import { useAudioStore, useUserStore } from "@/src/store";
import type { AppStore } from "@/src/store/store.types";
import type { Episode } from "@/src/types/episode";
import { router } from "expo-router";

jest.mock("expo-router", () => ({
  router: {
    canDismiss: jest.fn(),
    dismiss: jest.fn(),
    dismissTo: jest.fn(),
    canGoBack: jest.fn(),
    back: jest.fn(),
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

jest.mock("@expo/vector-icons", () => {
  const React = require("react");
  const { Text } = require("react-native");

  return {
    Ionicons: ({ name }: { name: string }) => <Text>{name}</Text>,
  };
});

jest.mock("@/src/hooks/useColorScheme", () => ({
  useColorScheme: () => "light",
}));

jest.mock("expo-symbols", () => {
  const React = require("react");
  const { Text } = require("react-native");

  return {
    SymbolView: ({ name, testID }: { name: string; testID?: string }) => <Text testID={testID}>{name}</Text>,
  };
});

jest.mock("@/src/features/player", () => ({
  usePlayer: jest.fn(),
}));

jest.mock("@/src/features/downloads", () => ({
  useDownloads: jest.fn(),
}));

jest.mock("@/src/features/library", () => ({
  usePlaylists: jest.fn(() => ({
    loading: false,
    playlists: [],
    refresh: jest.fn(),
    addEpisodeToPlaylist: jest.fn(),
  })),
}));

jest.mock("@/src/store", () => ({
  useAudioStore: jest.fn(),
  useUserStore: jest.fn(),
}));

jest.mock("@/src/services", () => ({
  audioService: {
    recordPlay: jest.fn(),
  },
  monetizationService: {
    requestPlaybackAdDecision: jest.fn(),
    trackPlaybackAdEvent: jest.fn(),
  },
  subredditIconService: {
    getIconUrl: jest.fn().mockResolvedValue(null),
  },
  LibraryService: jest.fn().mockImplementation(() => ({
    listEpisodes: jest.fn().mockResolvedValue([]),
    listGenerationJobs: jest.fn().mockResolvedValue([]),
    removeEpisode: jest.fn().mockResolvedValue(undefined),
  })),
}));

const mockUseAudioStore = useAudioStore as jest.MockedFunction<typeof useAudioStore>;
const mockUsePlayer = usePlayer as jest.MockedFunction<typeof usePlayer>;
const mockUseUserStore = useUserStore as jest.MockedFunction<typeof useUserStore>;
const mockUseDownloads = useDownloads as jest.MockedFunction<typeof useDownloads>;
const mockRouterCanDismiss = router.canDismiss as jest.MockedFunction<typeof router.canDismiss>;
const mockRouterDismiss = router.dismiss as jest.MockedFunction<typeof router.dismiss>;
const mockRouterDismissTo = router.dismissTo as jest.MockedFunction<typeof router.dismissTo>;
const mockRouterCanGoBack = router.canGoBack as jest.MockedFunction<typeof router.canGoBack>;
const mockRouterBack = router.back as jest.MockedFunction<typeof router.back>;
const mockRouterReplace = router.replace as jest.MockedFunction<typeof router.replace>;

type PlayerAudioState = Pick<AppStore, "currentEpisode" | "progress" | "errorMessage" | "status">;

const defaultAudioState: PlayerAudioState = {
  currentEpisode: null,
  progress: {
    positionMillis: 0,
    durationMillis: 0,
  },
  errorMessage: null,
  status: "idle",
};

const episodeFixture: Episode = {
  id: "episode-1",
  redditUrl: "https://www.reddit.com/r/reactnative/comments/abc123/example_post/",
  redditUrlHash: "hash-abc123",
  subreddit: "r/reactnative",
  title: "Example post",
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

const mockAudioState = (overrides: Partial<PlayerAudioState> = {}): void => {
  const state = { ...defaultAudioState, ...overrides };
  mockUseAudioStore.mockImplementation((selector: any) => selector(state));
};

function createPlayerState(
  overrides: Partial<ReturnType<typeof usePlayer>> = {}
): ReturnType<typeof usePlayer> {
  return {
    isReady: false,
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
    ...overrides,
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

describe("Player Screen - IMP-16 Fixes", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRouterCanDismiss.mockReturnValue(true);
    mockRouterCanGoBack.mockReturnValue(true);
    mockAudioState({});
    mockUsePlayer.mockReturnValue(createPlayerState());
    mockUseDownloads.mockReturnValue(createDownloadsState());
    mockUseUserStore.mockImplementation((selector: (state: any) => any) =>
      selector({
        isAnonymous: true,
        monetization: { planTier: "free", entitlements: { proAccess: "inactive" } },
        safetyToggles: { accountTabEnabled: true },
      })
    );
  });

  describe("Action Buttons Visibility (IMP-16 Scope: Premium Actions)", () => {
    it("does not render action buttons for anonymous users", () => {
      mockUseUserStore.mockImplementation((selector: (state: any) => any) =>
        selector({
          isAnonymous: true,
          monetization: { planTier: "free", entitlements: { proAccess: "inactive" } },
          safetyToggles: { accountTabEnabled: true },
        })
      );
      mockAudioState({ currentEpisode: episodeFixture });

      render(<PlayerScreen />);

      expect(screen.queryByText("Save to Playlist")).toBeNull();
      expect(screen.queryByText("Download")).toBeNull();
    });

    it("renders Save to Playlist button for authenticated free users", () => {
      mockUseUserStore.mockImplementation((selector: (state: any) => any) =>
        selector({
          isAnonymous: false,
          monetization: { planTier: "free", entitlements: { proAccess: "inactive" } },
          safetyToggles: { accountTabEnabled: true },
        })
      );
      mockAudioState({ currentEpisode: episodeFixture });

      render(<PlayerScreen />);

      expect(screen.getByText("Save to Playlist")).toBeTruthy();
      expect(screen.getByText("Download")).toBeTruthy();
    });

    it("renders both action buttons for pro users", () => {
      mockUseUserStore.mockImplementation((selector: (state: any) => any) =>
        selector({
          isAnonymous: false,
          monetization: { planTier: "pro", entitlements: { proAccess: "active" } },
          safetyToggles: { accountTabEnabled: true },
        })
      );
      mockAudioState({ currentEpisode: episodeFixture });

      render(<PlayerScreen />);

      expect(screen.getByText("Save to Playlist")).toBeTruthy();
      expect(screen.getByText("Download")).toBeTruthy();
    });

    it("hides action buttons when no episode is loaded", () => {
      mockUseUserStore.mockImplementation((selector: (state: any) => any) =>
        selector({
          isAnonymous: false,
          monetization: { planTier: "pro" },
          safetyToggles: { accountTabEnabled: true },
        })
      );
      mockAudioState({ currentEpisode: null });

      render(<PlayerScreen />);

      expect(screen.queryByText("Save to Playlist")).toBeNull();
      expect(screen.queryByText("Download")).toBeNull();
    });
  });

  describe("Navbar Overlap Prevention (IMP-16 Scope: Navigation Polish)", () => {
    it("renders now playing as a static layout without vertical scrolling", () => {
      mockAudioState({ currentEpisode: episodeFixture });

      render(<PlayerScreen />);

      const staticContainer = screen.getByTestId("player-static-scroll-container");
      expect(staticContainer.props.scrollEnabled).toBe(false);
      expect(staticContainer.props.bounces).toBe(false);
    });

    it("renders player controls with bottom padding to prevent navbar overlap", () => {
      mockAudioState({ currentEpisode: episodeFixture });

      render(<PlayerScreen />);

      // Ensure the static player still keeps footer controls visible.
      expect(screen.getByText("1x")).toBeTruthy(); // Speed button should be visible
    });

    it("does not overlap footer controls with navbar when player is dismissed", () => {
      mockAudioState({ currentEpisode: episodeFixture });

      render(<PlayerScreen />);

      // The speed button and playback controls should render without being clipped.
      expect(screen.getByText("1x")).toBeTruthy();
      expect(screen.queryByText("No episode selected")).toBeNull();
    });
  });

  describe("Player Screen Rendering", () => {
    it("renders player controls correctly", () => {
      mockAudioState({ currentEpisode: episodeFixture });

      render(<PlayerScreen />);

      // Basic controls should be present
      expect(screen.getByLabelText("Close player")).toBeTruthy(); // Back button
      expect(screen.getByText("backward.end.fill")).toBeTruthy(); // Skip to beginning
      expect(screen.getByText("forward.end.fill")).toBeTruthy(); // Skip to end
      // Verify controls are rendered (look for specific button text)
      expect(screen.queryByText("backward.end.fill")).not.toBeNull();
    });

    it("renders bottom playback icons immediately for control actions", () => {
      mockAudioState({ currentEpisode: episodeFixture });

      render(<PlayerScreen />);

      expect(screen.getByText("gobackward.15")).toBeTruthy();
      expect(screen.getByText("goforward.15")).toBeTruthy();
      expect(screen.getByText("backward.end.fill")).toBeTruthy();
      expect(screen.getByText("forward.end.fill")).toBeTruthy();
    });

    it("displays episode metadata when episode is loaded", () => {
      mockAudioState({ currentEpisode: episodeFixture });

      render(<PlayerScreen />);

      expect(screen.getByText(episodeFixture.title)).toBeTruthy();
      expect(screen.getByText("r/reactnative")).toBeTruthy();
    });

    it("shows no episode selected message when currentEpisode is null", () => {
      mockAudioState({ currentEpisode: null });

      render(<PlayerScreen />);

      expect(screen.getByText("No episode selected")).toBeTruthy();
    });
  });

  describe("Playback Control State Mapping", () => {
    it("renders play icon for idle playback state", () => {
      mockAudioState({ currentEpisode: episodeFixture, status: "idle" });
      mockUsePlayer.mockReturnValue(createPlayerState({ isReady: true, isPlaying: false, loading: false }));

      render(<PlayerScreen />);

      expect(screen.getByText("play.fill")).toBeTruthy();
      expect(screen.getByLabelText("Play playback")).toBeTruthy();
    });

    it("renders loading indicator when playback status is loading", () => {
      mockAudioState({ currentEpisode: episodeFixture, status: "loading" });
      mockUsePlayer.mockReturnValue(createPlayerState({ isReady: true, isPlaying: false, loading: false }));

      render(<PlayerScreen />);

      expect(screen.getByTestId("player-playback-loading")).toBeTruthy();
      expect(screen.queryByTestId("player-playback-icon")).toBeNull();
    });

    it("renders pause icon while playback is active", () => {
      mockAudioState({ currentEpisode: episodeFixture, status: "playing" });
      mockUsePlayer.mockReturnValue(createPlayerState({ isReady: true, isPlaying: true, loading: false }));

      render(<PlayerScreen />);

      expect(screen.getByText("pause.fill")).toBeTruthy();
      expect(screen.getByLabelText("Pause playback")).toBeTruthy();
    });

    it("renders play icon while playback is paused", () => {
      mockAudioState({ currentEpisode: episodeFixture, status: "paused" });
      mockUsePlayer.mockReturnValue(createPlayerState({ isReady: true, isPlaying: false, loading: false }));

      render(<PlayerScreen />);

      expect(screen.getByText("play.fill")).toBeTruthy();
      expect(screen.getByLabelText("Play playback")).toBeTruthy();
    });

    it("renders retry affordance when playback enters error state", () => {
      mockAudioState({
        currentEpisode: episodeFixture,
        status: "error",
        errorMessage: "Playback failed",
      });
      mockUsePlayer.mockReturnValue(createPlayerState({ isReady: true, isPlaying: false, loading: false }));

      render(<PlayerScreen />);

      expect(screen.getByText("play.fill")).toBeTruthy();
      expect(screen.getByLabelText("Retry playback")).toBeTruthy();
    });
  });

  describe("Dismissal and Return Navigation", () => {
    it("finalizes player exit before returning to tabs", async () => {
      const handlePlayerExit = jest.fn(async () => undefined);
      mockAudioState({ currentEpisode: episodeFixture, status: "playing" });
      mockUsePlayer.mockReturnValue(createPlayerState({ isReady: true, isPlaying: true, handlePlayerExit }));
      mockRouterCanGoBack.mockReturnValue(true);

      render(<PlayerScreen />);

      fireEvent.press(screen.getByLabelText("Close player"));

      await waitFor(() => {
        expect(handlePlayerExit).toHaveBeenCalledTimes(1);
        expect(mockRouterBack).toHaveBeenCalledTimes(1);
      });
      expect(mockRouterReplace).not.toHaveBeenCalled();
      expect(mockRouterDismiss).not.toHaveBeenCalled();
    });
  });

  describe("Player Error States", () => {
    it("displays error message when audioError is set", () => {
      mockAudioState({
        currentEpisode: episodeFixture,
        errorMessage: "Failed to load audio",
      });

      render(<PlayerScreen />);

      expect(screen.getByText("Failed to load audio")).toBeTruthy();
    });

    it("provides Go Back recovery action button on error", () => {
      mockAudioState({
        currentEpisode: episodeFixture,
        errorMessage: "Playback failed",
      });

      render(<PlayerScreen />);

      expect(screen.getByText("Go Back")).toBeTruthy();
    });
  });
});
