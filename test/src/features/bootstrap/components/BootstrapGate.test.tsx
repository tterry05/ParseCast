import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";

import { BootstrapGate } from "@/src/features/bootstrap/components/BootstrapGate";
import type { BootstrapState } from "@/src/features/bootstrap/hooks/useBootstrap";
import { useBootstrap } from "@/src/features/bootstrap/hooks/useBootstrap";
import type { SafetyTogglesState } from "@/src/store/store.types";

jest.mock("@/src/features/bootstrap/hooks/useBootstrap", () => ({
  useBootstrap: jest.fn(),
}));

jest.mock("@/src/store", () => ({
  useUserStore: (
    selector: (state: {
      safetyToggles: SafetyTogglesState;
      authDiagnostics: {
        authGuidance: string | null;
        lastSignOutReason: string | null;
        refresh: { attempts: number; failures: number };
      };
    }) => unknown
  ) =>
    selector({
      safetyToggles: {
        hotStoriesEnabled: true,
        accountTabEnabled: true,
        sessionDiagnosticsEnabled: false,
        bannerMessage: null,
        bannerType: null,
        readOnlyModeEnabled: false,
        adsEnabled: true,
      },
      authDiagnostics: {
        authGuidance: null,
        lastSignOutReason: null,
        refresh: {
          attempts: 0,
          failures: 0,
        },
      },
    }),
  useSystemStore: (selector: (state: { themePreference: "system" | "light" | "dark" }) => unknown) =>
    selector({
      themePreference: "system",
    }),
}));

const bootstrapMock = jest.fn();

const mockUseBootstrap = useBootstrap as jest.MockedFunction<typeof useBootstrap>;

const baseBootstrapState: BootstrapState = {
  isReady: false,
  isLoading: false,
  errorMessage: "Startup failed",
  bootstrap: bootstrapMock,
};

function renderGate(): void {
  render(
    <BootstrapGate>
      <></>
    </BootstrapGate>
  );
}

describe("BootstrapGate retry behavior", () => {
  beforeEach(() => {
    jest.clearAllMocks();

    mockUseBootstrap.mockReturnValue({ ...baseBootstrapState });
  });

  it("shows a Retry button when bootstrap is in an error state", () => {
    renderGate();

    expect(screen.getByTestId("bootstrap-error")).toBeTruthy();
    expect(screen.getByText("Retry")).toBeTruthy();
  });

  it("calls bootstrap() when Retry is pressed", () => {
    renderGate();

    fireEvent.press(screen.getByText("Retry"));

    expect(bootstrapMock).toHaveBeenCalledTimes(1);
  });
});
