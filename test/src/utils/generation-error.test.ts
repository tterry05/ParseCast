import type { ProblemDetails } from "@/src/types";
import {
  createGenerationErrorUiState,
  presentGenerationJobFailure,
  presentGenerationProblem,
} from "@/src/utils/generation-error";

describe("generation error utilities", () => {
  it("maps Reddit 403 problems to user-friendly copy", () => {
    const problem: ProblemDetails = {
      type: "urn:parsecast:problems:function-request-failed",
      title: "Function request failed",
      status: 403,
      detail: "Reddit fetch failed with HTTP 403.",
    };

    const presentation = presentGenerationProblem(problem);

    expect(presentation.kind).toBe("reddit_forbidden");
    expect(presentation.title).toBe("This Reddit post can't be processed");
    expect(presentation.message).toContain("Reddit blocked automated access");
  });

  it("maps edge function failures to server guidance copy", () => {
    const problem: ProblemDetails = {
      type: "urn:parsecast:problems:function-request-failed",
      title: "Function request failed",
      status: 500,
      detail: "Edge function generation-jobs failed with HTTP 500.",
    };

    const presentation = presentGenerationProblem(problem);

    expect(presentation.kind).toBe("server");
    expect(presentation.title).toBe("Generation service hit an error");
    expect(presentation.message).toContain("server issue");
  });

  it("allows one retry for retryable generation failures", () => {
    const presentation = presentGenerationJobFailure("Generation engine failed with HTTP 500.");

    const state = createGenerationErrorUiState(presentation, {
      retryAttempted: false,
      retryable: true,
    });

    expect(state.canRetry).toBe(true);
    expect(state.showReportIssue).toBe(false);
  });

  it("switches to report issue guidance after retry is exhausted", () => {
    const presentation = presentGenerationJobFailure("Reddit fetch failed with HTTP 403.");

    const state = createGenerationErrorUiState(presentation, {
      retryAttempted: true,
      retryable: true,
    });

    expect(state.canRetry).toBe(false);
    expect(state.showReportIssue).toBe(true);
    expect(state.message).toContain("after one retry");
  });

  it("marks non-retryable failures as report issue immediately", () => {
    const presentation = presentGenerationJobFailure("Generation queue unavailable.");

    const state = createGenerationErrorUiState(presentation, {
      retryAttempted: false,
      retryable: false,
    });

    expect(state.canRetry).toBe(false);
    expect(state.showReportIssue).toBe(true);
    expect(state.message).toContain("Automatic retry is unavailable");
  });
});
