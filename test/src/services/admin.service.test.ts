jest.mock("@/src/services/supabase", () => ({
  supabase: {
    functions: {
      invoke: jest.fn(),
    },
    auth: {
      getUser: jest.fn(),
    },
    from: jest.fn(),
  },
}));

jest.mock("@/src/services/anonymous-device.service", () => ({
  buildAnonymousDeviceHeader: jest.fn(async () => ({})),
}));

import { AdminService } from "../../../src/services/admin.service";

interface SupabaseMockModule {
  supabase: {
    functions: {
      invoke: jest.Mock;
    };
    auth: {
      getUser: jest.Mock;
    };
    from: jest.Mock;
  };
}

const { supabase: mockSupabase } = jest.requireMock("@/src/services/supabase") as SupabaseMockModule;

function createSuccessfulSdkConfigWriteMocks(): {
  versionReadTable: { select: jest.Mock };
  versionReadChain: { eq: jest.Mock; limit: jest.Mock; maybeSingle: jest.Mock };
  configUpdateTable: { update: jest.Mock };
  configUpdateChain: { eq: jest.Mock; select: jest.Mock; limit: jest.Mock; maybeSingle: jest.Mock };
  auditInsertTable: { insert: jest.Mock };
} {
  const versionReadChain = {
    eq: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    maybeSingle: jest.fn().mockResolvedValue({
      data: { version: 3 },
      error: null,
    }),
  };
  const versionReadTable = {
    select: jest.fn().mockReturnValue(versionReadChain),
  };

  const configUpdateChain = {
    eq: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    maybeSingle: jest.fn().mockResolvedValue({
      data: {
        updated_at: "2026-01-05T00:00:00.000Z",
      },
      error: null,
    }),
  };
  const configUpdateTable = {
    update: jest.fn().mockReturnValue(configUpdateChain),
  };

  const auditInsertTable = {
    insert: jest.fn().mockResolvedValue({
      error: null,
    }),
  };

  mockSupabase.from
    .mockReturnValueOnce(versionReadTable)
    .mockReturnValueOnce(configUpdateTable)
    .mockReturnValueOnce(auditInsertTable);

  return {
    versionReadTable,
    versionReadChain,
    configUpdateTable,
    configUpdateChain,
    auditInsertTable,
  };
}

