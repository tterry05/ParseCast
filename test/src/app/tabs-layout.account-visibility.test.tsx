import React from "react";
import { render } from "@testing-library/react-native";

import TabLayout from "@/app/(tabs)/_layout";
import { useUserStore } from "@/src/store";

jest.mock("expo-router", () => {
  const React = require("react") as typeof import("react");
  const screenMock = jest.fn((_props: { name?: string; options?: { href?: string | null } }) => null);

  const NativeTabs = ({ children }: { children?: React.ReactNode }) => <>{children}</>;
  const Trigger = Object.assign(
    (props: { name?: string; hidden?: boolean; children?: React.ReactNode }) => triggerMock(props),
    {
      Icon: () => null,
      Label: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
    }
  );
  const BottomAccessory = ({ children }: { children?: React.ReactNode }) => <>{children}</>;
  (NativeTabs as { Trigger?: typeof Trigger }).Trigger = Trigger;
  (NativeTabs as { Trigger?: typeof Trigger; BottomAccessory?: typeof BottomAccessory }).BottomAccessory = BottomAccessory;

  return {
    Tabs,
    __screenMock: screenMock,
  };
});

jest.mock("@/src/hooks/useColorScheme", () => ({
  useColorScheme: () => "light",
}));

jest.mock("@/src/hooks/useKeyboardVisible", () => ({
  useKeyboardVisible: () => false,
}));

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock("@/src/store", () => ({
  useUserStore: jest.fn(),
}));

jest.mock("@/src/components/ui/MiniPlayer", () => ({
  MiniPlayer: () => null,
}));

type DevGlobal = typeof globalThis & { __DEV__?: boolean };
const originalDev = (globalThis as DevGlobal).__DEV__;
const mockUseUserStore = useUserStore as jest.MockedFunction<typeof useUserStore>;

function mockUserStore(accountTabEnabled: boolean, hotStoriesEnabled = true): void {
  const state = {
    safetyToggles: {
      hotStoriesEnabled,
      accountTabEnabled,
      sessionDiagnosticsEnabled: false,
      bannerMessage: null,
      bannerType: null,
      readOnlyModeEnabled: false,
      adsEnabled: true,
    },
  };

  mockUseUserStore.mockImplementation(
    ((selector: (store: typeof state) => unknown) => selector(state)) as typeof useUserStore
  );
}

function getAccountTabHref(): string | null | undefined {
  const expoRouterModule = jest.requireMock("expo-router") as {
    __screenMock: jest.Mock;
  };
  const accountScreenCall = expoRouterModule.__screenMock.mock.calls.find(
    ([props]: [{ name?: string }]) => props.name === "account"
  );

  if (!accountScreenCall) {
    throw new Error("Expected account tabs screen call.");
  }

  const props = accountScreenCall[0] as { options?: { href?: string | null } };
  return props.options?.href;
}

describe("Tabs layout account route availability", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Object.defineProperty(globalThis, "__DEV__", {
      configurable: true,
      value: false,
      writable: true,
    });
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

  it("keeps account tab navigable when account route is enabled", () => {
    mockUserStore(true);

    render(<TabLayout />);

    expect(getAccountTabHref()).toBe("/(tabs)/account");
  });

  it("hides account tab route when account route is disabled in production", () => {
    mockUserStore(false);

    render(<TabLayout />);

    expect(getAccountTabHref()).toBeNull();
  });

  it("keeps account tab route enabled during development", () => {
    mockUserStore(false);
    Object.defineProperty(globalThis, "__DEV__", {
      configurable: true,
      value: true,
      writable: true,
    });

    render(<TabLayout />);

    expect(getAccountTabHref()).toBe("/(tabs)/account");
  });

});
