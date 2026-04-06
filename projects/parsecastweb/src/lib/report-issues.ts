import { createClient } from "@supabase/supabase-js";

export type ReportedIssueStatus = "open" | "done";

export interface ReportedIssueRecord {
  id: string;
  reporterUserId: string | null;
  reporterIsAnonymous: boolean;
  anonymousDeviceId: string | null;
  source: string;
  issueDetails: string;
  status: ReportedIssueStatus;
  appPlatform: string | null;
  appVersion: string | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
}

interface ReportedIssueRow {
  id: string;
  reporter_user_id: string | null;
  reporter_is_anonymous: boolean;
  anonymous_device_id: string | null;
  source: string;
  issue_details: string;
  status: ReportedIssueStatus;
  app_platform: string | null;
  app_version: string | null;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
}

const issueIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function resolveSupabaseUrl(): string {
  return (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim();
}

function resolveServiceRoleKey(): string {
  return (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
}

function isReportedIssueStatus(value: unknown): value is ReportedIssueStatus {
  return value === "open" || value === "done";
}

function hasPlainString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export function parseReportedIssueRow(value: unknown): ReportedIssueRecord | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const candidate = value as Partial<ReportedIssueRow>;
  if (
    !hasPlainString(candidate.id) ||
    typeof candidate.reporter_is_anonymous !== "boolean" ||
    !hasPlainString(candidate.source) ||
    !hasPlainString(candidate.issue_details) ||
    !isReportedIssueStatus(candidate.status) ||
    !hasPlainString(candidate.created_at) ||
    !hasPlainString(candidate.updated_at)
  ) {
    return null;
  }

  return {
    id: candidate.id,
    reporterUserId: typeof candidate.reporter_user_id === "string" ? candidate.reporter_user_id : null,
    reporterIsAnonymous: candidate.reporter_is_anonymous,
    anonymousDeviceId: typeof candidate.anonymous_device_id === "string" ? candidate.anonymous_device_id : null,
    source: candidate.source,
    issueDetails: candidate.issue_details,
    status: candidate.status,
    appPlatform: typeof candidate.app_platform === "string" ? candidate.app_platform : null,
    appVersion: typeof candidate.app_version === "string" ? candidate.app_version : null,
    createdAt: candidate.created_at,
    updatedAt: candidate.updated_at,
    resolvedAt: typeof candidate.resolved_at === "string" ? candidate.resolved_at : null,
  };
}

export function hasReportIssueAdminConfig(): boolean {
  return resolveSupabaseUrl().length > 0 && resolveServiceRoleKey().length > 0;
}

export function validateIssueId(issueId: string): string {
  const normalized = issueId.trim().toLowerCase();
  if (!issueIdPattern.test(normalized)) {
    throw new Error("Issue identifier is invalid.");
  }
  return normalized;
}

function createReportIssueAdminClient() {
  const supabaseUrl = resolveSupabaseUrl();
  const serviceRoleKey = resolveServiceRoleKey();

  if (supabaseUrl.length === 0 || serviceRoleKey.length === 0) {
    throw new Error("Admin issue dashboard is not configured. Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export async function listReportedIssues(limit = 200): Promise<ReportedIssueRecord[]> {
  const supabase = createReportIssueAdminClient();
  const { data, error } = await supabase
    .from("reported_issues")
    .select(
      "id, reporter_user_id, reporter_is_anonymous, anonymous_device_id, source, issue_details, status, app_platform, app_version, created_at, updated_at, resolved_at"
    )
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    throw new Error(error.message);
  }

  if (!data) {
    return [];
  }

  const parsedIssues: ReportedIssueRecord[] = [];
  for (const row of data) {
    const parsed = parseReportedIssueRow(row);
    if (parsed) {
      parsedIssues.push(parsed);
    }
  }

  return parsedIssues;
}

export async function updateReportedIssueStatus(issueId: string, status: ReportedIssueStatus): Promise<void> {
  const normalizedIssueId = validateIssueId(issueId);
  const supabase = createReportIssueAdminClient();
  const resolvedAt = status === "done" ? new Date().toISOString() : null;

  const { error } = await supabase
    .from("reported_issues")
    .update({
      status,
      resolved_at: resolvedAt,
    })
    .eq("id", normalizedIssueId);

  if (error) {
    throw new Error(error.message);
  }
}
