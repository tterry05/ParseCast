import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";

import AccountScreen from "@/app/(tabs)/account";
import CreateScreen from "@/app/(tabs)/create";
import HomeScreen from "@/app/(tabs)/index";
import LibraryScreen from "@/app/(tabs)/library";
import SettingsScreen from "@/app/(tabs)/settings";
import { useDownloads, type DownloadsState } from "@/src/features/downloads";
import { useHotStoriesFeed, type HotStoryCardModel, type UseHotStoriesFeedResult } from "@/src/features/hot-stories";
import { useLibrary, usePlaylists, type LibraryState, type PlaylistsState } from "@/src/features/library";
import { useAudioStore, useUserStore } from "@/src/store";
import type { AppStore } from "@/src/store/store.types";
import type { Episode } from "@/src/types";
import type { MonetizationState } from "@/src/types/monetization";
import { router } from "expo-router";

jest.mock("expo-router", () => ({
  router: {
    push: jest.fn(),
    back: jest.fn(),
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

jest.mock("@/src/hooks/useColorScheme", () => ({
  useColorScheme: () => "light",
}));

jest.mock("@/src/store", () => ({
  ...jest.requireActual("@/src/store"),
  useSystemStore: jest.fn((selector) =>
    selector({
      themePreference: "system",
      setThemePreference: jest.fn(),
    })
  ),
  useAudioStore: jest.fn(),
  useUserStore: jest.fn(),
}));

jest.mock("@/src/features/auth", () => ({
  resolveAccountEntryRoute: () => "/(tabs)/account",
  isAccountTabAvailable: () => true,
}));

jest.mock("@/src/features/generation", () => ({
  useGenerateAudio: jest.fn(() => ({
    loading: false,
    problem: null,
    statusMessage: "Ready",
    generate: mockGenerate,
  })),
}));

jest.mock("@/src/features/library", () => ({
  useLibrary: jest.fn(() => mockCreateLibraryState()),
  usePlaylists: jest.fn(() => mockCreatePlaylistsState()),
}));

jest.mock("@/src/features/downloads", () => ({
  useDownloads: jest.fn(() => mockCreateDownloadsState()),
}));

jest.mock("@/src/features/hot-stories", () => ({
  ...jest.requireActual("@/src/features/hot-stories"),
  useHotStoriesFeed: jest.fn(() => mockCreateHotStoriesState()),
}));

jest.mock("@/src/services", () => ({
  ProfileService: jest.fn().mockImplementation(() => ({
    signUpWithEmail: jest.fn(),
    signInWithEmail: jest.fn(),
    signOut: jest.fn(),
    bootstrapSession: jest.fn(),
    verifyEmailCode: jest.fn(),
    resendSignUpCode: jest.fn(),
    deleteAccount: jest.fn(),
  })),
  resolvePremiumAccountSummary: jest.fn(() => ({
    status: "free",
    statusLabel: "Free plan",
    statusDetail: "Upgrade to Premium for ad-free playback, downloads, and premium voices.",
    entitlementDetail: "Generation entitlement status is syncing.",
    primaryAction: "purchase",
    primaryActionLabel: "Upgrade to Premium",
    showManageAction: false,
  })),
  getSupportedVoices: () => ["Puck", "Kore", "Iapetus", "Sulafat", "Umbriel", "Laomedeia", "Leda", "Pulcherrima", "Zephyr"],
  subredditIconService: {
    getIconUrl: jest.fn(async () => "https://example.com/icon.png"),
  },
}));

const mockGenerate = jest.fn(async () => false);
const mockLibraryRefresh = jest.fn(async () => undefined);
const mockLibraryRemoveEpisode = jest.fn(async () => undefined);
const mockPlaylistsRefresh = jest.fn(async () => undefined);
const mockCreatePlaylist = jest.fn(async () => undefined);
const mockUpdatePlaylist = jest.fn(async () => undefined);
const mockDeletePlaylist = jest.fn(async () => undefined);
const mockAddEpisodeToPlaylist = jest.fn(async () => undefined);
const mockRemoveEpisodeFromPlaylist = jest.fn(async () => undefined);
const mockDownloadsRefresh = jest.fn(async () => undefined);
const mockDownloadEpisode = jest.fn(async () => false);
const mockRemoveDownload = jest.fn(async () => false);
const mockSetCurrentEpisode = jest.fn();
const mockSetQueue = jest.fn();
const mockResetAudioState = jest.fn();
const mockSetPlaybackSpeed = jest.fn();
const mockSetUserSession = jest.fn();
const mockSetAuthGuidance = jest.fn();
const mockSetLastSignOutReason = jest.fn();
const mockRecordAuthFunnelEvent = jest.fn();
const mockSetVoicePreference = jest.fn();
const mockSetProfile = jest.fn();
const mockSetBlockBadLanguageEnabled = jest.fn();

type UserState = Pick<
  AppStore,
  | "profile"
  | "isAnonymous"
  | "userId"
  | "voicePreference"
  | "blockBadLanguageEnabled"
  | "safetyToggles"
  | "monetization"
  | "setProfile"
  | "setUserSession"
  | "setAuthGuidance"
  | "setLastSignOutReason"
  | "recordAuthFunnelEvent"
  | "setVoicePreference"
  | "setBlockBadLanguageEnabled"
>;

type AudioState = Pick<AppStore, "currentEpisode" | "playbackSpeed" | "setCurrentEpisode" | "setQueue" | "resetAudioState" | "setPlaybackSpeed">;

const baseUserProfile: NonNullable<UserState["profile"]> = {
  id: "user-1",
  role: "user",
  planTier: "free",
  dailyCount: 0,
  dailyLimit: 5,
  dailyCharsUsed: 0,
  dailyCharLimit: 20000,
  adRewardChars: 0,
  adRewardCounter: 0,
  lastResetAt: "2026-01-01T00:00:00.000Z",
  createdAt: "2025-12-31T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  trialGenerationsRemaining: 0,
  subscriptionCredits: 0,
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
  preferredVoice: null,
  preferredPlaybackSpeed: 1,
  preferredAudioQuality: "standard",
};

const baseMonetizationState: MonetizationState = {
  planTier: "free",
  entitlements: {
    proAccess: "unknown",
    generationAccess: "unknown",
    trialGenerationsRemaining: 3,
    subscriptionCredits: 0,
    rewardedGrantCount: 0,
    isPremium: false,
    premiumExpiresAt: null,
  },
  adPolicy: {
    enabled: true,
    showInterstitialOnGeneration: true,
    interstitialFrequency: 3,
    interstitialCounter: 0,
    prerollEnabled: false,
    prerollFrequency: 1,
    prerollCounter: 0,
    prerollCooldownSeconds: 120,
    prerollDailyCap: 8,
    prerollDailyCount: 0,
    prerollLastServedAt: null,
    prerollLastDayKey: "",
    prerollTimeoutMs: 2500,
  },
};

const baseUserState: UserState = {
  profile: baseUserProfile,
  isAnonymous: false,
  userId: baseUserProfile.id,
  voicePreference: "Puck",
  blockBadLanguageEnabled: false,
  monetization: baseMonetizationState,
  safetyToggles: {
    hotStoriesEnabled: true,
    accountTabEnabled: true,
    sessionDiagnosticsEnabled: false,
    bannerMessage: null,
    bannerType: null,
    readOnlyModeEnabled: false,
    adsEnabled: true,
  },
  setProfile: mockSetProfile,
  setUserSession: mockSetUserSession,
  setAuthGuidance: mockSetAuthGuidance,
  setLastSignOutReason: mockSetLastSignOutReason,
  recordAuthFunnelEvent: mockRecordAuthFunnelEvent,
  setVoicePreference: mockSetVoicePreference,
  setBlockBadLanguageEnabled: mockSetBlockBadLanguageEnabled,
};

const baseAudioState: AudioState = {
  currentEpisode: null,
  playbackSpeed: 1,
  setCurrentEpisode: mockSetCurrentEpisode,
  setQueue: mockSetQueue,
  resetAudioState: mockResetAudioState,
  setPlaybackSpeed: mockSetPlaybackSpeed,
};

const baseHotStoryCard: HotStoryCardModel = {
  key: "1-story",
  rank: 1,
  title: "Story title",
  subreddit: "r/test",
  reason: "Rising in the feed...",
  cacheHitCount: 10,
  likeCount: 321,
  playCount: 456,
  likedByMe: false,
  trendScore: 100,
  ageHours: 2,
  createdAt: "2026-01-01T00:00:00.000Z",
  durationSeconds: 120,
  voiceId: "Puck",
  audioMimeType: "audio/wav",
  redditUrlHash: "hash-1",
  episodeId: "episode-1",
  redditUrl: "https://www.reddit.com/r/test/comments/1",
  sourceAuthor: "alice",
  sourcePostId: "post-1",
  containsSwearing: false,
  iconUrl: "https://example.com/icon.png",
  audioUrl: "https://example.com/audio.wav",
  generationMode: "narration",
  podcastHostVoiceId: null,
  podcastGuestVoiceId: null,
};

function mockCreateDownloadsState(overrides?: Partial<DownloadsState>): DownloadsState {
  return {
    downloads: [],
    downloadByEpisodeId: {},
    progressByEpisodeId: {},
    quota: null,
    loading: false,
    errorMessage: null,
    refresh: mockDownloadsRefresh,
    isDownloaded: () => false,
    downloadEpisode: mockDownloadEpisode,
    removeDownload: mockRemoveDownload,
    resolvePlaybackEpisode: (episode: Episode) => episode,
    ...overrides,
  };
}

function mockCreateLibraryState(overrides?: Partial<LibraryState>): LibraryState {
  return {
    loading: false,
    episodes: [],
    pendingGenerations: [],
    errorMessage: null,
    refresh: mockLibraryRefresh,
    removeEpisode: mockLibraryRemoveEpisode,
    ...overrides,
  };
}

function mockCreatePlaylistsState(overrides?: Partial<PlaylistsState>): PlaylistsState {
  return {
    loading: false,
    playlists: [],
    errorMessage: null,
    refresh: mockPlaylistsRefresh,
    createPlaylist: mockCreatePlaylist,
    updatePlaylist: mockUpdatePlaylist,
    deletePlaylist: mockDeletePlaylist,
    addEpisodeToPlaylist: mockAddEpisodeToPlaylist,
    removeEpisodeFromPlaylist: mockRemoveEpisodeFromPlaylist,
    ...overrides,
  };
}

function mockCreateHotStoriesState(overrides?: Partial<UseHotStoriesFeedResult>): UseHotStoriesFeedResult {
  return {
    status: "success",
    feed: null,
    cards: [baseHotStoryCard],
    error: null,
    errorMessage: null,
    isFetching: false,
    hasPicks: true,
    lastSuccessfulFetchAt: "2026-01-01T00:00:00.000Z",
    refetch: async () => undefined,
    retry: async () => undefined,
    toggleLike: async () => null,
    ...overrides,
  };
}

const mockUseUserStore = useUserStore as jest.MockedFunction<typeof useUserStore>;
const mockUseAudioStore = useAudioStore as jest.MockedFunction<typeof useAudioStore>;
const mockUseDownloads = useDownloads as jest.MockedFunction<typeof useDownloads>;
const mockUseHotStoriesFeed = useHotStoriesFeed as jest.MockedFunction<typeof useHotStoriesFeed>;
const mockUseLibrary = useLibrary as jest.MockedFunction<typeof useLibrary>;
const mockUsePlaylists = usePlaylists as jest.MockedFunction<typeof usePlaylists>;
const mockRouterPush = router.push as jest.MockedFunction<typeof router.push>;

function mockStores(overrides?: { user?: Partial<UserState>; audio?: Partial<AudioState> }): void {
  const monetization: MonetizationState = {
    ...baseMonetizationState,
    ...overrides?.user?.monetization,
    entitlements: {
      ...baseMonetizationState.entitlements,
      ...overrides?.user?.monetization?.entitlements,
    },
    adPolicy: {
      ...baseMonetizationState.adPolicy,
      ...overrides?.user?.monetization?.adPolicy,
    },
  };
  const userState: UserState = {
    ...baseUserState,
    ...overrides?.user,
    monetization,
    safetyToggles: {
      ...baseUserState.safetyToggles,
      ...overrides?.user?.safetyToggles,
    },
  };
  const audioState: AudioState = {
    ...baseAudioState,
    ...overrides?.audio,
  };

  mockUseUserStore.mockImplementation(
    ((selector: (store: AppStore) => unknown) => selector(userState as unknown as AppStore)) as typeof useUserStore
  );
  mockUseAudioStore.mockImplementation(
    ((selector: (store: AppStore) => unknown) => selector(audioState as unknown as AppStore)) as typeof useAudioStore
  );
}

describe("paywall route trigger points", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockStores();
    mockUseDownloads.mockReturnValue(mockCreateDownloadsState());
    mockUseHotStoriesFeed.mockReturnValue(mockCreateHotStoriesState());
    mockUseLibrary.mockReturnValue(mockCreateLibraryState());
    mockUsePlaylists.mockReturnValue(mockCreatePlaylistsState());
  });

  it("renders the account profile with premium action controls", () => {
    render(<AccountScreen />);

    expect(screen.getByText("Account Overview")).toBeTruthy();
    expect(screen.getByText("Free plan")).toBeTruthy();
    expect(screen.getByText("Sign Out")).toBeTruthy();
<<<<<<< Updated upstream
    expect(screen.getByText("Delete Account or Account Data")).toBeTruthy();
=======
    expect(screen.getByText(/Delete account or data at/)).toBeTruthy();
>>>>>>> Stashed changes
    expect(screen.getByText("Upgrade to Premium")).toBeTruthy();
  });

  it("does not show Home podcast mode toggle in Hot This Week header", () => {
    render(<HomeScreen />);

    expect(screen.queryByText("Podcast Mode")).toBeNull();
  });

  it("shows the settings voice upgrade copy for free users", () => {
    render(<SettingsScreen />);

    expect(screen.getByText("Pro voices are included with Premium. Tap a Pro voice to upgrade.")).toBeTruthy();
    expect(screen.getAllByText("Pro-only voice. Upgrade to Premium to unlock this voice.").length).toBeGreaterThan(0);
  });

  it("opens paywall when tapping a gated Pro voice in settings", () => {
    render(<SettingsScreen />);

    fireEvent.press(screen.getByLabelText("Kore voice. Pro only. Upgrade to Premium to unlock this voice."));

    expect(mockRouterPush).toHaveBeenCalledWith("/(modals)/paywall");
  });

  it("does not open paywall when selecting Create podcast mode for free users", () => {
    render(<CreateScreen />);

    fireEvent.press(screen.getByText("Podcast Mode (Experimental)"));

    expect(screen.getByText("Podcast ready")).toBeTruthy();
    expect(screen.getByText("Podcast mode will queue a two-voice episode using Puck and Kore.")).toBeTruthy();
    expect(mockRouterPush).not.toHaveBeenCalledWith("/(modals)/paywall");
  });

  it("keeps Create focused for anonymous users and removes search/recent blocks", () => {
    mockStores({
      user: {
        isAnonymous: true,
        profile: null,
      },
    });

    render(<CreateScreen />);

    expect(screen.queryByText("Sync your library")).toBeNull();
    expect(screen.queryByText("Sign in to access your episodes on any device.")).toBeNull();
    expect(screen.getByText("Generation balance")).toBeTruthy();
    expect(screen.getByText("Sign in to keep your balance synced.")).toBeTruthy();
    expect(screen.queryByText("Search stories")).toBeNull();
    expect(screen.queryByText("Recently Saved")).toBeNull();
  });

  it("opens paywall from Library downloads upgrade CTA for free users", () => {
    render(<LibraryScreen />);

    fireEvent.press(screen.getByText("Downloads"));
    expect(screen.getByText("Premium downloads")).toBeTruthy();

    fireEvent.press(screen.getAllByText("Upgrade")[0]);

    expect(mockRouterPush).toHaveBeenCalledWith("/(modals)/paywall");
  });

  it("opens paywall from Library playlists upgrade CTA for free users", () => {
    render(<LibraryScreen />);

    fireEvent.press(screen.getByText("Playlists"));
    expect(screen.getByText("Premium playlists")).toBeTruthy();

    fireEvent.press(screen.getAllByText("Upgrade")[0]);

    expect(mockRouterPush).toHaveBeenCalledWith("/(modals)/paywall");
  });
});
