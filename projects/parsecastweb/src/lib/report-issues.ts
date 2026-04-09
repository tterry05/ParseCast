/**
 * Report Issues module for ParseCastWeb
 * Handles parsing, validation, and transformation of reported issues
 */

/**
 * UUID v4 regex pattern for validation
 */
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Valid issue status values
 */
const VALID_STATUSES = ["open", "closed", "resolved"] as const;

/**
 * Database row type (snake_case)
 */
interface ReportedIssueDbRow {
  id: string;
  reporter_user_id?: string | null;
  reporter_is_anonymous: boolean;
  anonymous_device_id?: string | null;
  source: string;
  issue_details: string;
  status: string;
  app_platform?: string | null;
  app_version?: string | null;
  created_at: string;
  updated_at: string;
  resolved_at?: string | null;
}

/**
 * Parsed UI record type (camelCase)
 */
export interface ParsedReportedIssue {
  id: string;
  reporterUserId?: string | null;
  reporterIsAnonymous: boolean;
  anonymousDeviceId?: string | null;
  source: string;
  issueDetails: string;
  status: string;
  appPlatform?: string | null;
  appVersion?: string | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string | null;
}

/**
 * Validates and normalizes an issue ID (UUID)
 * @param id - The issue ID to validate (may have whitespace)
 * @returns Normalized UUID in lowercase
 * @throws Error if ID is not a valid UUID
 */
export function validateIssueId(id: string): string {
  const trimmed = id.trim().toLowerCase();

  if (!UUID_PATTERN.test(trimmed)) {
    throw new Error("Issue identifier is invalid.");
  }

  return trimmed;
}

/**
 * Parses a single reported issue row from DB format to UI format
 * @param row - Database row with snake_case field names
 * @returns Parsed issue with camelCase field names
 */
export function parseReportedIssueRow(
  row: ReportedIssueDbRow
): ParsedReportedIssue {
  return {
    id: row.id,
    reporterUserId: row.reporter_user_id ?? null,
    reporterIsAnonymous: row.reporter_is_anonymous,
    anonymousDeviceId: row.anonymous_device_id ?? null,
    source: row.source,
    issueDetails: row.issue_details,
    status: row.status,
    appPlatform: row.app_platform ?? null,
    appVersion: row.app_version ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    resolvedAt: row.resolved_at ?? null,
  };
}

/**
 * Parses multiple issue rows, filtering out invalid entries
 * @param rows - Array of database rows
 * @returns Array of valid parsed issues
 */
export function parseReportedIssueRows(
  rows: ReportedIssueDbRow[]
): ParsedReportedIssue[] {
  return rows
    .filter((row) => {
      // Validate issue ID is a valid UUID
      try {
        validateIssueId(row.id);
      } catch {
        return false;
      }

      // Validate status is in allowed list
      if (!VALID_STATUSES.includes(row.status as any)) {
        return false;
      }

      return true;
    })
    .map(parseReportedIssueRow);
}
