import React from "react";
import { render, screen } from "@testing-library/react-native";

import { AppBanner } from "@/src/components/ui/AppBanner";
import { useUserStore } from "@/src/store";
import type { AppStore } from "@/src/store/store.types";

jest.mock("@/src/store", () => ({
  useUserStore: jest.fn(),
}));

const mockUseUserStore = useUserStore as jest.MockedFunction<typeof useUserStore>;

function mockBannerState(message: string | null, type: "info" | "warning" | "error" | null): void {
  const state = {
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

  mockUseUserStore.mockImplementation((selector) => selector(state));
}

describe("AppBanner", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("renders the configured banner message", () => {
    mockBannerState("Maintenance tonight", "warning");

    render(<AppBanner topInset={12} />);

    expect(screen.getByText("Maintenance tonight")).toBeTruthy();
  });

  it("renders nothing when banner is disabled", () => {
    mockBannerState(null, null);

    const tree = render(<AppBanner topInset={12} />);

    expect(tree.toJSON()).toBeNull();
  });
});
