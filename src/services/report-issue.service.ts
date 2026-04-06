import { Platform } from "react-native";

import { getAnonymousDeviceId } from "@/src/services/anonymous-device.service";
import { supabase } from "@/src/services/supabase";
import { createClientLogger } from "@/src/utils/client-logger";

const logger = createClientLogger("report-issue-service");

const MIN_ISSUE_DETAIL_LENGTH = 10;
const MAX_ISSUE_DETAIL_LENGTH = 4000;

export type ReportIssueSource = "settings" | "generation_error" | "unknown";

export interface SubmitIssueInput {
  issueDetails: string;
  source?: string;
  userId: string | null;
  isAnonymous: boolean;
  metadata?: Record<string, unknown>;
}

export interface SubmittedIssue {
  issueId: string;
  createdAt: string;
}

interface ReportIssueInsertPayload {
  reporter_user_id: string | null;
  reporter_is_anonymous: boolean;
  anonymous_device_id: string | null;
  source: ReportIssueSource;
  issue_details: string;
  status: "open";
  app_platform: string;
  metadata: Record<string, unknown>;
}

interface ReportIssueInsertResult {
  id: string;
  created_at: string;
}

function validateIssueDetails(issueDetails: string): string {
  const normalized = issueDetails.trim();
  if (normalized.length < MIN_ISSUE_DETAIL_LENGTH) {
    throw new Error("Please include at least 10 characters so we can investigate.");
  }

  if (normalized.length > MAX_ISSUE_DETAIL_LENGTH) {
    throw new Error("Issue details are too long. Please keep the report under 4000 characters.");
  }

  return normalized;
}

export function normalizeReportIssueSource(source: string | undefined): ReportIssueSource {
  if (source === "settings") {
    return "settings";
  }

  if (source === "generation_error") {
    return "generation_error";
  }

  return "unknown";
}

function toInsertedIssue(value: unknown): ReportIssueInsertResult | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const candidate = value as Partial<ReportIssueInsertResult>;
  if (typeof candidate.id !== "string" || typeof candidate.created_at !== "string") {
    return null;
  }

  return {
    id: candidate.id,
    created_at: candidate.created_at,
  };
}

export class ReportIssueService {
  async submitIssue(input: SubmitIssueInput): Promise<SubmittedIssue> {
    const issueDetails = validateIssueDetails(input.issueDetails);
    const source = normalizeReportIssueSource(input.source);
    logger.info("report-issue.submit.start", {
      source,
      isAnonymous: input.isAnonymous,
      hasUserId: Boolean(input.userId),
      issueLength: issueDetails.length,
    });

    let anonymousDeviceId: string | null = null;
    if (input.isAnonymous) {
      try {
        anonymousDeviceId = await getAnonymousDeviceId();
      } catch (error) {
        logger.warn("report-issue.device-id.unavailable", {
          source,
          error: error instanceof Error ? error.message : "Unknown device id error",
        });
      }
    }

    const payload: ReportIssueInsertPayload = {
      reporter_user_id: input.isAnonymous ? null : input.userId,
      reporter_is_anonymous: input.isAnonymous,
      anonymous_device_id: anonymousDeviceId,
      source,
      issue_details: issueDetails,
      status: "open",
      app_platform: Platform.OS,
      metadata: input.metadata ?? {},
    };

    const { data, error } = await supabase.from("reported_issues").insert(payload).select("id, created_at").single();
    if (error) {
      logger.error("report-issue.submit.failure", error, {
        source,
        isAnonymous: input.isAnonymous,
      });
      throw new Error("Couldn't submit your issue right now. Please try again.");
    }

    const insertedIssue = toInsertedIssue(data);
    if (!insertedIssue) {
      logger.warn("report-issue.submit.invalid-response", {
        source,
        hasData: Boolean(data),
      });
      throw new Error("Issue was submitted, but the response payload was invalid. Please try again.");
    }

    logger.info("report-issue.submit.success", {
      source,
      issueId: insertedIssue.id,
      isAnonymous: input.isAnonymous,
      hasMetadata: Boolean(input.metadata && Object.keys(input.metadata).length > 0),
    });

    return {
      issueId: insertedIssue.id,
      createdAt: insertedIssue.created_at,
    };
  }
}

export const reportIssueService = new ReportIssueService();
