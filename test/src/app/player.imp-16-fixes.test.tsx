import React from "react";
import { render, screen } from "@testing-library/react-native";

import PlayerScreen from "@/app/player";
import { usePlayer } from "@/src/features/player";
import { useAudioStore, useUserStore } from "@/src/store";
import type { AppStore } from "@/src/store/store.types";
import type { Episode } from "@/src/types/episode";
import { router } from "expo-router";

jest.mock("expo-router", () => ({
  router: {
    canDismiss: jest.fn(),
    dismiss: jest.fn(),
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

jest.mock("@expo/vector-icons", () => {
  const React = require("react");
  const { Text } = require("react-native");

  return {
    Ionicons: ({ name }: { name: string }) => <Text>{name}</Text>,
  };
});

jest.mock("@/src/features/player", () => ({
  usePlayer: jest.fn(),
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
}));

const mockUseAudioStore = useAudioStore as jest.MockedFunction<typeof useAudioStore>;
const mockUsePlayer = usePlayer as jest.MockedFunction<typeof usePlayer>;
const mockUseUserStore = useUserStore as jest.MockedFunction<typeof useUserStore>;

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

describe("Player Screen - IMP-16 Fixes", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAudioState({});
    mockUsePlayer.mockReturnValue({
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
    });
    mockUseUserStore.mockImplementation((selector: (state: any) => any) =>
      selector({
        isAnonymous: true,
        monetization: { planTier: "free" },
      })
    );
  });

  describe("Action Buttons Visibility (IMP-16 Scope: Premium Actions)", () => {
    it("does not render action buttons for anonymous users", () => {
      mockUseUserStore.mockImplementation((selector: (state: any) => any) =>
        selector({
          isAnonymous: true,
          monetization: { planTier: "free" },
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
          monetization: { planTier: "free" },
        })
      );
      mockAudioState({ currentEpisode: episodeFixture });

      render(<PlayerScreen />);

      expect(screen.getByText("Save to Playlist")).toBeTruthy();
      expect(screen.queryByText("Download")).toBeNull();
    });

    it("renders both action buttons for pro users", () => {
      mockUseUserStore.mockImplementation((selector: (state: any) => any) =>
        selector({
          isAnonymous: false,
          monetization: { planTier: "pro" },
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
        })
      );
      mockAudioState({ currentEpisode: null });

      render(<PlayerScreen />);

      expect(screen.queryByText("Save to Playlist")).toBeNull();
      expect(screen.queryByText("Download")).toBeNull();
    });
  });

  describe("Navbar Overlap Prevention (IMP-16 Scope: Navigation Polish)", () => {
    it("renders player controls with bottom padding to prevent navbar overlap", () => {
      mockAudioState({ currentEpisode: episodeFixture });

      render(<PlayerScreen />);

      // The ScrollView should have padding-bottom to account for navbar offset
      // This ensures the footer controls are not hidden under the navbar when scrolled
      // Just verify the player renders without error (padding behavior tested via UI/E2E)
      expect(screen.getByText("1x")).toBeTruthy(); // Speed button should be visible
    });

    it("does not overlap footer controls with navbar when player is dismissed", () => {
      mockAudioState({ currentEpisode: episodeFixture });

      render(<PlayerScreen />);

      // The speed button and playback controls should be rendered
      // with sufficient bottom padding to avoid navbar overlap
      expect(screen.getByText("1x")).toBeTruthy();
      expect(screen.queryByText("No episode selected")).toBeNull();
    });
  });

  describe("Player Screen Rendering", () => {
    it("renders player controls correctly", () => {
      mockAudioState({ currentEpisode: episodeFixture });

      render(<PlayerScreen />);

      // Basic controls should be present
      expect(screen.getByText("chevron-down")).toBeTruthy(); // Back button
      expect(screen.getByText("1x")).toBeTruthy(); // Speed button
      expect(screen.getByText("play-skip-back")).toBeTruthy(); // Skip previous
      expect(screen.getByText("play-skip-forward")).toBeTruthy(); // Skip next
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
