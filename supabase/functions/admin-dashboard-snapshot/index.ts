import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { buildConfigEntries, readConfigSnapshot } from "../_shared/config.ts";
import { requireAdminContext } from "../_shared/auth.ts";
import { initSentry, serveWithSentry } from "../_shared/sentry.ts";
import { handleCors, json, problem } from "../_shared/http.ts";

interface AdminAuditLogRow {
  id: string;
  actor_user_id: string;
  action: string;
  target: string;
  details: unknown;
  created_at: string;
}

interface AdminLockdownRow {
  id: number;
  is_enabled: boolean;
  reason: string | null;
  updated_at: string;
  updated_by: string | null;
}

interface ReportedIssueRow {
  id: string;
  source: string;
  issue_details: string;
  status: string;
  metadata: unknown;
  created_at: string;
}

interface ReportedIssueSnapshotRow extends ReportedIssueRow {
  reason: string;
}

initSentry();

serveWithSentry("admin-dashboard-snapshot", async (request) => {
  const corsResponse = handleCors(request);
  if (corsResponse) {
    return corsResponse;
  }

  const requestId = crypto.randomUUID();
  if (request.method !== "GET" && request.method !== "POST") {
    return problem({
      type: "urn:parsecast:problems:method-not-allowed",
      title: "Method Not Allowed",
      status: 405,
      detail: "Use GET or POST for this endpoint.",
      instance: `urn:parsecast:req:${requestId}`,
    }, request);
  }

  const context = await requireAdminContext(request, requestId);
  if (context instanceof Response) {
    return context;
  }

  const [configSnapshot, auditLogResult, reportedIssuesResult, ownerRoleResult] = await Promise.all([
    readConfigSnapshot(context.serviceClient),
    context.serviceClient
      .from("admin_audit_log")
      .select("id, actor_user_id, action, target, details, created_at")
      .order("created_at", { ascending: false })
      .limit(50)
      .returns<Array<AdminAuditLogRow>>(),
    context.serviceClient
      .from("reported_issues")
      .select("id, source, issue_details, status, metadata, created_at")
      .order("created_at", { ascending: false })
      .limit(100)
      .returns<Array<ReportedIssueRow>>(),
    context.authClient.rpc("is_owner_user").returns<boolean>(),
  ]);

  if (configSnapshot.error) {
    return problem({
      type: "urn:parsecast:problems:admin-dashboard-snapshot-failed",
      title: "Admin dashboard snapshot failed",
      status: 500,
      detail: `Could not load app config: ${configSnapshot.error}`,
      instance: `urn:parsecast:req:${requestId}`,
    }, request);
  }

  if (auditLogResult.error) {
    return problem({
      type: "urn:parsecast:problems:admin-dashboard-snapshot-failed",
      title: "Admin dashboard snapshot failed",
      status: 500,
      detail: `Could not load audit log: ${auditLogResult.error.message}`,
      instance: `urn:parsecast:req:${requestId}`,
    }, request);
  }

  if (reportedIssuesResult.error) {
    return problem({
      type: "urn:parsecast:problems:admin-dashboard-snapshot-failed",
      title: "Admin dashboard snapshot failed",
      status: 500,
      detail: `Could not load reported issues: ${reportedIssuesResult.error.message}`,
      instance: `urn:parsecast:req:${requestId}`,
    }, request);
  }

  if (ownerRoleResult.error) {
    return problem({
      type: "urn:parsecast:problems:admin-dashboard-snapshot-failed",
      title: "Admin dashboard snapshot failed",
      status: 500,
      detail: `Could not evaluate owner role: ${ownerRoleResult.error.message}`,
      instance: `urn:parsecast:req:${requestId}`,
    }, request);
  }

  let lockdown: AdminLockdownRow | null = null;
  if (ownerRoleResult.data === true) {
    const lockdownResult = await context.serviceClient
      .from("admin_lockdown")
      .select("id, is_enabled, reason, updated_at, updated_by")
      .eq("id", 1)
      .limit(1)
      .maybeSingle<AdminLockdownRow>();

    if (lockdownResult.error) {
      return problem({
        type: "urn:parsecast:problems:admin-dashboard-snapshot-failed",
        title: "Admin dashboard snapshot failed",
        status: 500,
        detail: `Could not load kill switch status: ${lockdownResult.error.message}`,
        instance: `urn:parsecast:req:${requestId}`,
      }, request);
    }

    lockdown = lockdownResult.data ?? null;
  }

  const remoteConfig = configSnapshot.row
    ? buildConfigEntries(configSnapshot.row).map((entry) => ({
        key: entry.key,
        value: entry.value,
        description: null,
        is_public: false,
        version: configSnapshot.row.version,
        updated_at: configSnapshot.row.updated_at,
        effective_at: configSnapshot.row.updated_at,
        changed_by: configSnapshot.row.updated_by,
      }))
    : [];

  return json(
    {
      fetchedAt: new Date().toISOString(),
      remoteConfig,
      auditLog: auditLogResult.data ?? [],
      reportedIssues: (reportedIssuesResult.data ?? []).map<ReportedIssueSnapshotRow>((issue) => ({
        ...issue,
        reason: issue.issue_details,
      })),
      lockdown,
    },
    200,
    {
      "x-parsecast-request-id": requestId,
    }
  );
});

