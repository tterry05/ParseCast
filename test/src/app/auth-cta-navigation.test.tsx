import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";

import HomeScreen from "@/app/(tabs)/index";
import LibraryScreen from "@/app/(tabs)/library";
import { useAudioStore, useSystemStore, useUserStore } from "@/src/store";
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
  useSaveToLibrary: () => ({
    saveCurrentEpisode: jest.fn(async () => false),
    isSaving: false,
    saveError: null,
  }),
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
    searchStory: jest.fn(async () => ({
      error: null,
      data: {
        requestId: "request-1",
        candidates: [],
        query: "request-1",
        subreddit: "technology",
        sort: "best",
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

function mockStores(overrides?: {
  user?: Partial<UserStateForCta>;
  audio?: Partial<AudioStateForCta>;
  system?: Partial<SystemStateForCta>;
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

  mockUseUserStore.mockImplementation(
    ((selector: (store: AppStore) => unknown) => selector(userState as unknown as AppStore)) as typeof useUserStore
  );
  mockUseAudioStore.mockImplementation(
    ((selector: (store: AppStore) => unknown) => selector(audioState as unknown as AppStore)) as typeof useAudioStore
  );
  mockUseSystemStore.mockImplementation(
    ((selector: (store: AppStore) => unknown) => selector(systemState as unknown as AppStore)) as typeof useSystemStore
  );
}

function setDevFlag(value: boolean): void {
  Object.defineProperty(globalThis, "__DEV__", {
    configurable: true,
    value,
    writable: true,
  });
}

describe("Auth CTA navigation flows", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setDevFlag(true);
    mockStores();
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

  it("opens paywall when free user toggles Podcast Mode from Home", () => {
    mockStores({
      user: {
        isAnonymous: false,
        profile: {
          id: "free-user",
          role: "user",
          planTier: "free",
          dailyCount: 0,
          dailyLimit: 5,
          dailyCharsUsed: 0,
          dailyCharLimit: 20000,
          adRewardChars: 0,
          adRewardCounter: 0,
          lastResetAt: "2026-01-01T00:00:00.000Z",
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
          trialGenerationsRemaining: 0,
          subscriptionCredits: 0,
          creditBalance: 0,
          isPremium: false,
          premiumExpiresAt: null,
          rewardedGrantCount: 0,
          quota: {
            charsUsedToday: 0,
            baseCharLimit: 20000,
            adRewardChars: 0,
            totalBudgetChars: 20000,
            remainingChars: 20000,
            resetAt: "2026-01-01T00:00:00.000Z",
          },
          libraryItemCount: 0,
          totalDownloadsBytes: 0,
          preferredVoice: null,
          preferredPlaybackSpeed: 1,
          preferredAudioQuality: "standard",
          downloadQuotaBytes: 0,
        },
      },
    });

    render(<HomeScreen />);
    fireEvent.press(screen.getByText("Podcast Mode"));

    expect(mockRouterPush).toHaveBeenCalledWith("/(modals)/paywall");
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
        },
      },
    });

    render(<LibraryScreen />);
    fireEvent.press(screen.getByText("Open Settings"));

    expect(mockRouterPush).toHaveBeenCalledWith("/(tabs)/settings");
  });
});
