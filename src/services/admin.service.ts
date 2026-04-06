import type {
  AdminAuditLogsResponse,
  AdminConfigResponse,
  AdminConfigUpdateRequest,
  AdminDashboardAuditLogEntry,
  AdminDashboardLockdownState,
  AdminDashboardRemoteConfigEntry,
  AdminDashboardSnapshotResponse,
  AdminLockdownToggleRequest,
  AdminOperationResponse,
  ApiResult,
  LockdownStatusResponse,
} from "@/src/types";
import { invokeEdgeFunction, mapFunctionError, mapProblem } from "@/src/services/edge-function.service";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object";
}

function parseFiniteNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }

  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseAdminDashboardRemoteConfigEntry(payload: unknown): AdminDashboardRemoteConfigEntry | null {
  if (!isRecord(payload)) {
    return null;
  }

  const key = payload.key;
  const description = payload.description;
  const isPublic = payload.is_public;
  const version = parseFiniteNumber(payload.version);
  const updatedAt = payload.updated_at;
  const effectiveAt = payload.effective_at;
  const changedBy = payload.changed_by;

  if (
    typeof key !== "string" ||
    (description !== null && typeof description !== "string") ||
    typeof isPublic !== "boolean" ||
    version === null ||
    typeof updatedAt !== "string" ||
    typeof effectiveAt !== "string" ||
    (changedBy !== null && typeof changedBy !== "string")
  ) {
    return null;
  }

  return {
    key,
    value: payload.value,
    description,
    isPublic,
    version,
    updatedAt,
    effectiveAt,
    changedBy,
  };
}

function parseAdminDashboardAuditLogEntry(payload: unknown): AdminDashboardAuditLogEntry | null {
  if (!isRecord(payload)) {
    return null;
  }

  const id = payload.id;
  const actorUserId = payload.actor_user_id;
  const action = payload.action;
  const target = payload.target;
  const createdAt = payload.created_at;

  if (
    typeof id !== "string" ||
    typeof actorUserId !== "string" ||
    typeof action !== "string" ||
    typeof target !== "string" ||
    typeof createdAt !== "string"
  ) {
    return null;
  }

  return {
    id,
    actorUserId,
    action,
    target,
    details: payload.details,
    createdAt,
  };
}

function parseAdminDashboardLockdownState(payload: unknown): AdminDashboardLockdownState | null {
  if (!isRecord(payload)) {
    return null;
  }

  const id = parseFiniteNumber(payload.id);
  const isEnabled = payload.is_enabled;
  const reason = payload.reason;
  const updatedAt = payload.updated_at;
  const updatedBy = payload.updated_by;

  if (
    id === null ||
    typeof isEnabled !== "boolean" ||
    (reason !== null && typeof reason !== "string") ||
    typeof updatedAt !== "string" ||
    (updatedBy !== null && typeof updatedBy !== "string")
  ) {
    return null;
  }

  return {
    id,
    isEnabled,
    reason,
    updatedAt,
    updatedBy,
  };
}

function parseAdminDashboardSnapshot(payload: unknown): AdminDashboardSnapshotResponse | null {
  if (!isRecord(payload)) {
    return null;
  }

  const fetchedAt = payload.fetchedAt;
  if (typeof fetchedAt !== "string") {
    return null;
  }

  const remoteConfigPayload = payload.remoteConfig;
  if (!Array.isArray(remoteConfigPayload)) {
    return null;
  }
  const remoteConfig: AdminDashboardRemoteConfigEntry[] = [];
  for (const entry of remoteConfigPayload) {
    const parsedEntry = parseAdminDashboardRemoteConfigEntry(entry);
    if (!parsedEntry) {
      return null;
    }
    remoteConfig.push(parsedEntry);
  }

  const auditLogPayload = payload.auditLog;
  if (!Array.isArray(auditLogPayload)) {
    return null;
  }
  const auditLog: AdminDashboardAuditLogEntry[] = [];
  for (const entry of auditLogPayload) {
    const parsedEntry = parseAdminDashboardAuditLogEntry(entry);
    if (!parsedEntry) {
      return null;
    }
    auditLog.push(parsedEntry);
  }

  const lockdownPayload = payload.lockdown;
  if (lockdownPayload === undefined) {
    return null;
  }

  if (lockdownPayload === null) {
    return {
      fetchedAt,
      remoteConfig,
      auditLog,
      lockdown: null,
    };
  }

  const parsedLockdown = parseAdminDashboardLockdownState(lockdownPayload);
  if (!parsedLockdown) {
    return null;
  }

  return {
    fetchedAt,
    remoteConfig,
    auditLog,
    lockdown: parsedLockdown,
  };
}

export interface IAdminService {
  updateAdminConfig(request: AdminConfigUpdateRequest): Promise<ApiResult<AdminOperationResponse>>;
  invokeAdminConfigUpdate(request: AdminConfigUpdateRequest): Promise<ApiResult<AdminOperationResponse>>;
  getAdminConfig(): Promise<ApiResult<AdminConfigResponse>>;
  toggleLockdown(request: AdminLockdownToggleRequest): Promise<ApiResult<AdminOperationResponse>>;
  getLockdownStatus(): Promise<ApiResult<LockdownStatusResponse>>;
  getAdminAuditLogs(): Promise<ApiResult<AdminAuditLogsResponse>>;
  getAdminDashboardSnapshot(): Promise<ApiResult<AdminDashboardSnapshotResponse>>;
}

