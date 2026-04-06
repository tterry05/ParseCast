import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import AccountScreen from "@/app/(tabs)/account";
import { useAudioStore, useUserStore } from "@/src/store";
import type { AppStore } from "@/src/store/store.types";

type ExpoFileSystemMockModule = typeof import("expo-file-system") & {
  __getFileContent(path: string): string | null;
  __seedFile(path: string, content: string): void;
};

type MockProfileService = {
  signUpWithEmail: jest.Mock;
  signInWithEmail: jest.Mock;
  signOut: jest.Mock;
  bootstrapSession: jest.Mock;
  verifyEmailCode: jest.Mock;
  resendSignUpCode: jest.Mock;
};

type MockHcaptchaSuccessEvent = {
  nativeEvent: {
    data: string;
  };
  success: true;
  markUsed?: () => void;
  reset: () => void;
};

interface MockConfirmHcaptchaProps {
  onMessage: (event: MockHcaptchaSuccessEvent) => void;
}

interface MockConfirmHcaptchaRef {
  show: () => void;
  hide: (source?: unknown) => void;
}

const mockCaptchaState = {
  enabled: false,
  config: {
    valid: true,
    message: null as string | null,
  },
};

const mockCaptchaBridge = {
  onMessage: null as ((event: MockHcaptchaSuccessEvent) => void) | null,
  show: jest.fn(),
  hide: jest.fn(),
};