describe("AdminService", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSupabase.functions.invoke.mockReset();
    mockSupabase.auth.getUser.mockReset();
    mockSupabase.from.mockReset();
    mockSupabase.auth.getUser.mockResolvedValue({
      data: {
        user: {
          id: "admin-1",
        },
      },
      error: null,
    });
  });

  it("maps invoke failures to function-request-failed problems", async () => {
    const service = new AdminService();
    mockSupabase.functions.invoke.mockRejectedValue(new Error("Edge invoke timed out"));

    const result = await service.getLockdownStatus();

    expect(result).toEqual({
      data: null,
      error: {
        status: 500,
        title: "Function request failed",
        detail: "Edge invoke timed out",
        type: "urn:parsecast:problems:function-request-failed",
      },
    });
  });

  it("updates admin config through direct SDK + RLS", async () => {
    const service = new AdminService();
    const {
      versionReadTable,
      versionReadChain,
      configUpdateTable,
      configUpdateChain,
      auditInsertTable,
    } = createSuccessfulSdkConfigWriteMocks();

    const result = await service.updateAdminConfig({
      key: "hard_daily_limit",
      value: 20000,
    });

    expect(mockSupabase.functions.invoke).not.toHaveBeenCalled();
    expect(versionReadTable.select).toHaveBeenCalledWith("version");
    expect(versionReadChain.eq).toHaveBeenCalledWith("id", 1);
    expect(configUpdateTable.update).toHaveBeenCalledWith(
      expect.objectContaining({
        hard_daily_limit: 20000,
        version: 4,
        updated_by: "admin-1",
      })
    );
    expect(configUpdateChain.eq).toHaveBeenCalledWith("id", 1);
    expect(auditInsertTable.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        actor_user_id: "admin-1",
        action: "admin-config-sdk-rls-update",
        target: "hard_daily_limit",
      })
    );
    expect(result).toEqual({
      data: {
        success: true,
        action: "admin-config-sdk-rls-update",
        updatedAt: "2026-01-05T00:00:00.000Z",
      },
      error: null,
    });
  });

  it("validates unsupported config keys before any SDK calls", async () => {
    const service = new AdminService();

    const result = await service.updateAdminConfig({
      key: "storage_tier_bucket",
      value: "audio_cache",
    });

    expect(mockSupabase.auth.getUser).not.toHaveBeenCalled();
    expect(mockSupabase.from).not.toHaveBeenCalled();
    expect(result).toEqual({
      data: null,
      error: {
        status: 400,
        title: "Config validation failed",
        detail: "key is not supported",
        type: "urn:parsecast:problems:config-validation-failed",
      },
    });
  });

  it("keeps invokeAdminConfigUpdate as a compatibility alias for updateAdminConfig", async () => {
    const service = new AdminService();
    const updateSpy = jest
      .spyOn(service, "updateAdminConfig")
      .mockResolvedValue({
        data: {
          success: true,
          action: "admin-config-sdk-rls-update",
          updatedAt: "2026-01-05T00:00:00.000Z",
        },
        error: null,
      });

    const result = await service.invokeAdminConfigUpdate({
      key: "cache_precedence_mode",
      value: "match_requested_voice",
    });

    expect(updateSpy).toHaveBeenCalledWith({
      key: "cache_precedence_mode",
      value: "match_requested_voice",
    });
    expect(result.error).toBeNull();
    expect(result.data?.success).toBe(true);
  });

  it("maps empty lockdown payloads to a typed problem", async () => {
    const service = new AdminService();
    mockSupabase.functions.invoke.mockResolvedValue({
      data: null,
      error: null,
    });

    const result = await service.getLockdownStatus();

    expect(result).toEqual({
      data: null,
      error: {
        status: 500,
        title: "Lockdown status unavailable",
        detail: "The lockdown status endpoint returned no data.",
        type: "urn:parsecast:problems:lockdown-status-unavailable",
      },
    });
  });

  it("toggles lockdown through admin-kill-switch-toggle", async () => {
    const service = new AdminService();
    mockSupabase.functions.invoke.mockResolvedValue({
      data: {
        success: true,
        action: "admin-kill-switch-toggle",
        updatedAt: "2026-01-05T00:00:00.000Z",
      },
      error: null,
    });

    const result = await service.toggleLockdown({
      enabled: true,
      reason: "scheduled-maintenance",
    });

    expect(mockSupabase.functions.invoke).toHaveBeenCalledWith(
      "admin-kill-switch-toggle",
      expect.objectContaining({
        body: {
          enabled: true,
          reason: "scheduled-maintenance",
        },
      })
    );
    expect(result).toEqual({
      data: {
        success: true,
        action: "admin-kill-switch-toggle",
        updatedAt: "2026-01-05T00:00:00.000Z",
      },
      error: null,
    });
  });

  it("normalizes admin dashboard snapshot payloads", async () => {
    const service = new AdminService();
    mockSupabase.functions.invoke.mockResolvedValue({
      data: {
        fetchedAt: "2026-01-05T00:00:00.000Z",
        remoteConfig: [
          {
            key: "hard_daily_limit",
            value: 20000,
            description: "Daily generation limit",
            is_public: false,
            version: 3,
            updated_at: "2026-01-05T00:00:00.000Z",
            effective_at: "2026-01-05T00:00:00.000Z",
            changed_by: "admin-1",
          },
        ],
        auditLog: [
          {
            id: "log-1",
            actor_user_id: "admin-1",
            action: "admin-config-update",
            target: "hard_daily_limit",
            details: { version: 3 },
            created_at: "2026-01-05T00:00:00.000Z",
          },
        ],
        lockdown: {
          id: 1,
          is_enabled: true,
          reason: "scheduled-maintenance",
          updated_at: "2026-01-05T00:00:00.000Z",
          updated_by: "owner-1",
        },
      },
      error: null,
    });

    const result = await service.getAdminDashboardSnapshot();

    expect(mockSupabase.functions.invoke).toHaveBeenCalledWith("admin-dashboard-snapshot", {
      headers: {},
    });
    expect(result).toEqual({
      data: {
        fetchedAt: "2026-01-05T00:00:00.000Z",
        remoteConfig: [
          {
            key: "hard_daily_limit",
            value: 20000,
            description: "Daily generation limit",
            isPublic: false,
            version: 3,
            updatedAt: "2026-01-05T00:00:00.000Z",
            effectiveAt: "2026-01-05T00:00:00.000Z",
            changedBy: "admin-1",
          },
        ],
        auditLog: [
          {
            id: "log-1",
            actorUserId: "admin-1",
            action: "admin-config-update",
            target: "hard_daily_limit",
            details: { version: 3 },
            createdAt: "2026-01-05T00:00:00.000Z",
          },
        ],
        lockdown: {
          id: 1,
          isEnabled: true,
          reason: "scheduled-maintenance",
          updatedAt: "2026-01-05T00:00:00.000Z",
          updatedBy: "owner-1",
        },
      },
      error: null,
    });
  });

  it("derives admin config from dashboard snapshots", async () => {
    const service = new AdminService();
    mockSupabase.functions.invoke.mockResolvedValue({
      data: {
        fetchedAt: "2026-01-06T00:00:00.000Z",
        remoteConfig: [
          {
            key: "cache_precedence_mode",
            value: "prefer_requested_voice_with_budget_guard",
            description: null,
            is_public: true,
            version: 4,
            updated_at: "2026-01-06T00:00:00.000Z",
            effective_at: "2026-01-06T00:00:00.000Z",
            changed_by: "admin-2",
          },
        ],
        auditLog: [],
        lockdown: null,
      },
      error: null,
    });

    const result = await service.getAdminConfig();

    expect(result).toEqual({
      data: {
        fetchedAt: "2026-01-06T00:00:00.000Z",
        config: [
          {
            key: "cache_precedence_mode",
            value: "prefer_requested_voice_with_budget_guard",
            description: null,
            isPublic: true,
            version: 4,
            updatedAt: "2026-01-06T00:00:00.000Z",
            effectiveAt: "2026-01-06T00:00:00.000Z",
            changedBy: "admin-2",
          },
        ],
      },
      error: null,
    });
  });

  it("derives admin audit logs from dashboard snapshots", async () => {
    const service = new AdminService();
    mockSupabase.functions.invoke.mockResolvedValue({
      data: {
        fetchedAt: "2026-01-07T00:00:00.000Z",
        remoteConfig: [],
        auditLog: [
          {
            id: "log-2",
            actor_user_id: "admin-2",
            action: "admin-kill-switch-toggle",
            target: "admin_lockdown",
            details: { enabled: false },
            created_at: "2026-01-07T00:00:00.000Z",
          },
        ],
        lockdown: null,
      },
      error: null,
    });

    const result = await service.getAdminAuditLogs();

    expect(result).toEqual({
      data: {
        fetchedAt: "2026-01-07T00:00:00.000Z",
        logs: [
          {
            id: "log-2",
            actorUserId: "admin-2",
            action: "admin-kill-switch-toggle",
            target: "admin_lockdown",
            details: { enabled: false },
            createdAt: "2026-01-07T00:00:00.000Z",
          },
        ],
      },
      error: null,
    });
  });

  describe("Lemonfox voice config cleanup", () => {
    it("accepts new Lemonfox narration voices in default_narration_voice_id", async () => {
      const service = new AdminService();
      const { configUpdateTable, configUpdateChain } = createSuccessfulSdkConfigWriteMocks();

      const result = await service.updateAdminConfig({
        key: "default_narration_voice_id",
        value: "Heart",
      });

      expect(configUpdateTable.update).toHaveBeenCalledWith(
        expect.objectContaining({
          default_voice_id: "Heart",
          version: 4,
        })
      );
      expect(result.error).toBeNull();
      expect(result.data?.success).toBe(true);
    });

    it("maps default_narration_voice_id alias to default_voice_id storage", async () => {
      const service = new AdminService();
      const { configUpdateTable } = createSuccessfulSdkConfigWriteMocks();

      await service.updateAdminConfig({
        key: "default_narration_voice_id",
        value: "Aoede",
      });

      expect(configUpdateTable.update).toHaveBeenCalledWith(
        expect.objectContaining({
          default_voice_id: "Aoede",
        })
      );
    });

    it("rejects invalid Lemonfox voices", async () => {
      const service = new AdminService();

      const result = await service.updateAdminConfig({
        key: "default_narration_voice_id",
        value: "InvalidVoice",
      });

      expect(result.error).not.toBeNull();
      expect(result.error?.status).toBe(400);
      expect(result.error?.detail).toContain("must be one of");
    });

    it("accepts premium_narration_voice_allowlist with Lemonfox voices", async () => {
      const service = new AdminService();
      const { configUpdateTable } = createSuccessfulSdkConfigWriteMocks();

      const result = await service.updateAdminConfig({
        key: "premium_narration_voice_allowlist",
        value: ["Heart", "Echo", "River"],
      });

      expect(configUpdateTable.update).toHaveBeenCalledWith(
        expect.objectContaining({
          premium_voice_allowlist: ["Heart", "Echo", "River"],
        })
      );
      expect(result.error).toBeNull();
    });

    it("maps premium_narration_voice_allowlist alias to premium_voice_allowlist storage", async () => {
      const service = new AdminService();
      const { configUpdateTable } = createSuccessfulSdkConfigWriteMocks();

      await service.updateAdminConfig({
        key: "premium_narration_voice_allowlist",
        value: ["Nova", "Liam"],
      });

      expect(configUpdateTable.update).toHaveBeenCalledWith(
        expect.objectContaining({
          premium_voice_allowlist: ["Nova", "Liam"],
        })
      );
    });

    it("accepts podcast_text_model as a distinct Gemini model config", async () => {
      const service = new AdminService();
      const { configUpdateTable } = createSuccessfulSdkConfigWriteMocks();

      const result = await service.updateAdminConfig({
        key: "podcast_text_model",
        value: "gemini-2.0-flash-experimental",
      });

      expect(configUpdateTable.update).toHaveBeenCalledWith(
        expect.objectContaining({
          gemini_text_model: "gemini-2.0-flash-experimental",
        })
      );
      expect(result.error).toBeNull();
    });

    it("accepts podcast_tts_model as a distinct Gemini model config", async () => {
      const service = new AdminService();
      const { configUpdateTable } = createSuccessfulSdkConfigWriteMocks();

      const result = await service.updateAdminConfig({
        key: "podcast_tts_model",
        value: "gemini-2.5-flash-preview-tts",
      });

      expect(configUpdateTable.update).toHaveBeenCalledWith(
        expect.objectContaining({
          gemini_tts_model: "gemini-2.5-flash-preview-tts",
        })
      );
      expect(result.error).toBeNull();
    });

    it("preserves legacy Gemini voices for backward compatibility", async () => {
      const service = new AdminService();
      const { configUpdateTable } = createSuccessfulSdkConfigWriteMocks();

      // Legacy 'Puck' voice should still be accepted for backward compat
      const result = await service.updateAdminConfig({
        key: "default_narration_voice_id",
        value: "Puck",
      });

      expect(configUpdateTable.update).toHaveBeenCalledWith(
        expect.objectContaining({
          default_voice_id: "Puck",
        })
      );
      expect(result.error).toBeNull();
    });

    it("deduplicates premium_narration_voice_allowlist entries", async () => {
      const service = new AdminService();
      const { configUpdateTable } = createSuccessfulSdkConfigWriteMocks();

      await service.updateAdminConfig({
        key: "premium_narration_voice_allowlist",
        value: ["Heart", "Echo", "Heart", "Echo"],
      });

      expect(configUpdateTable.update).toHaveBeenCalledWith(
        expect.objectContaining({
          premium_voice_allowlist: expect.arrayContaining(["Heart", "Echo"]),
        })
      );
      // Verify the array was deduplicated (should have length 2)
      const call = configUpdateTable.update.mock.calls[0][0];
      expect(call.premium_voice_allowlist.length).toBe(2);
    });
  });
});
