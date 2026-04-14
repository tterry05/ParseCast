import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Linking } from "react-native";

import AccountScreen from "@/app/(tabs)/account";
import { ACCOUNT_DELETE_URL } from "@/src/features/trust/constants";
import { useAudioStore, useUserStore } from "@/src/store";
import type { AppStore } from "@/src/store/store.types";

const DELETE_ACCOUNT_ACTION_LABEL = "Delete Account/Account Data";

type MockProfileService = {
  signUpWithEmail: jest.Mock;
  signInWithEmail: jest.Mock;
  signOut: jest.Mock;
  bootstrapSession: jest.Mock;
  verifyEmailCode: jest.Mock;
  resendSignUpCode: jest.Mock;
};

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
  audioService: {
    getClientConfig: jest.fn(),
  },
  ProfileService: jest.fn().mockImplementation(() => {
    const services = jest.requireMock("@/src/services") as { __mockProfileService: MockProfileService };
    return services.__mockProfileService;
  }),
  resolvePremiumAccountSummary: jest.fn(() => ({
    status: "free",
    statusLabel: "Free plan",
    statusDetail: "Upgrade to Premium for ad-free playback, downloads, and premium voices.",
    entitlementDetail: "Generation entitlement status is syncing.",
    primaryAction: "purchase",
    primaryActionLabel: "Upgrade to Premium",
    showManageAction: false,
  })),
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
  profile: {
    id: "user-1",
    planTier: "free",
  } as unknown as AppStore["profile"],
  isAnonymous: false,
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

describe("Account deletion public link", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockStores();
    jest.spyOn(Linking, "canOpenURL").mockResolvedValue(true);
    jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
    const services = jest.requireMock("@/src/services") as { __mockProfileService: MockProfileService };
    services.__mockProfileService.signOut.mockResolvedValue(undefined);
    services.__mockProfileService.bootstrapSession.mockResolvedValue({
      profile: {
        id: "anon-user",
      },
      isAnonymous: true,
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("shows delete account or data link for signed-in users", () => {
    render(<AccountScreen />);

    expect(screen.getByText(`Delete account or data at ${ACCOUNT_DELETE_URL.replace("https://", "")}`)).toBeTruthy();
  });

  it("opens the public delete page when the link is pressed", async () => {
    render(<AccountScreen />);

    fireEvent.press(screen.getByText(`Delete account or data at ${ACCOUNT_DELETE_URL.replace("https://", "")}`));

    await waitFor(() => {
      expect(Linking.openURL).toHaveBeenCalledWith(ACCOUNT_DELETE_URL);
    });
  });
});