jest.mock("@/src/config/runtime", () => ({
  runtimeConfig: {
    supabaseUrl: "",
    supabaseAnonKey: "",
    hcaptchaSiteKey: "",
    hcaptchaBaseUrl: "",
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
  useFocusEffect: (callback: () => void | (() => void)) => callback(),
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

jest.mock("@hcaptcha/react-native-hcaptcha", () => {
  const ReactModule = jest.requireActual("react") as typeof import("react");
  const ReactNative = jest.requireActual("react-native") as typeof import("react-native");

  const MockConfirmHcaptcha = ReactModule.forwardRef<MockConfirmHcaptchaRef, MockConfirmHcaptchaProps>((props, ref) => {
    mockCaptchaBridge.onMessage = props.onMessage;
    ReactModule.useImperativeHandle(ref, () => ({
      show: mockCaptchaBridge.show,
      hide: mockCaptchaBridge.hide,
    }));

    return ReactModule.createElement(ReactNative.View, {
      testID: "mock-hcaptcha",
    });
  });
  MockConfirmHcaptcha.displayName = "MockConfirmHcaptcha";

  return {
    __esModule: true,
    default: MockConfirmHcaptcha,
  };
});

jest.mock("@/src/store", () => ({
  useAudioStore: jest.fn(),
  useUserStore: jest.fn(),
}));

jest.mock("@/src/services", () => ({
  CaptchaService: jest.fn().mockImplementation(() => ({
    isEnabled: () => mockCaptchaState.enabled,
    validateConfig: () => mockCaptchaState.config,
  })),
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
  toUserFriendlyCaptchaErrorMessage: jest.fn((message: string) => message),
}));

type AccountUserState = Pick<
  AppStore,
  | "profile"
  | "isAnonymous"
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

function triggerCaptchaSuccess(token: string): void {
  const handler = mockCaptchaBridge.onMessage;
  if (!handler) {
    throw new Error("Captcha handler unavailable.");
  }

  handler({
    nativeEvent: {
      data: token,
    },
    success: true,
    markUsed: jest.fn(),
    reset: jest.fn(),
  });
}

describe("Account screen pending verification storage", () => {
  beforeEach(() => {
    jest.useRealTimers();
    jest.clearAllMocks();
    mockCaptchaState.enabled = false;
    mockCaptchaState.config = {
      valid: true,
      message: null,
    };
    mockCaptchaBridge.onMessage = null;
    mockCaptchaBridge.show.mockReset();
    mockCaptchaBridge.hide.mockReset();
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

  it("routes sign-up through captcha and forwards the solved token when captcha is enabled", async () => {
    const services = jest.requireMock("@/src/services") as { __mockProfileService: MockProfileService };

    mockCaptchaState.enabled = true;
    services.__mockProfileService.signUpWithEmail.mockResolvedValue({
      status: "verification_required",
      email: "newuser@example.com",
      userId: "user-123",
      message: "Check your email.",
    });

    render(<AccountScreen />);

    fireEvent.changeText(screen.getByPlaceholderText("Email"), "NewUser@example.com");
    fireEvent.changeText(screen.getByPlaceholderText("Password"), "super-secret-password");
    fireEvent.press(screen.getByText("Create Account"));

    await waitFor(() => {
      expect(mockCaptchaBridge.show).toHaveBeenCalledTimes(1);
    });

    triggerCaptchaSuccess("fresh-signup-token");

    await waitFor(() => {
      expect(services.__mockProfileService.signUpWithEmail).toHaveBeenCalledWith(
        "newuser@example.com",
        "super-secret-password",
        "fresh-signup-token"
      );
    });
    await screen.findByText("Verify your email");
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

  it("routes resend through captcha and forwards the solved token when captcha is enabled", async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fileSystemMock = require("expo-file-system") as ExpoFileSystemMockModule;
    const services = jest.requireMock("@/src/services") as { __mockProfileService: MockProfileService };

    mockCaptchaState.enabled = true;
    services.__mockProfileService.resendSignUpCode.mockResolvedValue(undefined);
    fileSystemMock.__seedFile(
      "document/parsecast/pending-email-verification.json",
      JSON.stringify({ email: "existing@example.com" })
    );

    render(<AccountScreen />);

    await screen.findByText("Verify your email");
    fireEvent.press(screen.getByText("Resend code"));

    await waitFor(() => {
      expect(mockCaptchaBridge.show).toHaveBeenCalledTimes(1);
    });

    triggerCaptchaSuccess("fresh-captcha-token");

    await waitFor(() => {
      expect(services.__mockProfileService.resendSignUpCode).toHaveBeenCalledWith(
        "existing@example.com",
        "fresh-captcha-token"
      );
    });
    await screen.findByText("Verification code sent. Check your inbox and spam folder.");
  });

  it("moves sign-in to verify-email guidance when the account is not confirmed", async () => {
    const services = jest.requireMock("@/src/services") as { __mockProfileService: MockProfileService };
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fileSystemMock = require("expo-file-system") as ExpoFileSystemMockModule;

    services.__mockProfileService.signInWithEmail.mockRejectedValue(new Error("Email not confirmed"));

    render(<AccountScreen />);

    fireEvent.changeText(screen.getByPlaceholderText("Email"), "Unverified@example.com");
    fireEvent.changeText(screen.getByPlaceholderText("Password"), "super-secret-password");
    fireEvent.press(screen.getByText("Sign In"));

    await screen.findByText("Verify your email");

    const savedContent = fileSystemMock.__getFileContent("document/parsecast/pending-email-verification.json");
    expect(savedContent).toBe(JSON.stringify({ email: "unverified@example.com" }));
  });

  it("routes sign-out through captcha and forwards the solved token to bootstrapSession when captcha is enabled", async () => {
    const services = jest.requireMock("@/src/services") as { __mockProfileService: MockProfileService };

    mockCaptchaState.enabled = true;
    mockStores({
      user: {
        profile: {
          id: "signed-in-user",
          planTier: "free",
        } as unknown as AppStore["profile"],
        isAnonymous: false,
      },
    });
    services.__mockProfileService.signOut.mockResolvedValue(undefined);
    services.__mockProfileService.bootstrapSession.mockResolvedValue({
      profile: {
        id: "anon-user",
      },
      isAnonymous: true,
    });

    render(<AccountScreen />);

    fireEvent.press(screen.getByText("Sign Out"));

    await waitFor(() => {
      expect(mockCaptchaBridge.show).toHaveBeenCalledTimes(1);
    });

    triggerCaptchaSuccess("signout-captcha-token");

    await waitFor(() => {
      expect(services.__mockProfileService.signOut).toHaveBeenCalledTimes(1);
      expect(services.__mockProfileService.bootstrapSession).toHaveBeenCalledWith("signout-captcha-token");
    });
    await screen.findByText("Signed out. You're now in anonymous mode.");
  });
});
