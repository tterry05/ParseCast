import type { ProblemDetails } from "@/src/types";

export type GenerationErrorKind =
  | "reddit_forbidden"
  | "auth"
  | "rate_limit"
  | "invalid_request"
  | "server"
  | "unknown";

export interface GenerationErrorPresentation {
  kind: GenerationErrorKind;
  title: string;
  message: string;
  rawDetail: string | null;
}

export interface GenerationErrorUiState extends GenerationErrorPresentation {
  canRetry: boolean;
  showReportIssue: boolean;
}

interface CreateGenerationErrorUiStateOptions {
  retryAttempted: boolean;
  retryable?: boolean;
}

interface ErrorSignals {
  status: number | null;
  detail: string;
  type: string;
}

const RETRY_EXHAUSTED_SUFFIX =
  "We couldn't process this request after one retry. Please use Report Issue so we can investigate.";

function isTruthyString(value: string | null | undefined): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function parseStatusFromDetail(detail: string): number | null {
  const match = detail.match(/\b(?:http\s*)?([1-5]\d{2})\b/i);
  if (!match || !match[1]) {
    return null;
  }

  const parsed = Number(match[1]);
  return Number.isFinite(parsed) ? parsed : null;
}

function toSignals(params: {
  status?: number | null;
  detail?: string | null;
  type?: string | null;
}): ErrorSignals {
  const detail = params.detail?.trim() ?? "";
  const inferredStatus = params.status ?? parseStatusFromDetail(detail);
  return {
    status: inferredStatus ?? null,
    detail: detail.toLowerCase(),
    type: (params.type ?? "").toLowerCase(),
  };
}

function inferGenerationErrorKind(signals: ErrorSignals): GenerationErrorKind {
  const combined = `${signals.type} ${signals.detail}`;

  const isRedditForbidden =
    (signals.status === 403 || combined.includes("http 403") || combined.includes("forbidden")) &&
    combined.includes("reddit");
  if (isRedditForbidden) {
    return "reddit_forbidden";
  }

  if (
    signals.status === 401 ||
    (signals.status === 403 && !combined.includes("reddit")) ||
    combined.includes("unauthorized") ||
    combined.includes("no_authorization")
  ) {
    return "auth";
  }

  if (signals.status === 429 || combined.includes("rate limit")) {
    return "rate_limit";
  }

  if (
    signals.status === 400 ||
    combined.includes("invalid-request") ||
    combined.includes("invalid request")
  ) {
    return "invalid_request";
  }

  if (
    (signals.status !== null && signals.status >= 500) ||
    combined.includes("edge function") ||
    combined.includes("function-request-failed") ||
    combined.includes("generation-job")
  ) {
    return "server";
  }

  return "unknown";
}

function toFriendlyCopy(kind: GenerationErrorKind): { title: string; message: string } {
  switch (kind) {
    case "reddit_forbidden":
      return {
        title: "This Reddit post can't be processed",
        message: "Reddit blocked automated access to this post (403). Try another public Reddit post.",
      };
    case "auth":
      return {
        title: "Your session needs attention",
        message: "Please sign in again, then try generating your episode once more.",
      };
    case "rate_limit":
      return {
        title: "Too many requests right now",
        message: "Please wait a moment, then retry generation.",
      };
    case "invalid_request":
      return {
        title: "That Reddit link looks invalid",
        message: "Check the link format and try again with a public post URL.",
      };
    case "server":
      return {
        title: "Generation service hit an error",
        message: "We couldn't complete audio generation because of a server issue.",
      };
    default:
      return {
        title: "Generation failed",
        message: "Something went wrong while generating this episode.",
      };
  }
}

export function presentGenerationProblem(problem: ProblemDetails): GenerationErrorPresentation {
  const rawDetail = isTruthyString(problem.detail) ? problem.detail.trim() : null;
  const signals = toSignals({
    status: problem.status,
    detail: rawDetail,
    type: problem.type,
  });
  const kind = inferGenerationErrorKind(signals);
  const copy = toFriendlyCopy(kind);

  if (kind === "invalid_request" && rawDetail) {
    return {
      kind,
      title: copy.title,
      message: rawDetail,
      rawDetail,
    };
  }

  return {
    kind,
    title: copy.title,
    message: copy.message,
    rawDetail,
  };
}

export function presentGenerationJobFailure(errorMessage: string | null): GenerationErrorPresentation {
  const rawDetail = isTruthyString(errorMessage) ? errorMessage.trim() : null;
  const signals = toSignals({
    detail: rawDetail,
    type: "urn:parsecast:problems:generation-job-runtime-failure",
  });
  const kind = inferGenerationErrorKind(signals);
  const copy = toFriendlyCopy(kind);

  return {
    kind,
    title: copy.title,
    message: copy.message,
    rawDetail,
  };
}

export function createGenerationErrorUiState(
  presentation: GenerationErrorPresentation,
  options: CreateGenerationErrorUiStateOptions
): GenerationErrorUiState {
  const retryable = options.retryable ?? true;
  const canRetry = retryable && !options.retryAttempted;
  const showReportIssue = !canRetry;

  if (canRetry) {
    return {
      ...presentation,
      canRetry: true,
      showReportIssue: false,
    };
  }

  const message = options.retryAttempted
    ? `${presentation.message} ${RETRY_EXHAUSTED_SUFFIX}`
    : `${presentation.message} Automatic retry is unavailable for this error.`;

  return {
    ...presentation,
    message,
    canRetry: false,
    showReportIssue,
  };
}
