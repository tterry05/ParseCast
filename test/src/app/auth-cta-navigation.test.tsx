import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { Alert, type AlertButton } from "react-native";

import HomeScreen from "@/app/(tabs)/index";
import LibraryScreen from "@/app/(tabs)/library";
import { useDownloads, type DownloadsState } from "@/src/features/downloads";
import { audioService } from "@/src/services";
import { useAppStore, useAudioStore, useSystemStore, useUserStore } from "@/src/store";
import type { AppStore } from "@/src/store/store.types";
import { router } from "expo-router";

jest.mock("expo-router", () => ({
  router: {
    push: jest.fn(),
  },
  useFocusEffect: jest.fn(),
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

jest.mock("@/src/store", () => ({
  useAppStore: jest.fn(),
  useAudioStore: jest.fn(),
  useSystemStore: jest.fn(),
  useUserStore: jest.fn(),
}));

jest.mock("@/src/features/generation", () => ({
  useGenerateAudio: () => ({
    loading: false,
    problem: null,
    statusMessage: "Ready",
    generate: jest.fn(async () => false),
  }),
}));

jest.mock("@/src/features/library", () => ({
  useLibrary: () => ({
    episodes: [],
    loading: false,
    errorMessage: null,
    refresh: jest.fn(async () => undefined),
    removeEpisode: jest.fn(async () => undefined),
  }),
  usePlaylists: () => ({
    loading: false,
    playlists: [],
    errorMessage: null,
    refresh: jest.fn(async () => undefined),
    createPlaylist: jest.fn(async () => undefined),
    updatePlaylist: jest.fn(async () => undefined),
    deletePlaylist: jest.fn(async () => undefined),
    addEpisodeToPlaylist: jest.fn(async () => undefined),
    removeEpisodeFromPlaylist: jest.fn(async () => undefined),
  }),
  useSaveToLibrary: () => ({
    saveCurrentEpisode: jest.fn(async () => false),
    isSaving: false,
    saveError: null,
  }),
}));

jest.mock("@/src/features/downloads", () => ({
  useDownloads: jest.fn(),
}));

jest.mock("@/src/services", () => {
  const mockAudioService = {
    getClientConfig: jest.fn(async () => ({
      error: null,
      data: {
        config: [],
      },
    })),
    getLockdownStatus: jest.fn(async () => ({
      error: null,
      data: {
        isLocked: false,
        reason: null,
      },
    })),
    getHotStories: jest.fn(async () => ({
      error: null,
      data: {
        picks: [],
      },
    })),
    toggleEpisodeLike: jest.fn(async () => ({
      error: null,
      data: {
        episodeId: "episode-1",
        liked: true,
        likeCount: 1,
        changed: true,
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    })),
    listGenerationJobs: jest.fn(async () => ({
      error: null,
      data: {
        fetchedAt: "2026-01-01T00:00:00.000Z",
        jobs: [],
      },
    })),
    trackPlaybackAdEvent: jest.fn(async () => ({
      error: null,
      data: {},
    })),
    claimGenerationReward: jest.fn(async () => ({
      error: null,
      data: {
        rewardApplied: false,
        quota: null,
      },
    })),
  };

  return {
    audioService: mockAudioService,
    subredditIconService: {
      getIconUrl: jest.fn(async () => "https://example.com/icon.png"),
    },
  };
});

jest.mock("@/src/services/monetization", () => ({
  showRewardedAd: jest.fn(async () => ({
    completed: false,
    errorReason: "No ad available",
  })),
}));

jest.mock("@/src/components/ui/MiniPlayer", () => ({
  MiniPlayer: () => null,
}));

jest.mock("@/src/components/ui/AlbumCard", () => ({
  AlbumCard: () => null,
}));

jest.mock("@/src/components/ui/TrackRow", () => ({
  TrackRow: () => null,
}));

jest.mock("@/src/components/ui/SectionHeader", () => ({
  SectionHeader: ({ title }: { title: string }) => <>{title}</>,
}));

type UserStateForCta = Pick<AppStore, "isAnonymous" | "profile" | "voicePreference" | "safetyToggles" | "setProfile">;
type AudioStateForCta = Pick<AppStore, "currentEpisode" | "setCurrentEpisode">;
type SystemStateForCta = Pick<AppStore, "isGenerationLocked" | "lockdownReason" | "setGenerationLockdown">;
type DevGlobal = typeof globalThis & { __DEV__?: boolean };

const mockUseUserStore = useUserStore as jest.MockedFunction<typeof useUserStore>;
const mockUseAudioStore = useAudioStore as jest.MockedFunction<typeof useAudioStore>;
const mockUseSystemStore = useSystemStore as jest.MockedFunction<typeof useSystemStore>;
const mockUseAppStore = useAppStore as jest.MockedFunction<typeof useAppStore> & { getState: () => AppStore };
const mockUseDownloads = useDownloads as jest.MockedFunction<typeof useDownloads>;
const mockRouterPush = router.push as jest.MockedFunction<typeof router.push>;
const originalDev = (globalThis as DevGlobal).__DEV__;

const baseUserState: UserStateForCta = {
  isAnonymous: true,
  profile: null,
  voicePreference: "Puck",
  safetyToggles: {
    hotStoriesEnabled: true,
    accountTabEnabled: true,
    sessionDiagnosticsEnabled: false,
    bannerMessage: null,
    bannerType: null,
    readOnlyModeEnabled: false,
    adsEnabled: true,
  },
  setProfile: jest.fn(),
};

const baseAudioState: AudioStateForCta = {
  currentEpisode: null,
  setCurrentEpisode: jest.fn(),
};

const baseSystemState: SystemStateForCta = {
  isGenerationLocked: false,
  lockdownReason: null,
  setGenerationLockdown: jest.fn(),
};

const baseBootstrapState: Pick<AppStore, "bootstrapStatus" | "bootstrapError" | "setBootstrapStatus"> = {
  bootstrapStatus: "ready",
  bootstrapError: null,
  setBootstrapStatus: jest.fn(),
};

function mockStores(overrides?: {
  user?: Partial<UserStateForCta>;
  audio?: Partial<AudioStateForCta>;
  system?: Partial<SystemStateForCta>;
  bootstrap?: Partial<Pick<AppStore, "bootstrapStatus" | "bootstrapError" | "setBootstrapStatus">>;
}): void {
  const userState: UserStateForCta = {
    ...baseUserState,
    ...overrides?.user,
  };
  const audioState: AudioStateForCta = {
    ...baseAudioState,
    ...overrides?.audio,
  };
  const systemState: SystemStateForCta = {
    ...baseSystemState,
    ...overrides?.system,
  };
  const bootstrapState: Pick<AppStore, "bootstrapStatus" | "bootstrapError" | "setBootstrapStatus"> = {
    ...baseBootstrapState,
    ...overrides?.bootstrap,
  };
  const appState = {
    ...userState,
    ...audioState,
    ...systemState,
    ...bootstrapState,
  } as unknown as AppStore;

  mockUseUserStore.mockImplementation(
    ((selector: (store: AppStore) => unknown) => selector(userState as unknown as AppStore)) as typeof useUserStore
  );
  mockUseAudioStore.mockImplementation(
    ((selector: (store: AppStore) => unknown) => selector(audioState as unknown as AppStore)) as typeof useAudioStore
  );
  mockUseSystemStore.mockImplementation(
    ((selector: (store: AppStore) => unknown) => selector(systemState as unknown as AppStore)) as typeof useSystemStore
  );
  mockUseAppStore.mockImplementation(((selector: (store: AppStore) => unknown) => selector(appState)) as typeof useAppStore);
  mockUseAppStore.getState = () => appState;
}

function setDevFlag(value: boolean): void {
  Object.defineProperty(globalThis, "__DEV__", {
    configurable: true,
    value,
    writable: true,
  });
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

describe("Auth CTA navigation flows", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setDevFlag(true);
    mockStores();
    mockUseDownloads.mockReturnValue(createDownloadsState());
  });

  afterAll(() => {
    if (typeof originalDev === "undefined") {
      Reflect.deleteProperty(globalThis, "__DEV__");
      return;
    }

    Object.defineProperty(globalThis, "__DEV__", {
      configurable: true,
      value: originalDev,
      writable: true,
    });
  });

  it("pushes /(tabs)/account from Home Sign In CTA", () => {
    render(<HomeScreen />);

    fireEvent.press(screen.getByText("Sign In"));

    expect(mockRouterPush).toHaveBeenCalledWith("/(tabs)/account");
  });

  it("shows sign-in prompt when anon user taps Like and opens account from prompt", async () => {
    (audioService.getHotStories as jest.Mock).mockResolvedValue({
      error: null,
      data: {
        fetchedAt: "2026-01-01T00:00:00.000Z",
        totalStories: 1,
        picks: [
          {
            rank: 1,
            title: "Story",
            subreddit: "r/test",
            reason: "Trending now",
            cacheHitCount: 10,
            likeCount: 4,
            playCount: 12,
            likedByMe: false,
            trendScore: 10,
            ageHours: 2,
            createdAt: "2026-01-01T00:00:00.000Z",
            durationSeconds: 120,
            voiceId: "Puck",
            audioMimeType: "audio/wav",
            redditUrlHash: "abc123",
            episodeId: "ep1",
            redditUrl: "https://www.reddit.com/comments/abc123/",
            sourceAuthor: "alice",
            sourcePostId: "abc123",
            audioUrl: "https://example.com/audio.wav",
            generationMode: "narration",
            podcastHostVoiceId: null,
            podcastGuestVoiceId: null,
            generationModel: "model-a",
            generationPromptVersion: "v1",
          },
        ],
      },
    });
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const cacheBypassNow = Date.now() + 31 * 60 * 1000;
    const nowSpy = jest.spyOn(Date, "now").mockReturnValue(cacheBypassNow);

    render(<HomeScreen />);
    fireEvent.press(await screen.findByText(/^\s*Like\s*$/));

    expect(alertSpy).toHaveBeenLastCalledWith(
      "Sign in to like stories",
      "Create an account to like stories from the feed.",
      expect.any(Array)
    );

    const lastAlertCall = alertSpy.mock.calls[alertSpy.mock.calls.length - 1];
    const buttons = lastAlertCall?.[2] as AlertButton[] | undefined;
    const signInButton = buttons?.find((button) => button.text === "Sign In");
    expect(signInButton).toBeDefined();
    signInButton?.onPress?.();

    expect(mockRouterPush).toHaveBeenCalledWith("/(tabs)/account");
    expect(audioService.toggleEpisodeLike).not.toHaveBeenCalled();

    alertSpy.mockRestore();
    nowSpy.mockRestore();
  });

  it("shows sign-in prompt when anon user taps Download and opens account from prompt", async () => {
    (audioService.getHotStories as jest.Mock).mockResolvedValue({
      error: null,
      data: {
        fetchedAt: "2026-01-01T00:00:00.000Z",
        totalStories: 1,
        picks: [
          {
            rank: 1,
            title: "Story",
            subreddit: "r/test",
            reason: "Trending now",
            cacheHitCount: 10,
            likeCount: 4,
            playCount: 12,
            likedByMe: false,
            trendScore: 10,
            ageHours: 2,
            createdAt: "2026-01-01T00:00:00.000Z",
            durationSeconds: 120,
            voiceId: "Puck",
            audioMimeType: "audio/wav",
            redditUrlHash: "abc123",
            episodeId: "ep1",
            redditUrl: "https://www.reddit.com/comments/abc123/",
            sourceAuthor: "alice",
            sourcePostId: "abc123",
            audioUrl: "https://example.com/audio.wav",
            generationMode: "narration",
            podcastHostVoiceId: null,
            podcastGuestVoiceId: null,
            generationModel: "model-a",
            generationPromptVersion: "v1",
          },
        ],
      },
    });
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const cacheBypassNow = Date.now() + 31 * 60 * 1000;
    const nowSpy = jest.spyOn(Date, "now").mockReturnValue(cacheBypassNow);

    render(<HomeScreen />);
    fireEvent.press(await screen.findByText(/^\s*Download\s*$/));

    expect(alertSpy).toHaveBeenLastCalledWith(
      "Sign in to download",
      "Download episodes are available to Premium members with an account.",
      expect.any(Array)
    );

    const lastAlertCall = alertSpy.mock.calls[alertSpy.mock.calls.length - 1];
    const buttons = lastAlertCall?.[2] as AlertButton[] | undefined;
    const signInButton = buttons?.find((button) => button.text === "Sign In");
    expect(signInButton).toBeDefined();
    signInButton?.onPress?.();

    expect(mockRouterPush).toHaveBeenCalledWith("/(tabs)/account");

    alertSpy.mockRestore();
    nowSpy.mockRestore();
  });

  it("does not render Home Podcast Mode header CTA", () => {
    mockStores({
      user: {
        isAnonymous: false,
      },
    });

    render(<HomeScreen />);

    expect(screen.queryByText("Podcast Mode")).toBeNull();
  });

  it("pushes /(tabs)/settings from Home Create Account CTA when account tab is disabled in production", () => {
    setDevFlag(false);
    mockStores({
      user: {
        safetyToggles: {
          hotStoriesEnabled: true,
          accountTabEnabled: false,
          sessionDiagnosticsEnabled: false,
          bannerMessage: null,
          bannerType: null,
          readOnlyModeEnabled: false,
          adsEnabled: true,
        },
      },
    });

    render(<HomeScreen />);
    fireEvent.press(screen.getByText("Create Account"));

    expect(mockRouterPush).toHaveBeenCalledWith("/(tabs)/settings");
  });

  it("pushes /(tabs)/account from Library Open Account CTA", () => {
    render(<LibraryScreen />);

    fireEvent.press(screen.getByText("Open Account"));

    expect(mockRouterPush).toHaveBeenCalledWith("/(tabs)/account");
  });

  it("pushes /(tabs)/settings from Library empty-state CTA when account tab is disabled in production", () => {
    setDevFlag(false);
    mockStores({
      user: {
        safetyToggles: {
          hotStoriesEnabled: true,
          accountTabEnabled: false,
          sessionDiagnosticsEnabled: false,
          bannerMessage: null,
          bannerType: null,
          readOnlyModeEnabled: false,
          adsEnabled: true,
        },
      },
    });

    render(<LibraryScreen />);
    fireEvent.press(screen.getByText("Open Settings"));

    expect(mockRouterPush).toHaveBeenCalledWith("/(tabs)/settings");
  });
});
