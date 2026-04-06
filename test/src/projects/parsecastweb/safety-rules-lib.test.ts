import {
  hasSafetyRulesAdminConfig,
  parseSafetyRulesRows,
} from "../../../../projects/parsecastweb/src/lib/safety-rules";

describe("parsecastweb safety rules lib", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("parses nsfw and minimum text length values from remote config rows", () => {
    const snapshot = parseSafetyRulesRows([
      {
        key: "nsfw_allowed",
        value: true,
        version: 4,
        updated_at: "2026-04-08T18:00:00.000Z",
      },
      {
        key: "minimum_text_length",
        value: "120",
        version: 7,
        updated_at: "2026-04-08T18:10:00.000Z",
      },
    ]);

    expect(snapshot).toEqual({
      nsfwAllowed: true,
      minimumTextLength: 120,
      nsfwAllowedVersion: 4,
      minimumTextLengthVersion: 7,
      updatedAt: "2026-04-08T18:10:00.000Z",
    });
  });

  it("falls back to safe defaults for invalid rows", () => {
    const snapshot = parseSafetyRulesRows([
      {
        key: "nsfw_allowed",
        value: "not-a-bool",
        version: null,
        updated_at: null,
      },
      {
        key: "minimum_text_length",
        value: -12,
        version: "invalid",
        updated_at: "not-a-date",
      },
    ]);

    expect(snapshot).toEqual({
      nsfwAllowed: false,
      minimumTextLength: 0,
      nsfwAllowedVersion: 0,
      minimumTextLengthVersion: 0,
      updatedAt: null,
    });
  });

  it("requires admin supabase env configuration", () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "";
    expect(hasSafetyRulesAdminConfig()).toBe(false);

    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
    expect(hasSafetyRulesAdminConfig()).toBe(true);
  });
});
