import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";

import PlayerScreen from "@/app/player";
import { usePlayer } from "@/src/features/player";
import { useAudioStore } from "@/src/store";
import type { AppStore } from "@/src/store/store.types";
import { router } from "expo-router";

jest.mock("expo-router", () => ({
  router: {
    back: jest.fn(),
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
}));

jest.mock("@/src/services", () => ({
  audioService: {
    requestPlaybackAdDecision: jest.fn(),
    trackPlaybackAdEvent: jest.fn(),
    recordPlay: jest.fn(),
  },
  subredditIconService: {
    getIconUrl: jest.fn(),
  },
}));

const mockUseAudioStore = useAudioStore as jest.MockedFunction<typeof useAudioStore>;
const mockUsePlayer = usePlayer as jest.MockedFunction<typeof usePlayer>;
const mockRouterBack = router.back as jest.MockedFunction<typeof router.back>;

type PlayerAudioState = Pick<AppStore, "currentEpisode" | "progress" | "errorMessage">;

const defaultAudioState: PlayerAudioState = {
  currentEpisode: null,
  progress: {
    positionMillis: 0,
    durationMillis: 0,
  },
  errorMessage: null,
};

function mockAudioState(overrides: Partial<PlayerAudioState>): void {
  const state: PlayerAudioState = {
    ...defaultAudioState,
    ...overrides,
  };

  mockUseAudioStore.mockImplementation(
    ((selector: (store: AppStore) => unknown) => selector(state as unknown as AppStore)) as typeof useAudioStore
  );
}

describe("Player error recovery behavior", () => {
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
  });

  it("renders the Go Back recovery action when audioError exists", () => {
    mockAudioState({
      errorMessage: "Playback failed",
    });

    render(<PlayerScreen />);

    expect(screen.getByText("Playback failed")).toBeTruthy();
    expect(screen.getByText("Go Back")).toBeTruthy();
  });

  it("calls router.back when Go Back is pressed", () => {
    mockAudioState({
      errorMessage: "Playback failed",
    });

    render(<PlayerScreen />);

    fireEvent.press(screen.getByText("Go Back"));

    expect(mockRouterBack).toHaveBeenCalledTimes(1);
  });

  it("calls router.back when close is pressed", () => {
    render(<PlayerScreen />);

    fireEvent.press(screen.getByText("chevron-down"));

    expect(mockRouterBack).toHaveBeenCalledTimes(1);
  });
});
