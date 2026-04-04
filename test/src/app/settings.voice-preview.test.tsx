import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react-native";

import SettingsScreen from "@/app/(tabs)/settings";
import { useAudioStore, useUserStore } from "@/src/store";
import type { AppStore } from "@/src/store/store.types";
import { __getActiveAudioPlayerCount, __setNextSetAudioModeDelay } from "../../mocks/expo-audio";

jest.mock("@/src/store", () => ({
  useAudioStore: jest.fn(),
  useUserStore: jest.fn(),
}));

jest.mock("@/src/services", () => ({
  audioService: {
    getClientConfig: jest.fn(),
  },
  AdminService: jest.fn().mockImplementation(() => ({
    canViewAdminControls: jest.fn(() => false),
    executeAdminAction: jest.fn(async () => ({
      success: false,
      errorMessage: "forbidden",
      detail: "forbidden",
    })),
    runCurationNow: jest.fn(),
    publishCurationPicks: jest.fn(),
    saveRolloutSettings: jest.fn(),
    saveVoiceCacheSafety: jest.fn(),
  })),
  getSupportedVoices: () => ["Puck", "Kore", "Iapetus", "Sulafat", "Umbriel", "Laomedeia", "Leda", "Pulcherrima", "Zephyr"],
}));

jest.mock("@/src/utils/client-logger", () => ({
  createClientLogger: () => ({
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  }),
}));

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
  }),
}));

let mockFocusCleanup: (() => void) | null = null;
const mockUseFocusEffect = jest.fn((callback: () => void | (() => void)) => {
  mockFocusCleanup = callback() ?? null;
});

jest.mock("expo-router", () => ({
  router: {
    push: jest.fn(),
  },
  useFocusEffect: (callback: () => void | (() => void)) => mockUseFocusEffect(callback),
}));

type PreviewUserState = Pick<AppStore, "voicePreference" | "isAnonymous" | "setVoicePreference" | "safetyToggles">;
type PreviewAudioState = Pick<AppStore, "playbackSpeed" | "setPlaybackSpeed">;

const basePreviewState: PreviewUserState = {
  voicePreference: "Puck",
  isAnonymous: false,
  setVoicePreference: jest.fn(),
  safetyToggles: {
    hotStoriesEnabled: true,
    accountTabEnabled: true,
    sessionDiagnosticsEnabled: true,
    bannerMessage: null,
    bannerType: null,
  },
};

const baseAudioState: PreviewAudioState = {
  playbackSpeed: 1,
  setPlaybackSpeed: jest.fn(),
};

const mockUseUserStore = useUserStore as jest.MockedFunction<typeof useUserStore>;
const mockUseAudioStore = useAudioStore as jest.MockedFunction<typeof useAudioStore>;
const PREVIEW_LOADING_VISIBILITY_DELAY_MS = 160;

function mockUserStore(overrides?: Partial<PreviewUserState>): void {
  const state: PreviewUserState = {
    ...basePreviewState,
    ...overrides,
  };

  mockUseUserStore.mockImplementation(
    ((selector: (store: AppStore) => unknown) => selector(state as unknown as AppStore)) as typeof useUserStore
  );
}

function mockAudioStore(overrides?: Partial<PreviewAudioState>): void {
  const state: PreviewAudioState = {
    ...baseAudioState,
    ...overrides,
  };

  mockUseAudioStore.mockImplementation(
    ((selector: (store: AppStore) => unknown) => selector(state as unknown as AppStore)) as typeof useAudioStore
  );
}

function triggerSettingsTabBlur(): void {
  mockFocusCleanup?.();
}

describe("Settings voice preview playback state", () => {
  beforeEach(() => {
    jest.useRealTimers();
    jest.clearAllMocks();
    mockFocusCleanup = null;
    mockUserStore();
    mockAudioStore();
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it("keeps preview interaction responsive without flashing loading for fast start", async () => {
    render(<SettingsScreen />);

    const playButton = screen.getByLabelText("Play Puck preview");

    await act(async () => {
      fireEvent.press(playButton);
      await Promise.resolve();
    });

    expect(screen.queryByText("Loading...")).toBeNull();
    expect(screen.getByLabelText("Stop Puck preview")).toBeTruthy();

    await act(async () => {
      fireEvent.press(screen.getByLabelText("Stop Puck preview"));
      await Promise.resolve();
    });

    expect(screen.getByLabelText("Play Puck preview")).toBeTruthy();
  }, 15_000);

  it("shows loading only when preview start exceeds threshold", async () => {
    jest.useFakeTimers();
    __setNextSetAudioModeDelay(PREVIEW_LOADING_VISIBILITY_DELAY_MS + 120);

    render(<SettingsScreen />);

    const playButton = screen.getByLabelText("Play Puck preview");
    await act(async () => {
      fireEvent.press(playButton);
    });

    await act(async () => {
      jest.advanceTimersByTime(PREVIEW_LOADING_VISIBILITY_DELAY_MS + 10);
      await Promise.resolve();
    });

    expect(screen.getByText("Loading...")).toBeTruthy();

    await act(async () => {
      jest.advanceTimersByTime(300);
      await Promise.resolve();
    });

    expect(screen.queryByText("Loading...")).toBeNull();
    expect(screen.getByLabelText("Stop Puck preview")).toBeTruthy();
  });

  it("does not overlap streams when switching previews quickly", async () => {
    jest.useFakeTimers();
    __setNextSetAudioModeDelay(PREVIEW_LOADING_VISIBILITY_DELAY_MS + 140);

    render(<SettingsScreen />);

    await act(async () => {
      fireEvent.press(screen.getByLabelText("Play Puck preview"));
    });

    await act(async () => {
      fireEvent.press(screen.getByLabelText("Play Kore preview"));
    });

    await act(async () => {
      jest.advanceTimersByTime(PREVIEW_LOADING_VISIBILITY_DELAY_MS + 10);
      await Promise.resolve();
    });

    expect(screen.queryByText("Loading...")).toBeNull();
    expect(screen.getByLabelText("Stop Kore preview")).toBeTruthy();
    expect(screen.getByLabelText("Play Puck preview")).toBeTruthy();
  });

  it("stops active preview when leaving the settings tab", async () => {
    render(<SettingsScreen />);

    await act(async () => {
      fireEvent.press(screen.getByLabelText("Play Puck preview"));
      await Promise.resolve();
    });

    expect(screen.getByLabelText("Stop Puck preview")).toBeTruthy();
    expect(__getActiveAudioPlayerCount()).toBe(1);

    await act(async () => {
      triggerSettingsTabBlur();
      await Promise.resolve();
    });

    expect(screen.getByLabelText("Play Puck preview")).toBeTruthy();
    expect(__getActiveAudioPlayerCount()).toBe(0);
  });
});
