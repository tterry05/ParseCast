import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { AppBanner } from "@/src/components/ui/AppBanner";
import { useSystemStore, useUserStore } from "@/src/store";
import type { AppStore } from "@/src/store/store.types";
import { spacing } from "@/src/theme";

jest.mock("@/src/store", () => ({
  useSystemStore: jest.fn(),
  useUserStore: jest.fn(),
}));

const mockSafeAreaInsets = {
  top: 0,
  bottom: 0,
  left: 0,
  right: 0,
};

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => mockSafeAreaInsets,
}));

const mockUseUserStore = useUserStore as jest.MockedFunction<typeof useUserStore>;
const mockUseSystemStore = useSystemStore as jest.MockedFunction<typeof useSystemStore>;

type BannerType = "info" | "warning" | "error" | null;

function createMockState(message: string | null, type: BannerType): AppStore {
  return {
    safetyToggles: {
      hotStoriesEnabled: true,
      accountTabEnabled: true,
      sessionDiagnosticsEnabled: false,
      bannerMessage: message,
      bannerType: type,
      readOnlyModeEnabled: false,
      adsEnabled: true,
    },
  } as unknown as AppStore;
}

let currentState = createMockState(null, null);
let isOffline = false;

function setBannerState(message: string | null, type: BannerType): void {
  currentState = createMockState(message, type);
}

function setOfflineState(value: boolean): void {
  isOffline = value;
}

describe("AppBanner", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setBannerState(null, null);
    setOfflineState(false);
    mockSafeAreaInsets.top = 0;
    mockSafeAreaInsets.bottom = 0;
    mockSafeAreaInsets.left = 0;
    mockSafeAreaInsets.right = 0;
    mockUseUserStore.mockImplementation((selector) => selector(currentState));
    mockUseSystemStore.mockImplementation((selector) =>
      selector(
        {
          isOffline,
        } as AppStore
      )
    );
  });

  it("renders as a top overlay without affecting layout flow", () => {
    setBannerState("Maintenance tonight", "warning");

    render(<AppBanner topInset={12} />);

    expect(screen.getByText("Maintenance tonight")).toBeTruthy();

    const overlay = screen.getByTestId("app-banner-overlay");
    const flattenedStyle = StyleSheet.flatten(overlay.props.style) as {
      elevation?: number;
      left?: number;
      paddingTop?: number;
      position?: string;
      right?: number;
      top?: number;
      zIndex?: number;
    };

    expect(flattenedStyle.position).toBe("absolute");
    expect(flattenedStyle.top).toBe(0);
    expect(flattenedStyle.left).toBe(0);
    expect(flattenedStyle.right).toBe(0);
    expect(flattenedStyle.zIndex).toBe(60);
    expect(flattenedStyle.elevation).toBe(60);
    expect(flattenedStyle.paddingTop).toBe(12 + spacing.sm);
  });

  it("dismisses deterministically for the active banner payload", () => {
    setBannerState("Maintenance tonight", "warning");
    const view = render(<AppBanner topInset={12} />);

    fireEvent.press(screen.getByTestId("app-banner-dismiss"));

    expect(screen.queryByText("Maintenance tonight")).toBeNull();

    view.rerender(<AppBanner topInset={12} />);
    expect(screen.queryByText("Maintenance tonight")).toBeNull();
  });

  it("shows a new banner after dismissing the previous one", () => {
    setBannerState("Maintenance tonight", "warning");
    const view = render(<AppBanner topInset={12} />);

    fireEvent.press(screen.getByTestId("app-banner-dismiss"));
    expect(screen.queryByText("Maintenance tonight")).toBeNull();

    setBannerState("Maintenance complete", "info");
    view.rerender(<AppBanner topInset={12} />);

    expect(screen.getByText("Maintenance complete")).toBeTruthy();
  });

  it("respects right safe-area inset when positioning dismiss control", () => {
    mockSafeAreaInsets.right = 18;
    setBannerState("Maintenance tonight", "warning");

    render(<AppBanner topInset={12} />);

    const containerStyle = StyleSheet.flatten(screen.getByTestId("app-banner-container").props.style) as {
      paddingRight?: number;
    };
    const dismissStyle = StyleSheet.flatten(screen.getByTestId("app-banner-dismiss").props.style) as {
      right?: number;
      top?: number;
      bottom?: number;
    };

    expect(containerStyle.paddingRight).toBe(spacing.lg + mockSafeAreaInsets.right + 32);
    expect(dismissStyle.right).toBe(spacing.lg + mockSafeAreaInsets.right);
    expect(dismissStyle.top).toBe(0);
    expect(dismissStyle.bottom).toBe(0);
  });

  it("renders nothing when banner is disabled", () => {
    setBannerState(null, null);

    const tree = render(<AppBanner topInset={12} />);

    expect(tree.toJSON()).toBeNull();
  });

  it("renders close icon with proper right alignment", () => {
    setBannerState("Maintenance tonight", "warning");

    render(<AppBanner topInset={12} />);

    const dismissButton = screen.getByTestId("app-banner-dismiss");
    expect(dismissButton).toBeTruthy();

    const flattenedStyle = StyleSheet.flatten(dismissButton.props.style) as {
      position?: string;
      width?: number;
      height?: number;
      right?: number;
      top?: number;
      alignItems?: string;
      justifyContent?: string;
    };

    expect(flattenedStyle.position).toBe("absolute");
    expect(flattenedStyle.width).toBe(32);
    expect(flattenedStyle.height).toBe(32);
    expect(flattenedStyle.right).toBeGreaterThanOrEqual(spacing.md);
    expect(flattenedStyle.top).toBe(0);
    expect(flattenedStyle.alignItems).toBe("center");
    expect(flattenedStyle.justifyContent).toBe("center");
  });

  it("close icon maintains accessibility touch target size", () => {
    setBannerState("Maintenance tonight", "warning");

    render(<AppBanner topInset={12} />);

    const dismissButton = screen.getByTestId("app-banner-dismiss");
    const buttonProps = dismissButton.props;

    expect(buttonProps.hitSlop).toBe(8);
    expect(buttonProps.accessibilityLabel).toBe("Dismiss admin banner");
    expect(buttonProps.accessibilityRole).toBe("button");
  });

  it("shows a non-dismissible offline banner when connectivity is lost", () => {
    setOfflineState(true);
    setBannerState(null, null);

    render(<AppBanner topInset={12} />);

    expect(screen.getByText("You're offline. ParseCast is in downloaded-only mode.")).toBeTruthy();
    expect(screen.queryByTestId("app-banner-dismiss")).toBeNull();
  });

  it("prioritizes the offline message over admin banners", () => {
    setOfflineState(true);
    setBannerState("Maintenance tonight", "warning");

    render(<AppBanner topInset={12} />);

    expect(screen.getByText("You're offline. ParseCast is in downloaded-only mode.")).toBeTruthy();
    expect(screen.queryByText("Maintenance tonight")).toBeNull();
  });
});

