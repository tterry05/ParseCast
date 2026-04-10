import { act, renderHook, waitFor } from "@testing-library/react-native";

import { audioService } from "@/src/services";
import { useSystemStore, useUserStore } from "@/src/store";
import type { AppStore } from "@/src/store/store.types";
import type { UserProfile } from "@/src/types/profile";

const mockBootstrapSession = jest.fn();

jest.mock("@/src/services", () => ({
  audioService: {
    getClientConfig: jest.fn(),
  },
  ProfileService: jest.fn().mockImplementation(() => ({
    bootstrapSession: mockBootstrapSession,
  })),
}));

jest.mock("@/src/store", () => ({
  useUserStore: jest.fn(),
  useSystemStore: jest.fn(),
}));

jest.mock("@/src/utils/client-logger", () => ({
  createClientLogger: () => ({
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  }),
}));

type BootstrapUserState = Pick<
  AppStore,
  | "bootstrapStatus"
  | "bootstrapError"
  | "setBootstrapStatus"
  | "clearUserSession"
  | "setUserSession"
  | "setAuthGuidance"
  | "recordSessionRefreshOutcome"
  | "setLastSignOutReason"
  | "setSafetyToggles"
  | "setVoicePreference"
>;
type BootstrapSystemState = Pick<AppStore, "setConfiguredDefaultVoice">;

const profile: UserProfile = {
  id: "user-voice-default",
  role: "user",
  planTier: "free",
  dailyCount: 0,
  dailyLimit: 5,
  dailyCharsUsed: 0,
  dailyCharLimit: 20_000,
  adRewardChars: 0,
  adRewardCounter: 0,
  lastResetAt: "2026-04-01T00:00:00.000Z",
  createdAt: "2026-04-01T00:00:00.000Z",
  updatedAt: "2026-04-01T00:00:00.000Z",
  trialGenerationsRemaining: 3,
  subscriptionCredits: 0,
  creditBalance: 0,
  isPremium: false,
  premiumExpiresAt: null,
  rewardedGrantCount: 0,
  quota: {
    charsUsedToday: 0,
    baseCharLimit: 20_000,
    adRewardChars: 0,
    totalBudgetChars: 20_000,
    remainingChars: 20_000,
    resetAt: "2026-04-02T00:00:00.000Z",
  },
  libraryItemCount: 0,
  preferredVoice: null,
  preferredPlaybackSpeed: 1,
  preferredAudioQuality: "standard",
};

const mockUseUserStore = useUserStore as jest.MockedFunction<typeof useUserStore>;
const mockUseSystemStore = useSystemStore as jest.MockedFunction<typeof useSystemStore>;
const mockGetClientConfig = audioService.getClientConfig as jest.MockedFunction<typeof audioService.getClientConfig>;

const setBootstrapStatus = jest.fn();
const clearUserSession = jest.fn();
const setUserSession = jest.fn();
const setAuthGuidance = jest.fn();
const recordSessionRefreshOutcome = jest.fn();
const setLastSignOutReason = jest.fn();
const setSafetyToggles = jest.fn();
const setVoicePreference = jest.fn();
const setConfiguredDefaultVoice = jest.fn();

function mockStoreState(overrides?: Partial<BootstrapUserState>, systemOverrides?: Partial<BootstrapSystemState>): void {
  const userState: BootstrapUserState = {
    bootstrapStatus: "idle",
    bootstrapError: null,
    setBootstrapStatus,
    clearUserSession,
    setUserSession,
    setAuthGuidance,
    recordSessionRefreshOutcome,
    setLastSignOutReason,
    setSafetyToggles,
    setVoicePreference,
    ...overrides,
  };
  const systemState: BootstrapSystemState = {
    setConfiguredDefaultVoice,
    ...systemOverrides,
  };

  mockUseUserStore.mockImplementation(
    ((selector: (state: AppStore) => unknown) => selector(userState as unknown as AppStore)) as typeof useUserStore
  );
  mockUseSystemStore.mockImplementation(
    ((selector: (state: AppStore) => unknown) => selector(systemState as unknown as AppStore)) as typeof useSystemStore
  );
}

