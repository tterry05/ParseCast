import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { MiniPlayer, getMiniPlayerBottomOffset } from "@/src/components/ui/MiniPlayer";
import { usePlayer } from "@/src/features/player";
import type { PlayerState } from "@/src/features/player";
import { useColorScheme, useKeyboardVisible } from "@/src/hooks";
import { subredditIconService } from "@/src/services";
import { useAudioStore } from "@/src/store";
import type { AppStore } from "@/src/store";
import type { Episode } from "@/src/types/episode";

const mockPush = jest.fn();
const mockTogglePlayback = jest.fn<Promise<void>, []>(() => Promise.resolve());

jest.mock("expo-router", () => ({
  useRouter: () => ({
    push: mockPush,
  }),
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

jest.mock("@/src/features/player", () => ({
  usePlayer: jest.fn(),
}));

jest.mock("@/src/hooks", () => ({
  useColorScheme: jest.fn(),
  useKeyboardVisible: jest.fn(),
}));

jest.mock("@/src/services", () => ({
  subredditIconService: {
    getIconUrl: jest.fn(),
  },
}));

jest.mock("@/src/store", () => ({
  useAudioStore: jest.fn(),
}));

jest.mock("expo-symbols", () => {
  const React = require("react");
  const { Text } = require("react-native");

  return {
    SymbolView: ({ name, testID }: { name: string; testID?: string }) => <Text testID={testID}>{name}</Text>,
  };
});

const mockUsePlayer = usePlayer as jest.MockedFunction<typeof usePlayer>;
const mockUseColorScheme = useColorScheme as jest.MockedFunction<typeof useColorScheme>;
const mockUseKeyboardVisible = useKeyboardVisible as jest.MockedFunction<typeof useKeyboardVisible>;
const mockUseAudioStore = useAudioStore as jest.MockedFunction<typeof useAudioStore>;
const mockGetIconUrl = subredditIconService.getIconUrl as jest.MockedFunction<typeof subredditIconService.getIconUrl>;
const mockSeekBy = jest.fn<Promise<void>, [number]>(() => Promise.resolve());
const mockSetPlaybackSpeed = jest.fn<void, [number]>();
const mockSkipNext = jest.fn<void, []>();
const mockSkipPrevious = jest.fn<void, []>();
const mockHandlePlayerExit = jest.fn<Promise<void>, []>(() => Promise.resolve());

const mockEpisode: Episode = {
  id: "episode-1",
  redditUrl: "https://reddit.com/r/AskReddit/comments/abc123/example-post",
  redditUrlHash: "abc123hash",
  subreddit: "AskReddit",
  title: "Example episode title",
  sourcePostId: "abc123",
  sourceAuthor: "user123",
  audioUrl: "https://example.com/audio.mp3",
  audioMimeType: "audio/mpeg",
  durationSeconds: 120,
  voiceId: "Puck",
  generationMode: "narration",
  podcastHostVoiceId: null,
  podcastGuestVoiceId: null,
  generationModel: "gemini-2.5-flash",
  generationPromptVersion: "v1",
  createdAt: "2026-04-01T00:00:00.000Z",
};

function mockAudioState(
  currentEpisode: Episode | null = mockEpisode,
  status: AppStore["status"] = "paused"
): void {
  const state = {
    currentEpisode,
    progress: {
      positionMillis: 30_000,
      durationMillis: 120_000,
    },
    status,
  } as unknown as AppStore;

  mockUseAudioStore.mockImplementation(
    ((selector: (store: AppStore) => unknown) => selector(state)) as typeof useAudioStore
  );
}

function createMockPlayerState(overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    isReady: true,
    isPlaying: false,
    loading: false,
    playbackMessage: null,
    playbackSpeed: 1,
    togglePlayback: mockTogglePlayback,
    seekBy: mockSeekBy,
    setPlaybackSpeed: mockSetPlaybackSpeed,
    skipNext: mockSkipNext,
    skipPrevious: mockSkipPrevious,
    handlePlayerExit: mockHandlePlayerExit,
    ...overrides,
  };
}

describe("MiniPlayer", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseColorScheme.mockReturnValue("light");
    mockUseKeyboardVisible.mockReturnValue(false);
    mockUsePlayer.mockReturnValue(createMockPlayerState());
    mockGetIconUrl.mockImplementation(() => new Promise<string>(() => {}));
    mockAudioState();
  });

  it("toggles playback from the play icon without opening the full player", () => {
    render(<MiniPlayer safeAreaBottomInset={0} />);

    const stopPropagation = jest.fn();
    fireEvent(screen.getByTestId("mini-player-play-toggle"), "press", {
      stopPropagation,
    });

    expect(stopPropagation).toHaveBeenCalledTimes(1);
    expect(mockTogglePlayback).toHaveBeenCalledTimes(1);
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("opens the full player when the mini-player title area is pressed", () => {
    render(<MiniPlayer safeAreaBottomInset={0} />);

    fireEvent.press(screen.getByText("Example episode title"));

    expect(mockPush).toHaveBeenCalledWith("/player");
  });

  it("positions the overlay using the provided bottom offset", () => {
    render(<MiniPlayer safeAreaBottomInset={24} />);

    const overlay = screen.getByTestId("mini-player-overlay");
    const flattenedStyle = StyleSheet.flatten(overlay.props.style) as { bottom?: number; zIndex?: number; elevation?: number };

    expect(flattenedStyle.bottom).toBe(73);
    expect(flattenedStyle.zIndex).toBe(30);
    // elevation may not be set on web; only check if it exists
    if (flattenedStyle.elevation !== undefined) {
      expect(flattenedStyle.elevation).toBe(30);
    }
  });

  it("renders a pause icon when playback is active", () => {
    mockUsePlayer.mockReturnValue(createMockPlayerState({ isPlaying: true }));

    render(<MiniPlayer safeAreaBottomInset={0} />);

    expect(screen.getByText("pause.fill")).toBeTruthy();
  });

  it("renders a play icon when playback is inactive", () => {
    render(<MiniPlayer safeAreaBottomInset={0} />);

    expect(screen.getByText("play.fill")).toBeTruthy();
  });

  it("renders a loading indicator when playback status is loading", () => {
    mockUsePlayer.mockReturnValue(createMockPlayerState({ loading: true, isPlaying: false }));
    mockAudioState(mockEpisode, "loading");

    render(<MiniPlayer safeAreaBottomInset={0} />);

    expect(screen.getByTestId("mini-player-play-loading")).toBeTruthy();
    expect(screen.queryByTestId("mini-player-play-icon")).toBeNull();
  });

  it("uses a retry accessibility label for error state playback control", () => {
    mockUsePlayer.mockReturnValue(createMockPlayerState({ isPlaying: false, loading: false }));
    mockAudioState(mockEpisode, "error");

    render(<MiniPlayer safeAreaBottomInset={0} />);

    expect(screen.getByLabelText("Retry playback")).toBeTruthy();
    expect(screen.getByText("play.fill")).toBeTruthy();
  });
});

describe("getMiniPlayerBottomOffset", () => {
  it("adds iOS tab height to safe area inset", () => {
    expect(getMiniPlayerBottomOffset(24, "ios")).toBe(73);
  });

  it("adds Android tab height to safe area inset", () => {
    expect(getMiniPlayerBottomOffset(24, "android")).toBe(80);
  });

  it("clamps negative safe area inset values", () => {
    expect(getMiniPlayerBottomOffset(-8, "android")).toBe(56);
  });
});
