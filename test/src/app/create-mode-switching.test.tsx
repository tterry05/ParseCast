import React from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { router } from "expo-router";

import CreateScreen from "@/app/(tabs)/create";
import { useGenerateAudio } from "@/src/features/generation";
import { useLibrary } from "@/src/features/library";
import { useOfflineState } from "@/src/hooks/useOfflineState";
import { getSupportedVoices } from "@/src/services";
import { useUserStore } from "@/src/store";
import type { AppStore } from "@/src/store/store.types";
import type { MonetizationState } from "@/src/types/monetization";

jest.mock("expo-router", () => ({
  router: {
    push: jest.fn(),
  },
  useFocusEffect: jest.fn(),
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

jest.mock("@/src/features/generation", () => ({
  useGenerateAudio: jest.fn(),
}));

jest.mock("@/src/features/library", () => ({
  useLibrary: jest.fn(),
}));

jest.mock("@/src/features/auth", () => ({
  resolveAccountEntryRoute: jest.fn(() => "/(tabs)/account"),
}));

jest.mock("@/src/hooks/useOfflineState", () => ({
  useOfflineState: jest.fn(),
}));

jest.mock("@/src/store", () => ({
  useAudioStore: jest.fn(),
  useSystemStore: jest.fn(),
  useUserStore: jest.fn(),
}));

jest.mock("@/src/components/ui/AlbumCard", () => ({
  AlbumCard: () => null,
}));

jest.mock("@/src/components/ui/GenerationErrorNotice", () => ({
  GenerationErrorNotice: () => null,
}));

jest.mock("@/src/services", () => ({
  adminService: {},
  audioService: {},
  subredditIconService: {},
  getSupportedVoices: jest.fn(() => ["Puck", "Kore", "Iapetus", "Sulafat", "Umbriel", "Laomedeia", "Leda", "Pulcherrima", "Zephyr"]),
}));

type CreateUserState = Pick<AppStore, "voicePreference" | "profile" | "isAnonymous" | "safetyToggles" | "monetization">;

const mockUseGenerateAudio = useGenerateAudio as jest.MockedFunction<typeof useGenerateAudio>;
const mockUseLibrary = useLibrary as jest.MockedFunction<typeof useLibrary>;
const mockUseOfflineState = useOfflineState as jest.MockedFunction<typeof useOfflineState>;
const mockUseUserStore = useUserStore as jest.MockedFunction<typeof useUserStore>;
const mockRouterPush = router.push as jest.MockedFunction<typeof router.push>;
const mockGenerateAudio = jest.fn();
type GenerateHookState = ReturnType<typeof useGenerateAudio>;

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

const baseUserState: CreateUserState = {
  voicePreference: "Zephyr",
  profile: null,
  isAnonymous: false,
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
};

function mockUserStore(overrides?: Partial<CreateUserState>): void {
  const state: CreateUserState = {
    ...baseUserState,
    ...overrides,
  };

  mockUseUserStore.mockImplementation(
    ((selector: (store: AppStore) => unknown) => selector(state as unknown as AppStore)) as typeof useUserStore
  );
}

function mockLibraryState(): void {
  mockUseLibrary.mockReturnValue(
    {
      episodes: [],
      pendingGenerations: [],
      refresh: jest.fn(async () => undefined),
    } as never
  );
}

function mockGenerateHook(overrides?: Partial<GenerateHookState>): void {
  mockUseGenerateAudio.mockReturnValue(
    {
      loading: false,
      problem: null,
      statusMessage: "Ready to queue your first episode.",
      generate: mockGenerateAudio,
      ...overrides,
    } as never
  );
}

function renderCreateScreen(overrides?: Partial<CreateUserState>, generateOverrides?: Partial<GenerateHookState>): void {
  mockUserStore(overrides);
  mockLibraryState();
  mockGenerateHook(generateOverrides);
  render(<CreateScreen />);
}

describe("Create mode switching", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseOfflineState.mockReturnValue(false);
  });

  it("renders only the Reddit card and removes greeting/sync cards", () => {
    renderCreateScreen({
      isAnonymous: true,
    });

    const cards = screen.getAllByTestId(/^create-.*-card$/);
    expect(within(cards[0]!).getByText("Reddit Link")).toBeTruthy();
    expect(cards).toHaveLength(1);
    expect(screen.queryByText("Sync your library")).toBeNull();
    expect(screen.queryByText(/^Good (morning|afternoon|evening|night)/)).toBeNull();
  });

  it("updates the visible mode copy when the toggle changes", () => {
    renderCreateScreen();
    expect(screen.getByText("Narration ready")).toBeTruthy();
    expect(screen.getByText("Narration mode will queue a single-voice episode using Zephyr.")).toBeTruthy();

    act(() => {
      fireEvent.press(screen.getByText("Podcast Mode (Experimental)"));
    });

    expect(screen.queryByText("Narration ready")).toBeNull();
    expect(screen.getByText("Podcast ready")).toBeTruthy();
    expect(screen.getByText("Podcast mode will queue a two-voice episode using Zephyr and Kore.")).toBeTruthy();
  });

  it("queues a narration request with the selected voice and returns to library on success", async () => {
    renderCreateScreen();
    mockGenerateAudio.mockResolvedValue({ outcome: "queued" } as never);

    const redditUrl = "https://www.reddit.com/r/reactnative/comments/abc123/example_post/";
    fireEvent.changeText(screen.getByPlaceholderText("https://reddit.com/r/..."), redditUrl);

    await act(async () => {
      fireEvent.press(screen.getByText("Generate Episode"));
      await Promise.resolve();
    });

    await waitFor(() =>
      expect(mockGenerateAudio).toHaveBeenCalledWith(
        expect.objectContaining({
          redditUrl,
          voiceId: "Zephyr",
          mode: "narration",
        })
      )
    );
    await waitFor(() => expect(mockRouterPush).toHaveBeenCalledWith(expect.stringMatching(/^\/\(tabs\)\/library\?generationQueuedSync=\d+$/)));
    expect(screen.getByPlaceholderText("https://reddit.com/r/...").props.value).toBe("");
  });

  it("queues a podcast request with the selected host and guest voices", async () => {
    renderCreateScreen();
    mockGenerateAudio.mockResolvedValue({ outcome: "queued" } as never);

    act(() => {
      fireEvent.press(screen.getByText("Podcast Mode (Experimental)"));
    });

    const redditUrl = "https://www.reddit.com/r/reactnative/comments/abc123/example_post/";
    fireEvent.changeText(screen.getByPlaceholderText("https://reddit.com/r/..."), redditUrl);

    await act(async () => {
      fireEvent.press(screen.getByText("Generate Episode"));
      await Promise.resolve();
    });

    await waitFor(() =>
      expect(mockGenerateAudio).toHaveBeenCalledWith(
        expect.objectContaining({
          redditUrl,
          voiceId: "Zephyr",
          mode: "podcast",
          podcastHostVoiceId: "Zephyr",
          podcastGuestVoiceId: "Kore",
        })
      )
    );
    await waitFor(() => expect(mockRouterPush).toHaveBeenCalledWith(expect.stringMatching(/^\/\(tabs\)\/library\?generationQueuedSync=\d+$/)));
  });

  it("queues a podcast request with user-selected non-default host and guest voices", async () => {
    renderCreateScreen();
    mockGenerateAudio.mockResolvedValue({ outcome: "queued" } as never);
    const supportedVoices = getSupportedVoices();
    const expectedHostVoice = supportedVoices[(supportedVoices.indexOf("Zephyr") + 1) % supportedVoices.length]!;
    const expectedGuestVoice = supportedVoices[(supportedVoices.indexOf("Kore") + 1) % supportedVoices.length]!;

    act(() => {
      fireEvent.press(screen.getByText("Podcast Mode (Experimental)"));
    });

    await waitFor(() => expect(screen.getByTestId("podcast-host-voice-picker")).toBeTruthy());
    await waitFor(() => expect(screen.getByTestId("podcast-guest-voice-picker")).toBeTruthy());

    act(() => {
      fireEvent.press(screen.getByTestId("podcast-host-voice-picker"));
      fireEvent.press(screen.getByTestId("podcast-guest-voice-picker"));
    });

    const redditUrl = "https://www.reddit.com/r/reactnative/comments/abc123/example_post/";
    fireEvent.changeText(screen.getByPlaceholderText("https://reddit.com/r/..."), redditUrl);

    await act(async () => {
      fireEvent.press(screen.getByText("Generate Episode"));
      await Promise.resolve();
    });

    await waitFor(() =>
      expect(mockGenerateAudio).toHaveBeenCalledWith(
        expect.objectContaining({
          redditUrl,
          voiceId: expectedHostVoice,
          mode: "podcast",
          podcastHostVoiceId: expectedHostVoice,
          podcastGuestVoiceId: expectedGuestVoice,
        })
      )
    );
  });

  it("allows selecting the same voice for podcast host and speaker", async () => {
    renderCreateScreen();
    mockGenerateAudio.mockResolvedValue({ outcome: "queued" } as never);
    const supportedVoices = getSupportedVoices();
    const sharedVoice = "Puck";
    const hostSelectionSteps =
      (supportedVoices.indexOf(sharedVoice) - supportedVoices.indexOf("Zephyr") + supportedVoices.length) %
      supportedVoices.length;
    const guestSelectionSteps =
      (supportedVoices.indexOf(sharedVoice) - supportedVoices.indexOf("Kore") + supportedVoices.length) %
      supportedVoices.length;

    act(() => {
      fireEvent.press(screen.getByText("Podcast Mode (Experimental)"));
    });

    await waitFor(() => expect(screen.getByTestId("podcast-host-voice-picker")).toBeTruthy());
    await waitFor(() => expect(screen.getByTestId("podcast-guest-voice-picker")).toBeTruthy());

    for (let i = 0; i < hostSelectionSteps; i += 1) {
      await act(async () => {
        fireEvent.press(screen.getByTestId("podcast-host-voice-picker"));
        await Promise.resolve();
      });
    }

    for (let i = 0; i < guestSelectionSteps; i += 1) {
      await act(async () => {
        fireEvent.press(screen.getByTestId("podcast-guest-voice-picker"));
        await Promise.resolve();
      });
    }

    const redditUrl = "https://www.reddit.com/r/reactnative/comments/abc123/example_post/";
    fireEvent.changeText(screen.getByPlaceholderText("https://reddit.com/r/..."), redditUrl);

    await act(async () => {
      fireEvent.press(screen.getByText("Generate Episode"));
      await Promise.resolve();
    });

    await waitFor(() =>
      expect(mockGenerateAudio).toHaveBeenCalledWith(
        expect.objectContaining({
          redditUrl,
          voiceId: sharedVoice,
          mode: "podcast",
          podcastHostVoiceId: sharedVoice,
          podcastGuestVoiceId: sharedVoice,
        })
      )
    );
  });

  it("shows cache reuse without navigating away", async () => {
    renderCreateScreen();
    mockGenerateAudio.mockResolvedValue(
      {
        outcome: "cache_reused",
        response: {
          requestId: "request-cache",
          accepted: false,
          outcome: "cache_reused",
          resolvedReddit: {
            canonicalUrl: "https://www.reddit.com/r/reactnative/comments/abc123/example_post/",
            redditUrlHash: "hash-abc123",
          },
          episode: {
            id: "episode-1",
          },
          detail: "Cached episode reused for this voice. No additional credit was consumed. Episode saved to your library.",
          cacheHit: {
            detail: "Cached episode reused for this voice. No additional credit was consumed. Episode saved to your library.",
            refund: {
              attempted: true,
              refunded: false,
              reason: "missing_ledger",
              message: "No additional credit was consumed.",
            },
            libraryAdd: {
              attempted: true,
              addedToLibrary: true,
              reason: "saved",
              message: "Episode saved to your library.",
            },
          },
        },
      } as never
    );

    const redditUrl = "https://www.reddit.com/r/reactnative/comments/abc123/example_post/";
    fireEvent.changeText(screen.getByPlaceholderText("https://reddit.com/r/..."), redditUrl);

    await act(async () => {
      fireEvent.press(screen.getByText("Generate Episode"));
      await Promise.resolve();
    });

    await waitFor(() => expect(screen.getByText("Already Generated")).toBeTruthy());
    expect(mockRouterPush).not.toHaveBeenCalled();
    expect(screen.getByPlaceholderText("https://reddit.com/r/...").props.value).toBe("");
  });

  it("shows the remaining generation balance summary inline inside the Reddit card for non-pro users", () => {
    renderCreateScreen({
      isAnonymous: true,
      monetization: {
        ...baseMonetizationState,
        entitlements: {
          ...baseMonetizationState.entitlements,
          trialGenerationsRemaining: 2,
          subscriptionCredits: 1,
        },
      },
    });

    const redditCard = screen.getByTestId("create-reddit-card");
    const inlineBalance = within(redditCard).getByTestId("create-inline-generation-balance");
    expect(inlineBalance).toBeTruthy();
    expect(within(inlineBalance).getByText("3 generations remaining")).toBeTruthy();
    expect(within(inlineBalance).getByText("Create an account to unlock more generations.")).toBeTruthy();
  });

  it("shows inline pro generation balance for pro users", () => {
    renderCreateScreen({
      monetization: {
        ...baseMonetizationState,
        planTier: "pro",
        entitlements: {
          ...baseMonetizationState.entitlements,
          proAccess: "active",
          trialGenerationsRemaining: 0,
          subscriptionCredits: 42,
          proGenerationsRemaining: 42,
          proGenerationsCap: 75,
          isPremium: true,
        },
      },
    });

    const redditCard = screen.getByTestId("create-reddit-card");
    const inlineBalance = within(redditCard).getByTestId("create-inline-generation-balance");
    expect(inlineBalance).toBeTruthy();
    expect(within(inlineBalance).getByText("42 generations remaining")).toBeTruthy();
    expect(within(inlineBalance).queryByText(/Trial\s+\d+/i)).toBeNull();
  });

  it("removes the sync library card while keeping create sections visible for anonymous users", () => {
    renderCreateScreen({
      isAnonymous: true,
      profile: null,
    });

    expect(screen.queryByText("Sync your library")).toBeNull();
    expect(screen.queryByText("Sign in to access your episodes on any device.")).toBeNull();
    expect(screen.getByText("Reddit Link")).toBeTruthy();
    expect(screen.getByText("Generate Episode")).toBeTruthy();
    expect(screen.getByText("3 generations remaining")).toBeTruthy();
  });

  it("shows a processing notice while the request is submitting", () => {
    renderCreateScreen(undefined, {
      loading: true,
      statusMessage: "Submitting to the queue...",
    });

    expect(screen.getByText("Submitting to the queue...")).toBeTruthy();
  });

  it("blocks generation requests while offline", async () => {
    mockUseOfflineState.mockReturnValue(true);
    renderCreateScreen();

    fireEvent.changeText(screen.getByPlaceholderText("https://reddit.com/r/..."), "https://www.reddit.com/r/reactnative/comments/abc123/example_post/");

    await act(async () => {
      fireEvent.press(screen.getByText("Generate Episode"));
      await Promise.resolve();
    });

    expect(mockGenerateAudio).not.toHaveBeenCalled();
    expect(screen.getByText("You're offline. Connect to the internet to generate new episodes.")).toBeTruthy();
  });
});
