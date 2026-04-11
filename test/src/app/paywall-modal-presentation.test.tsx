import React from "react";
import { render, screen } from "@testing-library/react-native";
import { Platform } from "react-native";

import PaywallModalScreen from "@/app/(modals)/paywall";
import { getRecurringSubscriptionDisclosure } from "@/src/services/monetization";
import { useUserStore } from "@/src/store";
import type { AppStore } from "@/src/store/store.types";

jest.mock("expo-router", () => {
  const React = require("react") as typeof import("react");
  const stackScreenMock = jest.fn((_props: { options?: Record<string, unknown> }) => null);

  const Stack = ({ children }: { children?: React.ReactNode }) => <>{children}</>;
  const StackWithScreen = Stack as typeof Stack & {
    Screen: (props: { options?: Record<string, unknown> }) => React.ReactNode;
  };
  StackWithScreen.Screen = (props) => stackScreenMock(props);

  return {
    Stack: StackWithScreen,
    router: {
      back: jest.fn(),
      push: jest.fn(),
    },
    __stackScreenMock: stackScreenMock,
  };
});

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
  useUserStore: jest.fn(),
}));

jest.mock("@/src/services", () => ({
  ProfileService: jest.fn().mockImplementation(() => ({
    refreshProfile: jest.fn(),
  })),
}));

jest.mock("@/src/services/monetization", () => ({
  ...jest.requireActual("@/src/services/monetization"),
  RevenueCatService: jest.fn().mockImplementation(() => ({
    configure: jest.fn(async () => undefined),
    bindUser: jest.fn(async () => undefined),
    getCurrentOffering: jest.fn(async () => ({ packages: [] })),
    purchasePackage: jest.fn(async () => undefined),
    restorePurchases: jest.fn(async () => undefined),
  })),
  getRevenueCatApiKey: jest.fn(() => "test-key"),
  hasRevenueCatKey: jest.fn(() => false),
}));

type MockMonetizationState = {
  planTier: "free" | "pro";
  entitlements: {
    proAccess: "inactive" | "active";
  };
};

type MockUserStoreState = {
  userId: string | null;
  isAnonymous: boolean;
  monetization: MockMonetizationState;
  setMonetizationState: jest.Mock;
  setProfile: jest.Mock;
};

const mockUseUserStore = useUserStore as jest.MockedFunction<typeof useUserStore>;

function mockUserStoreState(): void {
  const state: MockUserStoreState = {
    userId: "user-1",
    isAnonymous: false,
    monetization: {
      planTier: "free",
      entitlements: {
        proAccess: "inactive",
      },
    },
    setMonetizationState: jest.fn(),
    setProfile: jest.fn(),
  };

  mockUseUserStore.mockImplementation(
    ((selector: (store: AppStore) => unknown) => selector(state as unknown as AppStore)) as typeof useUserStore
  );
}

describe("paywall modal presentation", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUserStoreState();
  });

  it("uses a full-screen modal presentation", () => {
    render(<PaywallModalScreen />);

    const expoRouterMock = jest.requireMock("expo-router") as { __stackScreenMock: jest.Mock };
    expect(expoRouterMock.__stackScreenMock).toHaveBeenCalledWith(
      expect.objectContaining({
        options: expect.objectContaining({
          headerShown: false,
          presentation: "fullScreenModal",
        }),
      })
    );
  });

  it("labels subscriptions as auto-renewing", () => {
    render(<PaywallModalScreen />);

    const disclosure = getRecurringSubscriptionDisclosure(Platform.OS === "ios" ? "ios" : "android");
    expect(screen.getByText(disclosure)).toBeTruthy();
  });
});
