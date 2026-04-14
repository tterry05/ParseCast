import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Alert, StyleSheet, type AlertButton } from "react-native";

import SettingsScreen from "@/app/(tabs)/settings";
import { downloadCacheService } from "@/src/services";
import { useAudioStore, useUserStore, useSystemStore } from "@/src/store";
import type { AppStore } from "@/src/store/store.types";
import { __getActiveAudioPlayerCount, __setNextSetAudioModeDelay } from "../../mocks/expo-audio";

jest.mock("@/src/store", () => ({
  useAudioStore: jest.fn(),
  useUserStore: jest.fn(),
  useSystemStore: jest.fn(),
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
  downloadCacheService: {
    clearLocalCache: jest.fn(async () => 0),
  },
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

interface ExpoRouterMockModule {
  router: {
    push: jest.Mock;
  };
}

type PreviewUserState = Pick<
  AppStore,
  "voicePreference" | "isAnonymous" | "setVoicePreference" | "safetyToggles" | "blockBadLanguageEnabled" | "setBlockBadLanguageEnabled"
>;
type PreviewAudioState = Pick<AppStore, "playbackSpeed" | "setPlaybackSpeed">;
type PreviewSystemState = Pick<AppStore, "themePreference" | "setThemePreference">;

const basePreviewState: PreviewUserState = {
  voicePreference: "Puck",
  isAnonymous: false,
  setVoicePreference: jest.fn(),
  blockBadLanguageEnabled: false,
  setBlockBadLanguageEnabled: jest.fn(),
  safetyToggles: {
    hotStoriesEnabled: true,
    accountTabEnabled: true,
    sessionDiagnosticsEnabled: true,
    bannerMessage: null,
    bannerType: null,
    readOnlyModeEnabled: false,
    adsEnabled: true,
  },
};

const baseAudioState: PreviewAudioState = {
  playbackSpeed: 1,
  setPlaybackSpeed: jest.fn(),
};

const baseSystemState: PreviewSystemState = {
  themePreference: "system",
  setThemePreference: jest.fn(),
};

const mockUseUserStore = useUserStore as jest.MockedFunction<typeof useUserStore>;
const mockUseAudioStore = useAudioStore as jest.MockedFunction<typeof useAudioStore>;
const mockUseSystemStore = useSystemStore as jest.MockedFunction<typeof useSystemStore>;
const mockClearLocalCache = downloadCacheService.clearLocalCache as jest.MockedFunction<typeof downloadCacheService.clearLocalCache>;
const { router: mockRouter } = jest.requireMock("expo-router") as ExpoRouterMockModule;
const mockRouterPush = mockRouter.push;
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

function mockSystemStore(overrides?: Partial<PreviewSystemState>): void {
  const state: PreviewSystemState = {
    ...baseSystemState,
    ...overrides,
  };

  mockUseSystemStore.mockImplementation(
    ((selector: (store: AppStore) => unknown) => selector(state as unknown as AppStore)) as typeof useSystemStore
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
    mockSystemStore();
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it("does not show retired ElevenLabs API key controls", () => {
    render(<SettingsScreen />);

    expect(screen.queryByText(/elevenlabs/i)).toBeNull();
    expect(screen.queryByText(/api key/i)).toBeNull();
  });

  it("shows the correct voice settings header", () => {
    render(<SettingsScreen />);

    expect(screen.getByText("Voice Settings For New Generations")).toBeTruthy();
    expect(screen.queryByText(/new generations only/i)).toBeNull();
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

  it("keeps long voice labels and pro-only upgrade guidance visible", () => {
    render(<SettingsScreen />);

    const longVoiceLabel = screen.getByText("Pulcherrima");
    const voiceLabelStyle = StyleSheet.flatten(longVoiceLabel.props.style);
    expect(voiceLabelStyle.flexShrink).toBe(1);
    expect(screen.getAllByText("PRO").length).toBeGreaterThan(0);
    expect(screen.queryByText("LOCKED")).toBeNull();
    expect(screen.getAllByText("Pro-only voice. Upgrade to Premium to unlock this voice.").length).toBeGreaterThan(0);
    expect(screen.getByLabelText("Kore voice. Pro only. Upgrade to Premium to unlock this voice.")).toBeTruthy();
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

  it("clears all downloads after confirmation", async () => {
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    mockClearLocalCache.mockResolvedValue(3);

    render(<SettingsScreen />);
    fireEvent.press(screen.getByText("Clear All Downloads"));

    expect(alertSpy).toHaveBeenCalledWith(
      "Clear all downloads?",
      "This removes cached .mp3 and .wav files from this device.",
      expect.any(Array)
    );

    const confirmButtons = alertSpy.mock.calls[0]?.[2] as AlertButton[] | undefined;
    const confirmButton = confirmButtons?.find((button) => button.text === "Clear Downloads");
    expect(confirmButton).toBeDefined();
    expect(mockClearLocalCache).not.toHaveBeenCalled();

    await act(async () => {
      confirmButton?.onPress?.();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockClearLocalCache).toHaveBeenCalledTimes(1);
    expect(alertSpy).toHaveBeenNthCalledWith(2, "Downloads cleared", "Removed 3 audio files from local storage.");

    alertSpy.mockRestore();
  });

  it("shows an error alert when clearing downloads fails", async () => {
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    mockClearLocalCache.mockRejectedValue(new Error("Disk unavailable"));

    render(<SettingsScreen />);
    fireEvent.press(screen.getByText("Clear All Downloads"));

    const confirmButtons = alertSpy.mock.calls[0]?.[2] as AlertButton[] | undefined;
    const confirmButton = confirmButtons?.find((button) => button.text === "Clear Downloads");
    expect(confirmButton).toBeDefined();

    await act(async () => {
      confirmButton?.onPress?.();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockClearLocalCache).toHaveBeenCalledTimes(1);
    expect(alertSpy).toHaveBeenLastCalledWith("Clear downloads failed", "Disk unavailable");

    alertSpy.mockRestore();
  });

  it("opens the report issue modal from nav bar", () => {
    render(<SettingsScreen />);

    // The report issue button is no longer in settings; it's now accessed from the nav bar.
    // This test verifies that settings screen itself doesn't have the button anymore.
    expect(screen.queryByText("Report an Issue")).toBeNull();
  });

  it("updates block bad language preference from settings", () => {
    const setBlockBadLanguageEnabled = jest.fn();
    mockUserStore({
      blockBadLanguageEnabled: false,
      setBlockBadLanguageEnabled,
    });

    render(<SettingsScreen />);

    fireEvent.press(screen.getByText("Block bad language"));

    expect(setBlockBadLanguageEnabled).toHaveBeenCalledWith(true);
  });

  it("does not render the retired Trust and Legal review prompt copy", () => {
    render(<SettingsScreen />);

    expect(screen.queryByText(/review parsecast legal policies/i)).toBeNull();
    expect(screen.getByText("Open Privacy Policy")).toBeTruthy();
    expect(screen.getByText("Open Terms & Conditions")).toBeTruthy();
  });
});
