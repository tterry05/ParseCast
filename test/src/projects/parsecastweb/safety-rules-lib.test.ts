import {
  ADMIN_TABLE_POLICY_SURFACES,
  ADMIN_WRITE_EDGE_EXCEPTIONS,
  DEPRECATED_ADMIN_WRITE_EDGE_FUNCTIONS,
  createConfigMap,
  deriveFreeVoiceList,
  formatVoiceList,
  getAdminControlInputId,
  listAdminPolicyAlignmentIssues,
  normalizeBannerType,
  normalizeCachePrecedenceMode,
  parseAdminDashboardSnapshot,
  parseVoiceListInput,
  readConfigBoolean,
  readConfigNumber,
  readConfigString,
  readConfigVoiceAllowlist,
} from "../../../../projects/parsecastweb/src/lib/admin-dashboard";

describe("parsecastweb admin dashboard helpers", () => {
  it("parses admin dashboard snapshots", () => {
    const snapshot = parseAdminDashboardSnapshot({
      fetchedAt: "2026-04-10T09:00:00.000Z",
      remoteConfig: [
        {
          key: "nsfw_allowed",
          value: true,
          description: null,
          is_public: false,
          version: 8,
          updated_at: "2026-04-10T08:55:00.000Z",
          effective_at: "2026-04-10T08:55:00.000Z",
          changed_by: null,
        },
      ],
      auditLog: [
        {
          id: "11111111-1111-4111-8111-111111111111",
          actor_user_id: "22222222-2222-4222-8222-222222222222",
          action: "admin-config-update",
          target: "nsfw_allowed",
          details: {},
          created_at: "2026-04-10T08:55:00.000Z",
        },
      ],
      lockdown: {
        id: 1,
        is_enabled: false,
        reason: null,
        updated_at: "2026-04-10T08:54:00.000Z",
        updated_by: null,
      },
    });

    expect(snapshot).not.toBeNull();
    expect(snapshot?.configEntries).toHaveLength(1);
    expect(snapshot?.auditLog).toHaveLength(1);
    expect(snapshot?.lockdown?.id).toBe(1);
  });

  it("returns null for invalid admin dashboard snapshots", () => {
    const snapshot = parseAdminDashboardSnapshot({
      fetchedAt: "2026-04-10T09:00:00.000Z",
      remoteConfig: [{}],
      auditLog: [],
      lockdown: null,
    });

    expect(snapshot).toBeNull();
  });

  it("reads config values with fallbacks", () => {
    const map = createConfigMap([
      {
        key: "read_only_mode_enabled",
        value: true,
        description: null,
        isPublic: false,
        version: 1,
        updatedAt: "2026-04-10T08:55:00.000Z",
        effectiveAt: "2026-04-10T08:55:00.000Z",
        changedBy: null,
      },
      {
        key: "hard_daily_limit",
        value: "75",
        description: null,
        isPublic: false,
        version: 1,
        updatedAt: "2026-04-10T08:55:00.000Z",
        effectiveAt: "2026-04-10T08:55:00.000Z",
        changedBy: null,
      },
    ]);

    expect(readConfigBoolean(map, "read_only_mode_enabled", false)).toBe(true);
    expect(readConfigNumber(map, "hard_daily_limit", 50)).toBe(75);
    expect(readConfigString(map, "gemini_text_model", "gemini-default")).toBe("gemini-default");
  });

  it("normalizes voice policy values", () => {
    const parsed = parseVoiceListInput("Kore, Puck, Invalid, Kore, Umbriel");
    expect(parsed).toEqual(["Kore", "Puck", "Umbriel"]);
    expect(formatVoiceList(parsed)).toBe("Kore, Puck, Umbriel");
    expect(deriveFreeVoiceList(parsed)).toContain("Iapetus");
    expect(deriveFreeVoiceList(parsed)).not.toContain("Kore");
  });

  it("reads premium voice allowlist from config payloads", () => {
    const map = createConfigMap([
      {
        key: "premium_voice_allowlist",
        value: ["Kore", "Umbriel", "invalid"],
        description: null,
        isPublic: false,
        version: 1,
        updatedAt: "2026-04-10T08:55:00.000Z",
        effectiveAt: "2026-04-10T08:55:00.000Z",
        changedBy: null,
      },
    ]);

    expect(readConfigVoiceAllowlist(map, "premium_voice_allowlist")).toEqual(["Kore", "Umbriel"]);
  });

  it("normalizes enum-like values", () => {
    expect(normalizeBannerType("warning")).toBe("warning");
    expect(normalizeBannerType("invalid", "error")).toBe("error");
    expect(normalizeCachePrecedenceMode("match_requested_voice")).toBe("match_requested_voice");
    expect(normalizeCachePrecedenceMode("unexpected")).toBe("return_cached_any_voice");
  });

  it("keeps admin table policy surfaces aligned with active edge exceptions", () => {
    expect(listAdminPolicyAlignmentIssues()).toEqual([]);

    const exceptionNames = new Set<string>(
      ADMIN_WRITE_EDGE_EXCEPTIONS.map((exception) => exception.functionName)
    );
    for (const deprecatedEdgeName of DEPRECATED_ADMIN_WRITE_EDGE_FUNCTIONS) {
      expect(exceptionNames.has(deprecatedEdgeName)).toBe(false);
    }

    const lockdownSurface = ADMIN_TABLE_POLICY_SURFACES.find(
      (surface) => surface.tableName === "admin_lockdown"
    );
    expect(lockdownSurface?.edgeExceptions).toEqual(["admin-kill-switch-toggle"]);
  });

  it("builds stable admin input identifiers from control keys", () => {
    expect(getAdminControlInputId("ads_enabled")).toBe("admin-control-ads_enabled");
  });
});

