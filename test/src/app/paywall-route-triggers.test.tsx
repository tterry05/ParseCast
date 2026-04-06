import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Alert } from "react-native";

import AccountScreen from "@/app/(tabs)/account";
import CreateScreen from "@/app/(tabs)/create";
import HomeScreen from "@/app/(tabs)/index";
import SettingsScreen from "@/app/(tabs)/settings";
import { useDownloads, type DownloadsState } from "@/src/features/downloads";
import { useAppStore, useAudioStore, useSystemStore, useUserStore } from "@/src/store";
import type { AppStore } from "@/src/store/store.types";
import type { Episode, GenerateAudioRequest, GenerationJobListItem, ProblemDetails } from "@/src/types";
import { router } from "expo-router";

interface MockGenerationJobsResponse {
  error: null;
  data: {
    fetchedAt: string;
    jobs: GenerationJobListItem[];
  };
}

const mockListGenerationJobs = jest.fn<Promise<MockGenerationJobsResponse>, [unknown?]>(async () => ({
  error: null,
  data: {
    fetchedAt: "2026-01-01T00:00:00.000Z",
    jobs: [],
  },
}));
const mockRefreshLibrary = jest.fn(async () => undefined);
const mockGenerate = jest.fn<Promise<boolean>, [GenerateAudioRequest]>(async () => false);
const mockHotStoriesRefetch = jest.fn(async () => undefined);
const mockGenerationState: {
  loading: boolean;
  problem: ProblemDetails | null;
  statusMessage: string | null;
} = {
  loading: false,
  problem: null,
  statusMessage: null,
};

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
  useAppStore: jest.fn(),
  useAudioStore: jest.fn(),
  useSystemStore: jest.fn(),
  useUserStore: jest.fn(),
}));

jest.mock("@/src/services", () => ({
  audioService: {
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
    listGenerationJobs: (request?: unknown) => mockListGenerationJobs(request),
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
  },
  ProfileService: jest.fn().mockImplementation(() => ({
    signUpWithEmail: jest.fn(),
    signInWithEmail: jest.fn(),
    signOut: jest.fn(),
    bootstrapSession: jest.fn(),
    verifyEmailCode: jest.fn(),
    resendSignUpCode: jest.fn(),
  })),
  CaptchaService: jest.fn().mockImplementation(() => ({
    isEnabled: () => false,
    validateConfig: () => ({ valid: true, message: null }),
  })),
  toUserFriendlyCaptchaErrorMessage: () => "Captcha failed.",
  getSupportedVoices: () => ["Puck", "Kore", "Iapetus", "Sulafat", "Umbriel", "Laomedeia", "Leda", "Pulcherrima", "Zephyr"],
  AdminService: jest.fn().mockImplementation(() => ({
    saveRolloutSettings: jest.fn(async () => ({
      ok: true,
      requestId: "req-test",
    })),
    saveVoiceCacheSafety: jest.fn(async () => ({
      ok: true,
      requestId: "req-test",
    })),
  })),
  subredditIconService: {
    getIconUrl: jest.fn(async () => "https://example.com/icon.png"),
  },
}));

jest.mock("@/src/services/monetization", () => ({
  showRewardedAd: jest.fn(async () => ({
    completed: false,
    errorReason: "No ad available",
  })),
}));

jest.mock("@/src/features/generation", () => ({
  useGenerateAudio: () => ({
    loading: mockGenerationState.loading,
    problem: mockGenerationState.problem,
    statusMessage: mockGenerationState.statusMessage,
    generate: mockGenerate,
  }),
}));

jest.mock("@/src/features/library", () => ({
  useLibrary: () => ({
    episodes: [],
    pendingGenerations: [],
    loading: false,
    errorMessage: null,
    refresh: () => mockRefreshLibrary(),
    removeEpisode: jest.fn(async () => undefined),
  }),
  useSaveToLibrary: () => ({
    saveCurrentEpisode: jest.fn(async () => false),
    isSaving: false,
    saveError: null,
  }),
}));

jest.mock("@/src/features/hot-stories", () => ({
  filterHotStoryCards: (cards: readonly unknown[]) => [...cards],
  useHotStoriesFeed: () => ({
    status: "success",
    feed: null,
    cards: [],
    error: null,
    errorMessage: null,
    isFetching: false,
    hasPicks: false,
    lastSuccessfulFetchAt: null,
    refetch: () => mockHotStoriesRefetch(),
    retry: jest.fn(async () => undefined),
    toggleLike: jest.fn(async () => null),
  }),
}));

