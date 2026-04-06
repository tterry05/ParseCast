import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import ReportIssueModalScreen from "@/app/(modals)/report-issue";
import { useUserStore } from "@/src/store";
import type { AppStore } from "@/src/store/store.types";

let mockLocalSearchSource: string | string[] | undefined = "settings";

jest.mock("expo-router", () => ({
  router: {
    back: jest.fn(),
  },
  Stack: {
    Screen: () => null,
  },
  useLocalSearchParams: () => ({
    source: mockLocalSearchSource,
  }),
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
  useUserStore: jest.fn(),
}));

jest.mock("@/src/services", () => ({
  normalizeReportIssueSource: (value: string | undefined) =>
    value === "settings" || value === "generation_error" ? value : "unknown",
  reportIssueService: {
    submitIssue: jest.fn(),
  },
}));

jest.mock("@/src/utils/client-logger", () => ({
  createClientLogger: () => ({
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  }),
}));

type ReportIssueUserState = Pick<AppStore, "userId" | "isAnonymous">;

const mockUseUserStore = useUserStore as jest.MockedFunction<typeof useUserStore>;
const { reportIssueService } = jest.requireMock("@/src/services") as {
  reportIssueService: {
    submitIssue: jest.Mock;
  };
};
const { router: mockExpoRouter } = jest.requireMock("expo-router") as {
  router: {
    back: jest.Mock;
  };
};
const mockRouterBack = mockExpoRouter.back;

function mockUserStore(overrides?: Partial<ReportIssueUserState>): void {
  const state: ReportIssueUserState = {
    userId: "user-1",
    isAnonymous: false,
    ...overrides,
  };

  mockUseUserStore.mockImplementation(
    ((selector: (store: AppStore) => unknown) => selector(state as unknown as AppStore)) as typeof useUserStore
  );
}

describe("ReportIssueModalScreen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockLocalSearchSource = "settings";
    mockUserStore();
    reportIssueService.submitIssue.mockResolvedValue({
      issueId: "30fbde0f-c5aa-4ce6-839d-10f3f0a32f5f",
      createdAt: "2026-04-08T13:41:00.000Z",
    });
  });

  it("submits report issue payload and renders success state", async () => {
    mockLocalSearchSource = "generation_error";
    render(<ReportIssueModalScreen />);

    fireEvent.changeText(screen.getByLabelText("Issue details"), "Generation failed even after retrying once.");
    fireEvent.press(screen.getByText("Submit Issue"));

    await waitFor(() => {
      expect(reportIssueService.submitIssue).toHaveBeenCalledWith(
        expect.objectContaining({
          issueDetails: "Generation failed even after retrying once.",
          source: "generation_error",
          userId: "user-1",
          isAnonymous: false,
        })
      );
    });
    await waitFor(() => {
      expect(screen.getByText(/has been submitted/i)).toBeTruthy();
    });
  });

  it("does not submit when issue details are too short", () => {
    render(<ReportIssueModalScreen />);

    fireEvent.changeText(screen.getByLabelText("Issue details"), "short");
    fireEvent.press(screen.getByText("Submit Issue"));

    expect(reportIssueService.submitIssue).not.toHaveBeenCalled();
  });

  it("closes modal when close control is pressed", () => {
    render(<ReportIssueModalScreen />);

    fireEvent.press(screen.getByLabelText("Close report issue modal"));

    expect(mockRouterBack).toHaveBeenCalledTimes(1);
  });
});
