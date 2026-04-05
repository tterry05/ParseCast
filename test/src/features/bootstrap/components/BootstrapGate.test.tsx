import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";

import { BootstrapGate } from "@/src/features/bootstrap/components/BootstrapGate";
import type { CaptchaGateState } from "@/src/features/bootstrap/hooks/useCaptchaGate";
import { useCaptchaGate } from "@/src/features/bootstrap/hooks/useCaptchaGate";
import type { BootstrapState } from "@/src/features/bootstrap/hooks/useBootstrap";
import { useBootstrap } from "@/src/features/bootstrap/hooks/useBootstrap";
import type { SafetyTogglesState } from "@/src/store/store.types";

jest.mock("@/src/features/bootstrap/hooks/useBootstrap", () => ({
  useBootstrap: jest.fn(),
}));

jest.mock("@/src/features/bootstrap/hooks/useCaptchaGate", () => ({
  useCaptchaGate: jest.fn(),
}));

jest.mock("@/src/features/bootstrap/components/BootstrapCaptchaGate", () => ({
  BootstrapCaptchaGate: () => null,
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
}));

const bootstrapWithCaptchaMock = jest.fn<void, [string | null]>();
const clearErrorMock = jest.fn();
const startChallengeMock = jest.fn(() => true);
const handleVerifyMock = jest.fn();
const handleFailureMock = jest.fn();

const mockUseBootstrap = useBootstrap as jest.MockedFunction<typeof useBootstrap>;
const mockUseCaptchaGate = useCaptchaGate as jest.MockedFunction<typeof useCaptchaGate>;

const baseBootstrapState: BootstrapState = {
  isReady: false,
  isLoading: false,
  errorMessage: "Startup failed",
  captchaEnabled: false,
  bootstrapWithCaptcha: bootstrapWithCaptchaMock,
};

const baseCaptchaGateState: CaptchaGateState = {
  enabled: false,
  pending: false,
  completed: true,
  token: null,
  errorMessage: null,
  startChallenge: startChallengeMock,
  clearError: clearErrorMock,
  handleVerify: handleVerifyMock,
  handleFailure: handleFailureMock,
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
    mockUseCaptchaGate.mockReturnValue({ ...baseCaptchaGateState });
  });

  it("shows a Retry button when bootstrap is in an error state", () => {
    renderGate();

    expect(screen.getByTestId("bootstrap-error")).toBeTruthy();
    expect(screen.getByText("Retry")).toBeTruthy();
  });

  it("calls bootstrapWithCaptcha(null) when Retry is pressed and captcha is disabled", () => {
    renderGate();

    fireEvent.press(screen.getByText("Retry"));

    expect(bootstrapWithCaptchaMock).toHaveBeenCalledWith(null);
    expect(clearErrorMock).not.toHaveBeenCalled();
    expect(startChallengeMock).not.toHaveBeenCalled();
  });

  it("calls bootstrapWithCaptcha(token) when Retry is pressed and captcha token exists", () => {
    mockUseBootstrap.mockReturnValue({
      ...baseBootstrapState,
      captchaEnabled: true,
    });

    mockUseCaptchaGate.mockReturnValue({
      ...baseCaptchaGateState,
      enabled: true,
      completed: true,
      token: "captcha-token-123",
    });

    renderGate();

    fireEvent.press(screen.getByText("Retry"));

    expect(bootstrapWithCaptchaMock).toHaveBeenCalledWith("captcha-token-123");
    expect(clearErrorMock).not.toHaveBeenCalled();
    expect(startChallengeMock).not.toHaveBeenCalled();
  });

  it("starts captcha challenge when Retry is pressed with captcha enabled and no token", () => {
    mockUseBootstrap.mockReturnValue({
      ...baseBootstrapState,
      captchaEnabled: true,
    });

    mockUseCaptchaGate.mockReturnValue({
      ...baseCaptchaGateState,
      enabled: true,
      completed: false,
      token: null,
    });

    renderGate();

    fireEvent.press(screen.getByText("Retry"));

    expect(bootstrapWithCaptchaMock).not.toHaveBeenCalled();
    expect(clearErrorMock).toHaveBeenCalledTimes(1);
    expect(startChallengeMock).toHaveBeenCalledTimes(1);
  });

  it("clears error but does not start bootstrap when captcha challenge cannot start", () => {
    startChallengeMock.mockReturnValueOnce(false);
    mockUseBootstrap.mockReturnValue({
      ...baseBootstrapState,
      captchaEnabled: true,
    });
    mockUseCaptchaGate.mockReturnValue({
      ...baseCaptchaGateState,
      enabled: true,
      completed: false,
      token: null,
    });

    renderGate();

    fireEvent.press(screen.getByText("Retry"));

    expect(clearErrorMock).toHaveBeenCalledTimes(1);
    expect(startChallengeMock).toHaveBeenCalledTimes(1);
    expect(bootstrapWithCaptchaMock).not.toHaveBeenCalled();
  });
});