export class AdminService implements IAdminService {
  async updateAdminConfig(request: AdminConfigUpdateRequest): Promise<ApiResult<AdminOperationResponse>> {
    const { data, error } = await invokeEdgeFunction<AdminOperationResponse>("admin-config-update", {
      body: {
        key: request.key,
        value: request.value,
      },
    });

    if (error) {
      return {
        data: null,
        error: await mapFunctionError(error),
      };
    }

    if (!data) {
      return {
        data: null,
        error: mapProblem(
          500,
          "Admin config update unavailable",
          "The admin config endpoint returned no data.",
          "urn:parsecast:problems:admin-config-update-unavailable"
        ),
      };
    }

    return { data, error: null };
  }

  async invokeAdminConfigUpdate(request: AdminConfigUpdateRequest): Promise<ApiResult<AdminOperationResponse>> {
    return this.updateAdminConfig(request);
  }

  async getAdminConfig(): Promise<ApiResult<AdminConfigResponse>> {
    const snapshotResult = await this.getAdminDashboardSnapshot();
    if (snapshotResult.error) {
      return {
        data: null,
        error: snapshotResult.error,
      };
    }

    if (!snapshotResult.data) {
      return {
        data: null,
        error: mapProblem(
          500,
          "Admin config unavailable",
          "The admin dashboard snapshot endpoint returned no data.",
          "urn:parsecast:problems:admin-config-unavailable"
        ),
      };
    }

    return {
      data: {
        fetchedAt: snapshotResult.data.fetchedAt,
        config: snapshotResult.data.remoteConfig,
      },
      error: null,
    };
  }

  async toggleLockdown(request: AdminLockdownToggleRequest): Promise<ApiResult<AdminOperationResponse>> {
    const { data, error } = await invokeEdgeFunction<AdminOperationResponse>("admin-kill-switch-toggle", {
      body: {
        enabled: request.enabled,
        ...(request.reason ? { reason: request.reason } : {}),
      },
    });

    if (error) {
      return {
        data: null,
        error: await mapFunctionError(error),
      };
    }

    if (!data) {
      return {
        data: null,
        error: mapProblem(
          500,
          "Kill switch update unavailable",
          "The kill switch endpoint returned no data.",
          "urn:parsecast:problems:admin-kill-switch-toggle-unavailable"
        ),
      };
    }

    return { data, error: null };
  }

  async getLockdownStatus(): Promise<ApiResult<LockdownStatusResponse>> {
    const { data, error } = await invokeEdgeFunction<LockdownStatusResponse>("lockdown-status");

    if (error) {
      return {
        data: null,
        error: await mapFunctionError(error),
      };
    }

    if (!data) {
      return {
        data: null,
        error: mapProblem(
          500,
          "Lockdown status unavailable",
          "The lockdown status endpoint returned no data.",
          "urn:parsecast:problems:lockdown-status-unavailable"
        ),
      };
    }

    return { data, error: null };
  }

  async getAdminAuditLogs(): Promise<ApiResult<AdminAuditLogsResponse>> {
    const snapshotResult = await this.getAdminDashboardSnapshot();
    if (snapshotResult.error) {
      return {
        data: null,
        error: snapshotResult.error,
      };
    }

    if (!snapshotResult.data) {
      return {
        data: null,
        error: mapProblem(
          500,
          "Admin audit log unavailable",
          "The admin dashboard snapshot endpoint returned no data.",
          "urn:parsecast:problems:admin-audit-log-unavailable"
        ),
      };
    }

    return {
      data: {
        fetchedAt: snapshotResult.data.fetchedAt,
        logs: snapshotResult.data.auditLog,
      },
      error: null,
    };
  }

  async getAdminDashboardSnapshot(): Promise<ApiResult<AdminDashboardSnapshotResponse>> {
    const { data, error } = await invokeEdgeFunction<unknown>("admin-dashboard-snapshot");

    if (error) {
      return {
        data: null,
        error: await mapFunctionError(error),
      };
    }

    if (!data) {
      return {
        data: null,
        error: mapProblem(
          500,
          "Admin dashboard snapshot unavailable",
          "The admin dashboard snapshot endpoint returned no data.",
          "urn:parsecast:problems:admin-dashboard-snapshot-unavailable"
        ),
      };
    }

    const normalized = parseAdminDashboardSnapshot(data);
    if (!normalized) {
      return {
        data: null,
        error: mapProblem(
          500,
          "Admin dashboard snapshot invalid",
          "The admin dashboard snapshot endpoint returned an unexpected payload.",
          "urn:parsecast:problems:admin-dashboard-snapshot-invalid-response"
        ),
      };
    }

    return {
      data: normalized,
      error: null,
    };
  }
}

export const adminService = new AdminService();
