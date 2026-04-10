import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Alert, type AlertButton } from "react-native";

import AccountScreen from "@/app/(tabs)/account";
import { useAudioStore, useUserStore } from "@/src/store";
import type { AppStore } from "@/src/store/store.types";

type MockProfileService = {
  signUpWithEmail: jest.Mock;
  signInWithEmail: jest.Mock;
  signOut: jest.Mock;
  bootstrapSession: jest.Mock;
  verifyEmailCode: jest.Mock;
  resendSignUpCode: jest.Mock;
  deleteAccount: jest.Mock;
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
    deleteAccount: jest.fn(),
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

describe("Account deletion self-service", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockStores();
    const services = jest.requireMock("@/src/services") as { __mockProfileService: MockProfileService };
    services.__mockProfileService.deleteAccount.mockResolvedValue(undefined);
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

  it("shows Delete Account action for signed-in users", () => {
    render(<AccountScreen />);

    expect(screen.getByText("Delete Account")).toBeTruthy();
  });

  it("deletes account after confirmation and transitions to anonymous session", async () => {
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const services = jest.requireMock("@/src/services") as { __mockProfileService: MockProfileService };

    render(<AccountScreen />);

    fireEvent.press(screen.getByText("Delete Account"));

    expect(alertSpy).toHaveBeenCalledWith(
      "Delete Account",
      "This permanently deletes your profile and saved library data. This action cannot be undone.",
      expect.any(Array)
    );

    const alertButtons = alertSpy.mock.calls[0]?.[2] as AlertButton[] | undefined;
    const deleteButton = alertButtons?.find((button) => button.text === "Delete Account");
    expect(deleteButton?.style).toBe("destructive");

    deleteButton?.onPress?.();

    await waitFor(() => {
      expect(services.__mockProfileService.deleteAccount).toHaveBeenCalledTimes(1);
    });
    expect(services.__mockProfileService.signOut).toHaveBeenCalledTimes(1);
    expect(services.__mockProfileService.bootstrapSession).toHaveBeenCalledTimes(1);
    expect(baseUserState.setUserSession).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "anon-user",
        isAnonymous: true,
      })
    );
    expect(baseAudioState.resetAudioState).toHaveBeenCalledTimes(1);
    await screen.findByText("Your account has been deleted. You're now in anonymous mode.");
  });
});
