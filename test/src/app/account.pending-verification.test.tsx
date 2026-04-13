import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import AccountScreen from "@/app/(tabs)/account";
import { useAudioStore, useUserStore } from "@/src/store";
import type { AppStore } from "@/src/store/store.types";

type ExpoFileSystemMockModule = typeof import("expo-file-system") & {
  __getFileContent(path: string): string | null;
  __seedFile(path: string, content: string): void;
};

let mockFocusEffectInvoked = false;

type MockProfileService = {
  signUpWithEmail: jest.Mock;
  signInWithEmail: jest.Mock;
  signOut: jest.Mock;
  bootstrapSession: jest.Mock;
  verifyEmailCode: jest.Mock;
  resendSignUpCode: jest.Mock;
};

jest.mock("@/src/config/runtime", () => ({
  runtimeConfig: {
    supabaseUrl: "https://example.supabase.co",
    supabaseAnonKey: "anon-key",
    admobAndroidAppId: "",
    admobIosAppId: "",
    admobAndroidBannerId: "",
    admobIosBannerId: "",
    admobAndroidInterstitialId: "",
    admobIosInterstitialId: "",
    admobAndroidRewardedId: "",
    admobIosRewardedId: "",
    revenueCatAppleApiKey: "",
    revenueCatGoogleApiKey: "",
  },
}));

