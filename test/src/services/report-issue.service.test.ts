jest.mock("@/src/services/supabase", () => ({
  supabase: {
    from: jest.fn(),
    auth: {
      getSession: jest.fn(),
    },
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
    auth: {
      getSession: jest.Mock;
    };
  };
}

const { supabase: mockSupabase } = jest.requireMock("@/src/services/supabase") as SupabaseMockModule;
const mockGetSession = mockSupabase.auth.getSession;
const mockGetAnonymousDeviceId = getAnonymousDeviceId as jest.MockedFunction<typeof getAnonymousDeviceId>;

interface InsertBuilderMocks {
  insert: jest.Mock;
}

function mockReportedIssueInsert(result: { error: { message: string } | null }): InsertBuilderMocks {
  const insert = jest.fn().mockResolvedValue(result);
  mockSupabase.from.mockReturnValue({ insert });
  return { insert };
}

describe("ReportIssueService", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetAnonymousDeviceId.mockResolvedValue("0f2fef51-8cc7-4c04-8ae9-fda6f1edf4f8");
    mockGetSession.mockResolvedValue({
      data: {
        session: {
          user: {
            id: "user-1",
          },
        },
      },
      error: null,
    });
  });

  it("submits authenticated issue reports with normalized payload", async () => {
    const service = new ReportIssueService();
    const mocks = mockReportedIssueInsert({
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

    expect(result.issueId).toBeNull();
    expect(typeof result.createdAt).toBe("string");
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
      error: null,
    });
    mockGetSession.mockResolvedValue({
      data: {
        session: null,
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

  it("normalizes mismatched identity flags to authenticated payload when a session user exists", async () => {
    const service = new ReportIssueService();
    const mocks = mockReportedIssueInsert({
      error: null,
    });
    mockGetSession.mockResolvedValue({
      data: {
        session: {
          user: {
            id: "user-99",
          },
        },
      },
      error: null,
    });

    await service.submitIssue({
      issueDetails: "Identity flag mismatch should still submit with authenticated identity.",
      source: "settings",
      userId: "user-99",
      isAnonymous: true,
    });

    expect(mocks.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        reporter_user_id: "user-99",
        reporter_is_anonymous: false,
        anonymous_device_id: null,
      })
    );
    expect(mockGetAnonymousDeviceId).not.toHaveBeenCalled();
  });

  it("treats anonymous auth sessions as anonymous issue reporters", async () => {
    const service = new ReportIssueService();
    const mocks = mockReportedIssueInsert({
      error: null,
    });
    mockGetSession.mockResolvedValue({
      data: {
        session: {
          user: {
            id: "anon-session-user",
            app_metadata: {
              provider: "anonymous",
            },
            is_anonymous: true,
          },
        },
      },
      error: null,
    });

    await service.submitIssue({
      issueDetails: "Anonymous auth session should still submit as anonymous reporter.",
      source: "settings",
      userId: "anon-session-user",
      isAnonymous: false,
    });

    expect(mocks.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        reporter_user_id: null,
        reporter_is_anonymous: true,
        anonymous_device_id: "0f2fef51-8cc7-4c04-8ae9-fda6f1edf4f8",
      })
    );
    expect(mockGetAnonymousDeviceId).toHaveBeenCalledTimes(1);
  });

  it("falls back to anonymous payload when local user id is stale and session is missing", async () => {
    const service = new ReportIssueService();
    const mocks = mockReportedIssueInsert({
      error: null,
    });
    mockGetSession.mockResolvedValue({
      data: {
        session: null,
      },
      error: null,
    });

    await service.submitIssue({
      issueDetails: "Session expired but local user id still exists in persisted store state.",
      source: "settings",
      userId: "stale-user-id",
      isAnonymous: false,
    });

    expect(mocks.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        reporter_user_id: null,
        reporter_is_anonymous: true,
        anonymous_device_id: "0f2fef51-8cc7-4c04-8ae9-fda6f1edf4f8",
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
      error: {
        message: "permission denied",
      },
    });
    mockGetSession.mockResolvedValue({
      data: {
        session: {
          user: {
            id: "user-2",
          },
        },
      },
      error: null,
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
});

describe("normalizeReportIssueSource", () => {
  it("maps known sources and falls back to unknown", () => {
    expect(normalizeReportIssueSource("settings")).toBe("settings");
    expect(normalizeReportIssueSource("generation_error")).toBe("generation_error");
    expect(normalizeReportIssueSource("other")).toBe("unknown");
    expect(normalizeReportIssueSource(undefined)).toBe("unknown");
  });
});
