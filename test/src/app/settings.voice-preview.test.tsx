import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Alert, type AlertButton } from "react-native";

import SettingsScreen from "@/app/(tabs)/settings";
import { downloadCacheService } from "@/src/services";
import { useAudioStore, useUserStore } from "@/src/store";
import type { AppStore } from "@/src/store/store.types";

jest.mock("@/src/store", () => ({
  useAudioStore: jest.fn(),
  useUserStore: jest.fn(),
}));

jest.mock("@/src/services", () => ({
  downloadCacheService: {
    clearLocalCache: jest.fn(async () => 0),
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

jest.mock("@/src/hooks/useColorScheme", () => ({
  useColorScheme: () => "light",
}));

type SettingsUserState = Pick<
  AppStore,
  "blockBadLanguageEnabled" | "setBlockBadLanguageEnabled" | "safetyToggles"
>;

type SettingsAudioState = Pick<AppStore, "playbackSpeed" | "setPlaybackSpeed">;

const baseUserState: SettingsUserState = {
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

const baseAudioState: SettingsAudioState = {
  playbackSpeed: 1,
  setPlaybackSpeed: jest.fn(),
};

const mockUseUserStore = useUserStore as jest.MockedFunction<typeof useUserStore>;
const mockUseAudioStore = useAudioStore as jest.MockedFunction<typeof useAudioStore>;
const mockClearLocalCache = downloadCacheService.clearLocalCache as jest.MockedFunction<typeof downloadCacheService.clearLocalCache>;

function mockUserStore(overrides?: Partial<SettingsUserState>): void {
  const state: SettingsUserState = {
    ...baseUserState,
    ...overrides,
  };
  mockUseUserStore.mockImplementation(
    ((selector: (store: AppStore) => unknown) => selector(state as unknown as AppStore)) as typeof useUserStore
  );
}

function mockAudioStore(overrides?: Partial<SettingsAudioState>): void {
  const state: SettingsAudioState = {
    ...baseAudioState,
    ...overrides,
  };
  mockUseAudioStore.mockImplementation(
    ((selector: (store: AppStore) => unknown) => selector(state as unknown as AppStore)) as typeof useAudioStore
  );
}

describe("Settings generation voice ownership", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUserStore();
    mockAudioStore();
  });

  it("does not show retired ElevenLabs API key controls", () => {
    render(<SettingsScreen />);
    expect(screen.queryByText(/elevenlabs/i)).toBeNull();
    expect(screen.queryByText(/api key/i)).toBeNull();
  });

  it("shows create-screen ownership copy and no legacy voice picker heading", () => {
    render(<SettingsScreen />);
    expect(screen.getByText("Generation Voice Selection")).toBeTruthy();
    expect(screen.getByText("Voice selection for new generations now lives on the Create screen.")).toBeTruthy();
    expect(screen.queryByText("Voice Settings For New Generations")).toBeNull();
    expect(screen.queryByText("PRO")).toBeNull();
  });

  it("clears all downloads after confirmation", async () => {
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    mockClearLocalCache.mockResolvedValue(3);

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
    expect(alertSpy).toHaveBeenNthCalledWith(2, "Downloads cleared", "Removed 3 audio files from local storage.");
    alertSpy.mockRestore();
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

  it("does not render retired Trust and Legal review prompt copy", () => {
    render(<SettingsScreen />);
    expect(screen.queryByText(/review parsecast legal policies/i)).toBeNull();
    expect(screen.getByText("Open Privacy Policy")).toBeTruthy();
    expect(screen.getByText("Open Terms & Conditions")).toBeTruthy();
  });
});