jest.mock("expo-router", () => ({
  useFocusEffect: (callback: () => void | (() => void)) => {
    if (mockFocusEffectInvoked) {
      return undefined;
    }
    mockFocusEffectInvoked = true;
    return callback();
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

jest.mock("@/src/store", () => ({
  useAudioStore: jest.fn(),
  useUserStore: jest.fn(),
}));

jest.mock("@/src/services", () => ({
  __mockProfileService: {
    signUpWithEmail: jest.fn(),
    signInWithEmail: jest.fn(),
    signOut: jest.fn(),
    bootstrapSession: jest.fn(),
    verifyEmailCode: jest.fn(),
    resendSignUpCode: jest.fn(),
  },
  ProfileService: jest.fn().mockImplementation(() => {
    const services = jest.requireMock("@/src/services") as { __mockProfileService: MockProfileService };
    return services.__mockProfileService;
  }),
  resolvePremiumAccountSummary: jest.fn(() => ({
    status: "unknown",
    statusLabel: "Plan status unavailable",
    statusDetail: "We couldn't verify premium entitlement yet. You can view plans or manage an existing subscription.",
    entitlementDetail: "Generation entitlement status is syncing.",
    primaryAction: "purchase",
    primaryActionLabel: "View Premium Plans",
    showManageAction: true,
  })),
}));

type AccountUserState = Pick<
  AppStore,
  | "profile"
  | "isAnonymous"
  | "monetization"
  | "safetyToggles"
  | "setUserSession"
  | "setAuthGuidance"
  | "setLastSignOutReason"
  | "recordAuthFunnelEvent"
>;
type AccountAudioState = Pick<AppStore, "resetAudioState">;

const mockUseUserStore = useUserStore as jest.MockedFunction<typeof useUserStore>;
const mockUseAudioStore = useAudioStore as jest.MockedFunction<typeof useAudioStore>;

const baseUserState: AccountUserState = {
  profile: null,
  isAnonymous: true,
  monetization: {
    planTier: "free",
    entitlements: {
      proAccess: "inactive",
      generationAccess: "unknown",
      trialGenerationsRemaining: 0,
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
  },
  safetyToggles: {
    hotStoriesEnabled: true,
    accountTabEnabled: true,
    sessionDiagnosticsEnabled: true,
    bannerMessage: null,
    bannerType: null,
    readOnlyModeEnabled: false,
    adsEnabled: true,
  },
  setUserSession: jest.fn(),
  setAuthGuidance: jest.fn(),
  setLastSignOutReason: jest.fn(),
  recordAuthFunnelEvent: jest.fn(),
};

const baseAudioState: AccountAudioState = {
  resetAudioState: jest.fn(),
};

function mockStores(overrides?: {
  user?: Partial<AccountUserState>;
  audio?: Partial<AccountAudioState>;
}): void {
  const userState: AccountUserState = {
    ...baseUserState,
    ...overrides?.user,
  };
  const audioState: AccountAudioState = {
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

describe("Account screen pending verification storage", () => {
  beforeEach(() => {
    jest.useRealTimers();
    jest.clearAllMocks();
    mockFocusEffectInvoked = false;
    mockStores();
    const services = jest.requireMock("@/src/services") as { __mockProfileService: MockProfileService };
    services.__mockProfileService.signUpWithEmail.mockResolvedValue({
      status: "verification_required",
      email: "newuser@example.com",
      userId: "user-123",
      message: "Check your email.",
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("writes only the email when sign-up requires verification", async () => {
    render(<AccountScreen />);

    fireEvent.changeText(screen.getByPlaceholderText("Email"), "NewUser@example.com");
    fireEvent.changeText(screen.getByPlaceholderText("Password"), "super-secret-password");
    fireEvent.press(screen.getByText("Create Account"));

    await screen.findByText("Verify your email");

    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fileSystemMock = require("expo-file-system") as ExpoFileSystemMockModule;
    const savedContent = fileSystemMock.__getFileContent("document/parsecast/pending-email-verification.json");

    expect(savedContent).toBe(JSON.stringify({ email: "newuser@example.com" }));
    expect(savedContent).not.toContain("super-secret-password");
  });

  it("uses the returned profile directly when sign-in succeeds", async () => {
    const services = jest.requireMock("@/src/services") as { __mockProfileService: MockProfileService };
    const profile = { id: "signed-in-user", planTier: "free" } as unknown as AppStore["profile"];
    services.__mockProfileService.signInWithEmail.mockResolvedValue(profile);

    render(<AccountScreen />);

    fireEvent.changeText(screen.getByPlaceholderText("Email"), "SignedIn@example.com");
    fireEvent.changeText(screen.getByPlaceholderText("Password"), "super-secret-password");
    const signInButtons = screen.getAllByText("Sign In");
    fireEvent.press(signInButtons[signInButtons.length - 1]);

    await waitFor(() => {
      expect(services.__mockProfileService.signInWithEmail).toHaveBeenCalledTimes(1);
      expect(baseUserState.setUserSession).toHaveBeenCalledWith({
        userId: "signed-in-user",
        isAnonymous: false,
        profile,
      });
    });
  });

  it("rewrites an old verification file without the password", async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fileSystemMock = require("expo-file-system") as ExpoFileSystemMockModule;
    fileSystemMock.__seedFile(
      "document/parsecast/pending-email-verification.json",
      JSON.stringify({
        email: "existing@example.com",
        userId: "user-legacy",
        password: "legacy-secret",
      })
    );

    render(<AccountScreen />);

    await screen.findByText("Verify your email");

    const savedContent = fileSystemMock.__getFileContent("document/parsecast/pending-email-verification.json");

    expect(savedContent).toBe(JSON.stringify({ email: "existing@example.com" }));
    expect(savedContent).not.toContain("legacy-secret");
  });

  it("moves sign-in to verify-email guidance when the account is not confirmed", async () => {
    const services = jest.requireMock("@/src/services") as { __mockProfileService: MockProfileService };
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fileSystemMock = require("expo-file-system") as ExpoFileSystemMockModule;

    services.__mockProfileService.signInWithEmail.mockRejectedValue(new Error("Email not confirmed"));

    render(<AccountScreen />);

    fireEvent.changeText(screen.getByPlaceholderText("Email"), "Unverified@example.com");
    fireEvent.changeText(screen.getByPlaceholderText("Password"), "super-secret-password");
    const signInButtons = screen.getAllByText("Sign In");
    fireEvent.press(signInButtons[signInButtons.length - 1]);

    await screen.findByText("Verify your email");
    expect(services.__mockProfileService.signInWithEmail).toHaveBeenCalledTimes(1);

    const savedContent = fileSystemMock.__getFileContent("document/parsecast/pending-email-verification.json");
    expect(savedContent).toBe(JSON.stringify({ email: "unverified@example.com" }));
  });

  it("uses the real verification and resend methods on the verification screen", async () => {
    const services = jest.requireMock("@/src/services") as { __mockProfileService: MockProfileService };
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fileSystemMock = require("expo-file-system") as ExpoFileSystemMockModule;
    const verifiedProfile = { id: "verified-user", planTier: "pro" } as unknown as AppStore["profile"];
    fileSystemMock.__seedFile(
      "document/parsecast/pending-email-verification.json",
      JSON.stringify({ email: "pending@example.com" })
    );
    services.__mockProfileService.verifyEmailCode.mockResolvedValue(verifiedProfile);
    services.__mockProfileService.resendSignUpCode.mockResolvedValue(undefined);

    render(<AccountScreen />);

    await screen.findByText("Verify your email");

    fireEvent.press(screen.getByText("Resend Code"));
    await screen.findByText("Verification code sent. Check your inbox for the latest code.");
    expect(services.__mockProfileService.resendSignUpCode).toHaveBeenCalledWith("pending@example.com");

    fireEvent.changeText(screen.getByPlaceholderText("6-digit code"), "123456");
    fireEvent.press(screen.getByText("Verify Code"));

    await waitFor(() => {
      expect(services.__mockProfileService.verifyEmailCode).toHaveBeenCalledWith("pending@example.com", "123456");
    });
    expect(baseUserState.setUserSession).toHaveBeenCalledWith({
      userId: "verified-user",
      isAnonymous: false,
      profile: verifiedProfile,
    });
    expect(fileSystemMock.__getFileContent("document/parsecast/pending-email-verification.json")).toBeNull();
  });
});

describe("Account screen auth keyboard submit", () => {
  beforeEach(() => {
    jest.useRealTimers();
    jest.clearAllMocks();
    mockFocusEffectInvoked = false;
    mockStores();
  });

  it("submits sign-in when pressing enter on the password field", async () => {
    const services = jest.requireMock("@/src/services") as { __mockProfileService: MockProfileService };
    const profile = { id: "signed-in-user", planTier: "free" } as unknown as AppStore["profile"];
    services.__mockProfileService.signInWithEmail.mockResolvedValue(profile);

    render(<AccountScreen />);

    fireEvent.changeText(screen.getByPlaceholderText("Email"), "SignedIn@example.com");
    fireEvent.changeText(screen.getByPlaceholderText("Password"), "super-secret-password");
    fireEvent(screen.getByPlaceholderText("Password"), "submitEditing");

    await waitFor(() => {
      expect(services.__mockProfileService.signInWithEmail).toHaveBeenCalledTimes(1);
    });
  });

  it("keeps sign-up as the submit action after selecting Create Account", async () => {
    const services = jest.requireMock("@/src/services") as { __mockProfileService: MockProfileService };
    services.__mockProfileService.signUpWithEmail.mockRejectedValue(new Error("Boom"));

    render(<AccountScreen />);

    fireEvent.changeText(screen.getByPlaceholderText("Email"), "NewUser@example.com");
    fireEvent.changeText(screen.getByPlaceholderText("Password"), "super-secret-password");
    fireEvent.press(screen.getByText("Create Account"));

    await waitFor(() => {
      expect(services.__mockProfileService.signUpWithEmail).toHaveBeenCalledTimes(1);
    });

    fireEvent(screen.getByPlaceholderText("Password"), "submitEditing");

    await waitFor(() => {
      expect(services.__mockProfileService.signUpWithEmail).toHaveBeenCalledTimes(2);
    });
  });
});
