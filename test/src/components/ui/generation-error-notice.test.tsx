import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";

import { GenerationErrorNotice } from "@/src/components/ui/GenerationErrorNotice";

jest.mock("@/src/hooks/useColorScheme", () => ({
  useColorScheme: () => "light",
}));

describe("GenerationErrorNotice", () => {
  it("renders retry action when retry is allowed", () => {
    const onRetry = jest.fn();

    render(
      <GenerationErrorNotice
        title="Generation failed"
        message="Try again."
        canRetry
        showReportIssue={false}
        onRetry={onRetry}
      />
    );

    fireEvent.press(screen.getByText("Retry once"));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Report Issue")).toBeNull();
  });

  it("renders report issue action when retry is exhausted", () => {
    const onReportIssue = jest.fn();

    render(
      <GenerationErrorNotice
        title="Generation failed"
        message="Please report this issue."
        canRetry={false}
        showReportIssue
        onReportIssue={onReportIssue}
      />
    );

    fireEvent.press(screen.getByText("Report Issue"));
    expect(onReportIssue).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Retry once")).toBeNull();
  });
});
