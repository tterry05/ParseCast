import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";

import PlayerScreen from "@/app/player";
import { usePlayer } from "@/src/features/player";
import { useAudioStore, useUserStore } from "@/src/store";
import type { AppStore } from "@/src/store/store.types";
import { router } from "expo-router";

jest.mock("expo-router", () => ({
  router: {
    canDismiss: jest.fn(),
    dismiss: jest.fn(),
    dismissTo: jest.fn(),
    canGoBack: jest.fn(),
    back: jest.fn(),
    replace: jest.fn(),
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
    SymbolView: ({ name }: { name: string }) => <Text>{name}</Text>,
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
    getIconUrl: jest.fn(),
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
const mockRouterCanDismiss = router.canDismiss as jest.MockedFunction<typeof router.canDismiss>;
const mockRouterDismiss = router.dismiss as jest.MockedFunction<typeof router.dismiss>;
const mockRouterDismissTo = router.dismissTo as jest.MockedFunction<typeof router.dismissTo>;
const mockRouterCanGoBack = router.canGoBack as jest.MockedFunction<typeof router.canGoBack>;
const mockRouterBack = router.back as jest.MockedFunction<typeof router.back>;
const mockRouterReplace = router.replace as jest.MockedFunction<typeof router.replace>;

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
    mockRouterCanDismiss.mockReturnValue(true);
    mockRouterCanGoBack.mockReturnValue(true);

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
    mockUseUserStore.mockReturnValue(
      (selector: (state: any) => any) => selector({
        isAnonymous: true,
        monetization: { planTier: "free" },
        safetyToggles: { accountTabEnabled: true },
      })
    );
  });

  it("renders the Go Back recovery action when audioError exists", () => {
    mockAudioState({
      errorMessage: "Playback failed",
    });

    render(<PlayerScreen />);

    expect(screen.getByText("Playback failed")).toBeTruthy();
    expect(screen.getByText("Go Back")).toBeTruthy();
  });

  it("dismisses the player modal when Go Back is pressed", () => {
    mockAudioState({
      errorMessage: "Playback failed",
    });

    render(<PlayerScreen />);

    fireEvent.press(screen.getByText("Go Back"));

    expect(mockRouterDismiss).toHaveBeenCalledTimes(1);
    expect(mockRouterBack).not.toHaveBeenCalled();
  });

  it("dismisses the player modal when close is pressed", () => {
    render(<PlayerScreen />);

    fireEvent.press(screen.getByLabelText("Close player"));

    expect(mockRouterDismiss).toHaveBeenCalledTimes(1);
    expect(mockRouterBack).not.toHaveBeenCalled();
  });

  it("dismisses to tabs route when modal dismiss is unavailable but back navigation exists", () => {
    mockRouterCanDismiss.mockReturnValue(false);
    mockRouterCanGoBack.mockReturnValue(true);

    render(<PlayerScreen />);

    fireEvent.press(screen.getByLabelText("Close player"));

    expect(mockRouterDismissTo).toHaveBeenCalledWith("/(tabs)");
    expect(mockRouterBack).not.toHaveBeenCalled();
    expect(mockRouterReplace).not.toHaveBeenCalled();
  });

  it("falls back to replacing tabs route when no history exists", () => {
    mockRouterCanDismiss.mockReturnValue(false);
    mockRouterCanGoBack.mockReturnValue(false);

    render(<PlayerScreen />);

    fireEvent.press(screen.getByLabelText("Close player"));

    expect(mockRouterReplace).toHaveBeenCalledWith("/(tabs)");
    expect(mockRouterBack).not.toHaveBeenCalled();
  });
});