function renderBootstrapHook() {
  const hookModule = require("@/src/features/bootstrap/hooks/useBootstrap") as {
    useBootstrap: () => {
      bootstrap: () => void;
    };
  };

  return renderHook(() => hookModule.useBootstrap());
}

describe("useBootstrap voice defaults", () => {
  beforeEach(() => {
    jest.clearAllMocks();

    mockStoreState();
    mockBootstrapSession.mockResolvedValue({
      profile,
      isAnonymous: false,
      sessionRepair: {
        attempts: 0,
        success: true,
        forcedReauthRequired: false,
        guidanceMessage: null,
        failureReason: null,
      },
    });
  });

  it("falls back to ready state when anonymous bootstrap is rate-limited", async () => {
    mockBootstrapSession.mockRejectedValue(new Error("We couldn't start anonymous mode right now. Please try again."));

    const { result } = renderBootstrapHook();

    act(() => {
      result.current.bootstrap();
    });

    await waitFor(() => {
      expect(clearUserSession).toHaveBeenCalled();
      expect(setLastSignOutReason).toHaveBeenCalledWith("session_missing");
      expect(setAuthGuidance).toHaveBeenCalledWith(
        "Anonymous startup is temporarily unavailable. Sign in to continue syncing your account."
      );
      expect(setBootstrapStatus).toHaveBeenLastCalledWith("ready");
    }, { timeout: 10000 });
  }, 15000);

  it("applies a lowercase admin-configured default voice to user preference", async () => {
    mockGetClientConfig.mockResolvedValue({
      data: {
        version: "v9",
        fetchedAt: "2026-04-02T00:00:00.000Z",
        config: [
          {
            key: "default_voice_id",
            value: "laomedeia",
          },
        ],
      },
      error: null,
    });

    const { result } = renderBootstrapHook();

    act(() => {
      result.current.bootstrap();
    });

    await waitFor(() => {
      expect(setConfiguredDefaultVoice).toHaveBeenCalledWith("Laomedeia", "laomedeia");
      expect(setVoicePreference).toHaveBeenCalledWith("Laomedeia");
      expect(setBootstrapStatus).toHaveBeenLastCalledWith("ready");
    });
  });

  it("applies account and read-only toggles from remote config", async () => {
    mockGetClientConfig.mockResolvedValue({
      data: {
        version: "v9",
        fetchedAt: "2026-04-02T00:00:00.000Z",
        config: [
          {
            key: "account_tab_enabled",
            value: false,
          },
          {
            key: "read_only_mode_enabled",
            value: true,
          },
        ],
      },
      error: null,
    });

    const { result } = renderBootstrapHook();

    act(() => {
      result.current.bootstrap();
    });

    await waitFor(() => {
      expect(setSafetyToggles).toHaveBeenCalledWith({
        hotStoriesEnabled: true,
        accountTabEnabled: false,
        sessionDiagnosticsEnabled: false,
        bannerMessage: null,
        bannerType: null,
        readOnlyModeEnabled: true,
        adsEnabled: true,
      });
      expect(setBootstrapStatus).toHaveBeenLastCalledWith("ready");
    });
  });

  it("falls back to Puck when remote config default voice is invalid", async () => {
    mockGetClientConfig.mockResolvedValue({
      data: {
        version: "v10",
        fetchedAt: "2026-04-02T00:00:00.000Z",
        config: [
          {
            key: "default_voice_id",
            value: "not-a-supported-voice",
          },
        ],
      },
      error: null,
    });

    const { result } = renderBootstrapHook();

    act(() => {
      result.current.bootstrap();
    });

    await waitFor(() => {
      expect(setConfiguredDefaultVoice).toHaveBeenCalledWith("Puck", "not-a-supported-voice");
      expect(setVoicePreference).toHaveBeenCalledWith("Puck");
      expect(setBootstrapStatus).toHaveBeenLastCalledWith("ready");
    });
  });
});
