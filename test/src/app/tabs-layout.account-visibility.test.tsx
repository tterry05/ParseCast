import React from "react";
import { render } from "@testing-library/react-native";

import TabLayout from "@/app/(tabs)/_layout";
import { useUserStore } from "@/src/store";

jest.mock("expo-router/unstable-native-tabs", () => {
  const React = require("react") as typeof import("react");
  const triggerMock = jest.fn(
    (_props: { name?: string; hidden?: boolean; children?: React.ReactNode }) => null
  );

  const NativeTabs = ({ children }: { children?: React.ReactNode }) => <>{children}</>;
  const Trigger = Object.assign(
    (props: { name?: string; hidden?: boolean; children?: React.ReactNode }) => triggerMock(props),
    {
      Icon: () => null,
      Label: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
    }
  );
  (NativeTabs as { Trigger?: typeof Trigger }).Trigger = Trigger;

  return {
    NativeTabs,
    __triggerMock: triggerMock,
  };
});

jest.mock("@/src/hooks/useColorScheme", () => ({
  useColorScheme: () => "light",
}));

jest.mock("@/src/hooks/useKeyboardVisible", () => ({
  useKeyboardVisible: () => false,
}));

jest.mock("@/src/store", () => ({
  useUserStore: jest.fn(),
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
    },
  };

  mockUseUserStore.mockImplementation(
    ((selector: (store: typeof state) => unknown) => selector(state)) as typeof useUserStore
  );
}

function getAccountTabHiddenProp(): boolean | undefined {
  const nativeTabsModule = jest.requireMock("expo-router/unstable-native-tabs") as {
    __triggerMock: jest.Mock;
  };
  const accountTriggerCall = nativeTabsModule.__triggerMock.mock.calls.find(
    ([props]: [{ name?: string }]) => props.name === "account"
  );

  if (!accountTriggerCall) {
    throw new Error("Expected account NativeTabs trigger call.");
  }

  const props = accountTriggerCall[0] as { hidden?: boolean };
  return props.hidden;
}

function getHotStoriesTabHiddenProp(): boolean | undefined {
  const nativeTabsModule = jest.requireMock("expo-router/unstable-native-tabs") as {
    __triggerMock: jest.Mock;
  };
  const hotStoriesTriggerCall = nativeTabsModule.__triggerMock.mock.calls.find(
    ([props]: [{ name?: string }]) => props.name === "hot-stories"
  );

  if (!hotStoriesTriggerCall) {
    throw new Error("Expected hot-stories NativeTabs trigger call.");
  }

  const props = hotStoriesTriggerCall[0] as { hidden?: boolean };
  return props.hidden;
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

    expect(getAccountTabHiddenProp()).toBe(false);
  });

  it("hides account tab route when account route is disabled in production", () => {
    mockUserStore(false);

    render(<TabLayout />);

    expect(getAccountTabHiddenProp()).toBe(true);
  });

  it("keeps account tab route enabled during development", () => {
    mockUserStore(false);
    Object.defineProperty(globalThis, "__DEV__", {
      configurable: true,
      value: true,
      writable: true,
    });

    render(<TabLayout />);

    expect(getAccountTabHiddenProp()).toBe(false);
  });

  it("hides hot stories tab when toggle is disabled", () => {
    mockUserStore(true, false);

    render(<TabLayout />);

    expect(getHotStoriesTabHiddenProp()).toBe(true);
  });

  it("shows hot stories tab when toggle is enabled", () => {
    mockUserStore(true, true);

    render(<TabLayout />);

    expect(getHotStoriesTabHiddenProp()).toBe(false);
  });
});
