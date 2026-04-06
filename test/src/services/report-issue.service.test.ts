jest.mock("@/src/services/supabase", () => ({
  supabase: {
    from: jest.fn(),
  },
}));

jest.mock("@/src/services/anonymous-device.service", () => ({
  getAnonymousDeviceId: jest.fn(),
}));

jest.mock("@/src/utils/client-logger", () => ({
  createClientLogger: () => ({
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  }),
}));

import { getAnonymousDeviceId } from "@/src/services/anonymous-device.service";
import { ReportIssueService, normalizeReportIssueSource } from "@/src/services/report-issue.service";

interface SupabaseMockModule {
  supabase: {
    from: jest.Mock;
  };
}

const { supabase: mockSupabase } = jest.requireMock("@/src/services/supabase") as SupabaseMockModule;
const mockGetAnonymousDeviceId = getAnonymousDeviceId as jest.MockedFunction<typeof getAnonymousDeviceId>;

interface InsertBuilderMocks {
  insert: jest.Mock;
  select: jest.Mock;
  single: jest.Mock;
}

function mockReportedIssueInsert(result: { data: unknown; error: { message: string } | null }): InsertBuilderMocks {
  const single = jest.fn().mockResolvedValue(result);
  const select = jest.fn().mockReturnValue({ single });
  const insert = jest.fn().mockReturnValue({ select });
  mockSupabase.from.mockReturnValue({ insert });
  return { insert, select, single };
}

describe("ReportIssueService", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetAnonymousDeviceId.mockResolvedValue("0f2fef51-8cc7-4c04-8ae9-fda6f1edf4f8");
  });

  it("submits authenticated issue reports with normalized payload", async () => {
    const service = new ReportIssueService();
    const mocks = mockReportedIssueInsert({
      data: {
        id: "issue-1",
        created_at: "2026-04-08T13:30:00.000Z",
      },
      error: null,
    });

    const result = await service.submitIssue({
      issueDetails: "  Generation failed after retrying the same URL twice.  ",
      source: "generation_error",
      userId: "user-1",
      isAnonymous: false,
      metadata: {
        route: "report-issue-modal",
      },
    });

    expect(result).toEqual({
      issueId: "issue-1",
      createdAt: "2026-04-08T13:30:00.000Z",
    });
    expect(mockSupabase.from).toHaveBeenCalledWith("reported_issues");
    expect(mocks.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        reporter_user_id: "user-1",
        reporter_is_anonymous: false,
        anonymous_device_id: null,
        source: "generation_error",
        issue_details: "Generation failed after retrying the same URL twice.",
        status: "open",
        metadata: {
          route: "report-issue-modal",
        },
      })
    );
    expect(mockGetAnonymousDeviceId).not.toHaveBeenCalled();
  });

  it("records anonymous report metadata with fallback source normalization", async () => {
    const service = new ReportIssueService();
    const mocks = mockReportedIssueInsert({
      data: {
        id: "issue-2",
        created_at: "2026-04-08T13:31:00.000Z",
      },
      error: null,
    });

    await service.submitIssue({
      issueDetails: "The app closed while opening hot stories from settings.",
      source: "unmapped",
      userId: null,
      isAnonymous: true,
    });

    expect(mocks.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        reporter_user_id: null,
        reporter_is_anonymous: true,
        anonymous_device_id: "0f2fef51-8cc7-4c04-8ae9-fda6f1edf4f8",
        source: "unknown",
      })
    );
    expect(mockGetAnonymousDeviceId).toHaveBeenCalledTimes(1);
  });

  it("validates issue length before insert", async () => {
    const service = new ReportIssueService();

    await expect(
      service.submitIssue({
        issueDetails: "too short",
        source: "settings",
        userId: null,
        isAnonymous: true,
      })
    ).rejects.toThrow("at least 10 characters");
    expect(mockSupabase.from).not.toHaveBeenCalled();
  });

  it("returns a friendly message when insert fails", async () => {
    const service = new ReportIssueService();
    mockReportedIssueInsert({
      data: null,
      error: {
        message: "permission denied",
      },
    });

    await expect(
      service.submitIssue({
        issueDetails: "Unable to complete playback after trying a generated episode.",
        source: "settings",
        userId: "user-2",
        isAnonymous: false,
      })
    ).rejects.toThrow("Couldn't submit your issue right now. Please try again.");
  });

  it("rejects invalid insert payload responses", async () => {
    const service = new ReportIssueService();
    mockReportedIssueInsert({
      data: {
        id: 123,
      },
      error: null,
    });

    await expect(
      service.submitIssue({
        issueDetails: "Issue report response was malformed after submission.",
        source: "settings",
        userId: "user-3",
        isAnonymous: false,
      })
    ).rejects.toThrow("Issue was submitted, but the response payload was invalid. Please try again.");
  });
});

describe("normalizeReportIssueSource", () => {
  it("maps known sources and falls back to unknown", () => {
    expect(normalizeReportIssueSource("settings")).toBe("settings");
    expect(normalizeReportIssueSource("generation_error")).toBe("generation_error");
    expect(normalizeReportIssueSource("other")).toBe("unknown");
    expect(normalizeReportIssueSource(undefined)).toBe("unknown");
  });
});