jest.mock("@/src/features/downloads", () => ({
  useDownloads: jest.fn(),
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

type UserState = Pick<
  AppStore,
  | "profile"
  | "isAnonymous"
  | "voicePreference"
  | "safetyToggles"
  | "setProfile"
  | "setUserSession"
  | "setAuthGuidance"
  | "setLastSignOutReason"
  | "recordAuthFunnelEvent"
  | "setVoicePreference"
>;
type AudioState = Pick<AppStore, "currentEpisode" | "setCurrentEpisode" | "resetAudioState">;
type SystemState = Pick<AppStore, "isGenerationLocked" | "lockdownReason" | "setGenerationLockdown">;

const mockUseUserStore = useUserStore as jest.MockedFunction<typeof useUserStore>;
const mockUseAudioStore = useAudioStore as jest.MockedFunction<typeof useAudioStore>;
const mockUseSystemStore = useSystemStore as jest.MockedFunction<typeof useSystemStore>;
const mockUseAppStore = useAppStore as jest.MockedFunction<typeof useAppStore> & { getState: () => AppStore };
const mockUseDownloads = useDownloads as jest.MockedFunction<typeof useDownloads>;
const mockRouterPush = router.push as jest.MockedFunction<typeof router.push>;

const baseUserState: UserState = {
  profile: {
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
    preferredVoice: null,
    preferredPlaybackSpeed: 1,
    preferredAudioQuality: "standard",
  },
  isAnonymous: false,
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
  setUserSession: jest.fn(),
  setAuthGuidance: jest.fn(),
  setLastSignOutReason: jest.fn(),
  recordAuthFunnelEvent: jest.fn(),
  setVoicePreference: jest.fn(),
};

const baseAudioState: AudioState = {
  currentEpisode: null,
  setCurrentEpisode: jest.fn(),
  resetAudioState: jest.fn(),
};

const baseSystemState: SystemState = {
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
  user?: Partial<UserState>;
  audio?: Partial<AudioState>;
  system?: Partial<SystemState>;
  bootstrap?: Partial<Pick<AppStore, "bootstrapStatus" | "bootstrapError" | "setBootstrapStatus">>;
}): void {
  const userState: UserState = {
    ...baseUserState,
    ...overrides?.user,
  };
  const audioState: AudioState = {
    ...baseAudioState,
    ...overrides?.audio,
  };
  const systemState: SystemState = {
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

const completedGenerationJob: GenerationJobListItem = {
  id: "job-completed-1",
  status: "succeeded",
  generationMode: "narration",
  requestedVoiceId: "Puck",
  podcastHostVoiceId: null,
  podcastGuestVoiceId: null,
  canonicalUrl: "https://www.reddit.com/r/test/comments/abc123/story/",
  redditUrlHash: "abc123",
  triggerSource: "home",
  requestId: "req-1",
  episodeId: "episode-1",
  errorMessage: null,
  retryable: false,
  createdAt: "2026-01-01T00:00:00.000Z",
  startedAt: "2026-01-01T00:00:10.000Z",
  completedAt: "2026-01-01T00:00:20.000Z",
};

const failedGenerationJob: GenerationJobListItem = {
  id: "job-failed-1",
  status: "failed",
  generationMode: "narration",
  requestedVoiceId: "Puck",
  podcastHostVoiceId: null,
  podcastGuestVoiceId: null,
  canonicalUrl: "https://www.reddit.com/r/test/comments/abc123/story/",
  redditUrlHash: "abc123",
  triggerSource: "home",
  requestId: "req-failed-1",
  episodeId: null,
  errorMessage: "Reddit fetch failed with HTTP 403.",
  retryable: true,
  createdAt: "2026-01-01T00:00:00.000Z",
  startedAt: "2026-01-01T00:00:10.000Z",
  completedAt: "2026-01-01T00:00:20.000Z",
};

const currentEpisodeFixture: Episode = {
  id: "episode-now-playing",
  redditUrl: "https://www.reddit.com/r/test/comments/abc123/story/",
  redditUrlHash: "abc123",
  subreddit: "test",
  title: "Current episode title",
  sourcePostId: "abc123",
  sourceAuthor: "test-author",
  audioUrl: "https://example.com/audio.mp3",
  audioMimeType: "audio/mpeg",
  durationSeconds: 120,
  voiceId: "Puck",
  generationMode: "narration",
  podcastHostVoiceId: null,
  podcastGuestVoiceId: null,
  generationModel: "gemini",
  generationPromptVersion: "v1",
  createdAt: "2026-01-01T00:00:00.000Z",
};

describe("paywall route trigger points", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGenerate.mockReset();
    mockGenerate.mockResolvedValue(false);
    mockHotStoriesRefetch.mockReset();
    mockHotStoriesRefetch.mockResolvedValue(undefined);
    mockGenerationState.loading = false;
    mockGenerationState.problem = null;
    mockGenerationState.statusMessage = null;
    mockListGenerationJobs.mockImplementation(async () => ({
      error: null,
      data: {
        fetchedAt: "2026-01-01T00:00:00.000Z",
        jobs: [],
      },
    }));
    mockRefreshLibrary.mockImplementation(async () => undefined);
    mockStores();
    mockUseDownloads.mockReturnValue(createDownloadsState());
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("opens paywall from Account membership card for signed-in free users", () => {
    render(<AccountScreen />);

    fireEvent.press(screen.getByText("Upgrade to Premium"));

    expect(mockRouterPush).toHaveBeenCalledWith("/(modals)/paywall");
  });

  it("does not show Home podcast mode toggle in Hot This Week header", () => {
    render(<HomeScreen />);

    expect(screen.queryByText("Podcast Mode")).toBeNull();
  });

  it("does not open paywall when selecting Create podcast mode for free users", () => {
    render(<CreateScreen />);

    const podcastToggle = screen.getByText("Podcast Mode (Experimental)");
    fireEvent.press(podcastToggle);

    expect(screen.getByText("What is Podcast Mode?")).toBeTruthy();
    expect(mockRouterPush).not.toHaveBeenCalledWith("/(modals)/paywall");
  });

  it("does not render the retired Create now-playing card", () => {
    mockStores({
      audio: {
        currentEpisode: currentEpisodeFixture,
      },
    });

    render(<CreateScreen />);

    expect(screen.queryByText("Now Playing")).toBeNull();
  });

  it("shows anonymous lifetime quota copy and removes search/recent blocks on Create", () => {
    mockStores({
      user: {
        isAnonymous: true,
      },
    });

    render(<CreateScreen />);

    expect(screen.getByText("3 lifetime generations")).toBeTruthy();
    expect(screen.queryByText("Search stories")).toBeNull();
    expect(screen.queryByText("Recently Saved")).toBeNull();
  });

  it("shows monthly generation count copy for pro users on Create", () => {
    mockStores({
      user: {
        profile: {
          ...(baseUserState.profile as NonNullable<UserState["profile"]>),
          planTier: "pro",
          subscriptionCredits: 72,
          isPremium: true,
        },
      },
    });

    render(<CreateScreen />);

    expect(screen.getByText("Pro 72/100 generations left this month")).toBeTruthy();
  });

  it("shows trial generation count copy for signed-in free users on Create", () => {
    mockStores({
      user: {
        profile: {
          ...(baseUserState.profile as NonNullable<UserState["profile"]>),
          trialGenerationsRemaining: 2,
        },
      },
    });

    render(<CreateScreen />);

    expect(screen.getByText("2 trial generations remaining")).toBeTruthy();
  });

  it("alerts and refreshes when a newly observed generation completes between polls", async () => {
    jest.useFakeTimers();
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);

    mockListGenerationJobs
      .mockResolvedValueOnce({
        error: null,
        data: {
          fetchedAt: "2026-01-01T00:00:00.000Z",
          jobs: [],
        },
      })
      .mockResolvedValueOnce({
        error: null,
        data: {
          fetchedAt: "2026-01-01T00:00:10.000Z",
          jobs: [completedGenerationJob],
        },
      });

    render(<CreateScreen />);

    await act(async () => {
      await Promise.resolve();
    });

    expect(mockListGenerationJobs).toHaveBeenCalledTimes(1);

    await act(async () => {
      jest.advanceTimersByTime(10_000);
      await Promise.resolve();
    });

    expect(mockListGenerationJobs).toHaveBeenCalledTimes(2);
    expect(alertSpy).toHaveBeenCalledWith("Episode ready", "Your narration episode is ready in Library.");
    expect(mockRefreshLibrary).toHaveBeenCalled();

    alertSpy.mockRestore();
  });

  it("shows a friendly generation failure notice instead of a raw system alert", async () => {
    jest.useFakeTimers();
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);

    mockListGenerationJobs
      .mockResolvedValueOnce({
        error: null,
        data: {
          fetchedAt: "2026-01-01T00:00:00.000Z",
          jobs: [],
        },
      })
      .mockResolvedValueOnce({
        error: null,
        data: {
          fetchedAt: "2026-01-01T00:00:10.000Z",
          jobs: [failedGenerationJob],
        },
      });

    render(<CreateScreen />);

    await act(async () => {
      await Promise.resolve();
    });

    await act(async () => {
      jest.advanceTimersByTime(10_000);
      await Promise.resolve();
    });

    expect(screen.getByText("This Reddit post can't be processed")).toBeTruthy();
    expect(screen.getByText("Retry once")).toBeTruthy();
    expect(alertSpy.mock.calls.some((call) => call[0] === "Generation failed")).toBe(false);

    alertSpy.mockRestore();
  });

  it("allows one retry for failed generation jobs from the inline error notice", async () => {
    jest.useFakeTimers();
    mockGenerate.mockResolvedValue(true);
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);

    mockListGenerationJobs
      .mockResolvedValueOnce({
        error: null,
        data: {
          fetchedAt: "2026-01-01T00:00:00.000Z",
          jobs: [],
        },
      })
      .mockResolvedValueOnce({
        error: null,
        data: {
          fetchedAt: "2026-01-01T00:00:10.000Z",
          jobs: [failedGenerationJob],
        },
      });

    render(<CreateScreen />);

    await act(async () => {
      await Promise.resolve();
    });

    await act(async () => {
      jest.advanceTimersByTime(10_000);
      await Promise.resolve();
    });

    await act(async () => {
      fireEvent.press(screen.getByText("Retry once"));
      await Promise.resolve();
    });

    expect(mockGenerate).toHaveBeenCalledWith(
      expect.objectContaining({
        redditUrl: failedGenerationJob.canonicalUrl,
        mode: failedGenerationJob.generationMode,
        voiceId: failedGenerationJob.requestedVoiceId,
      })
    );
    expect(alertSpy.mock.calls.some((call) => call[0] === "Generation failed")).toBe(false);

    alertSpy.mockRestore();
  });

  it("prompts Report Issue after one retry fails for edge-function submit errors", async () => {
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const firstSubmitFailureProblem: ProblemDetails = {
      type: "urn:parsecast:problems:function-request-failed",
      title: "Function request failed",
      status: 500,
      detail: "Edge function generation-jobs failed with HTTP 500.",
    };
    const retrySubmitFailureProblem: ProblemDetails = {
      type: "urn:parsecast:problems:function-request-failed",
      title: "Function request failed",
      status: 500,
      detail: "Edge function generation-jobs failed again with HTTP 500.",
    };

    mockGenerate.mockResolvedValue(false);

    const { rerender } = render(<CreateScreen />);

    await act(async () => {
      fireEvent.changeText(
        screen.getByPlaceholderText("Reddit URL, /r/subreddit/s/id, or post ID"),
        "https://www.reddit.com/r/test/comments/abc123/story/"
      );
    });

    await act(async () => {
      fireEvent.press(screen.getByText("Go"));
      await Promise.resolve();
    });

    mockGenerationState.problem = firstSubmitFailureProblem;

    await act(async () => {
      rerender(<CreateScreen />);
      await Promise.resolve();
    });

    expect(screen.getByText("Generation service hit an error")).toBeTruthy();
    expect(screen.getByText("Retry once")).toBeTruthy();
    expect(screen.queryByText("Report Issue")).toBeNull();

    await act(async () => {
      fireEvent.press(screen.getByText("Retry once"));
      await Promise.resolve();
    });

    mockGenerationState.problem = retrySubmitFailureProblem;

    await act(async () => {
      rerender(<CreateScreen />);
      await Promise.resolve();
    });

    const retryPayload = mockGenerate.mock.calls[1]?.[0];
    expect(mockGenerate).toHaveBeenCalledTimes(2);
    expect(retryPayload).toEqual(
      expect.objectContaining({
        redditUrl: "https://www.reddit.com/r/test/comments/abc123/story/",
      })
    );
    expect(retryPayload?.requestId?.startsWith("mobile-retry-")).toBe(true);
    expect(screen.queryByText("Retry once")).toBeNull();
    expect(screen.getByText("Report Issue")).toBeTruthy();
    expect(screen.getByText(/after one retry/i)).toBeTruthy();

    await act(async () => {
      fireEvent.press(screen.getByText("Report Issue"));
      await Promise.resolve();
    });

    expect(mockRouterPush).toHaveBeenCalledWith("/(modals)/report-issue?source=generation_error");
    expect(alertSpy.mock.calls.some((call) => call[0] === "Generation failed")).toBe(false);

    alertSpy.mockRestore();
  });
});
