import {
  hasReportIssueAdminConfig,
  parseReportedIssueRow,
  validateIssueId,
} from "../../../../projects/parsecastweb/src/lib/report-issues";

describe("parsecastweb report issues lib", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("parses reported issue rows into UI records", () => {
    const parsed = parseReportedIssueRow({
      id: "f47ac10b-58cc-4372-a567-0e02b2c3d479",
      reporter_user_id: "7f8a4ef4-0791-4a1e-b22d-6c1a21117874",
      reporter_is_anonymous: false,
      anonymous_device_id: null,
      source: "settings",
      issue_details: "Playback failed after selecting a downloaded episode.",
      status: "open",
      app_platform: "ios",
      app_version: "1.0.0",
      created_at: "2026-04-08T13:20:00.000Z",
      updated_at: "2026-04-08T13:20:00.000Z",
      resolved_at: null,
    });

    expect(parsed).toEqual({
      id: "f47ac10b-58cc-4372-a567-0e02b2c3d479",
      reporterUserId: "7f8a4ef4-0791-4a1e-b22d-6c1a21117874",
      reporterIsAnonymous: false,
      anonymousDeviceId: null,
      source: "settings",
      issueDetails: "Playback failed after selecting a downloaded episode.",
      status: "open",
      appPlatform: "ios",
      appVersion: "1.0.0",
      createdAt: "2026-04-08T13:20:00.000Z",
      updatedAt: "2026-04-08T13:20:00.000Z",
      resolvedAt: null,
    });
  });

  it("returns null for invalid report issue rows", () => {
    expect(
      parseReportedIssueRow({
        id: "invalid",
        reporter_is_anonymous: true,
        source: "settings",
        issue_details: "ok",
        status: "other",
        created_at: "2026-04-08T13:20:00.000Z",
        updated_at: "2026-04-08T13:20:00.000Z",
      })
    ).toBeNull();
  });

  it("validates issue identifiers", () => {
    expect(validateIssueId(" F47AC10B-58CC-4372-A567-0E02B2C3D479 ")).toBe(
      "f47ac10b-58cc-4372-a567-0e02b2c3d479"
    );
    expect(() => validateIssueId("bad-id")).toThrow("Issue identifier is invalid.");
  });

  it("requires supabase admin env configuration", () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "";
    expect(hasReportIssueAdminConfig()).toBe(false);

    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
    expect(hasReportIssueAdminConfig()).toBe(true);
  });
});
