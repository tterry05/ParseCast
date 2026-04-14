import { Platform } from "react-native";

import { getAnonymousDeviceId } from "@/src/services/anonymous-device.service";
import { supabase } from "@/src/services/supabase";
import { createClientLogger } from "@/src/utils/client-logger";

const logger = createClientLogger("report-issue-service");

const MIN_ISSUE_DETAIL_LENGTH = 10;
const MAX_ISSUE_DETAIL_LENGTH = 4000;

export type ReportIssueSource = "settings" | "generation_error" | "nav" | "unknown";

export interface SubmitIssueInput {
  issueDetails: string;
  source?: string;
  userId: string | null;
  isAnonymous: boolean;
  metadata?: Record<string, unknown>;
}

export interface SubmittedIssue {
  issueId: string | null;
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

interface SessionUserIdentity {
  id: string;
  app_metadata?: {
    provider?: string;
  };
  is_anonymous?: boolean;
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

  if (source === "nav") {
    return "nav";
  }

  return "unknown";
}

function resolveReporterIdentity(sessionUser: SessionUserIdentity | null): {
  reporterUserId: string | null;
  reportAsAnonymous: boolean;
} {
  if (!sessionUser) {
    return {
      reporterUserId: null,
      reportAsAnonymous: true,
    };
  }

  const provider = sessionUser.app_metadata?.provider;
  const isAnonymousSession = provider === "anonymous" || sessionUser.is_anonymous === true;
  if (isAnonymousSession) {
    return {
      reporterUserId: null,
      reportAsAnonymous: true,
    };
  }

  return {
    reporterUserId: sessionUser.id,
    reportAsAnonymous: false,
  };
}

export class ReportIssueService {
  async submitIssue(input: SubmitIssueInput): Promise<SubmittedIssue> {
    const issueDetails = validateIssueDetails(input.issueDetails);
    const source = normalizeReportIssueSource(input.source);
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) {
      logger.info("report-issue.identity.session-unavailable", {
        source,
        error: sessionError.message,
        });
    }

    const sessionUser = (sessionData.session?.user as SessionUserIdentity | undefined) ?? null;
    const { reporterUserId, reportAsAnonymous } = resolveReporterIdentity(sessionUser);
    if (reportAsAnonymous !== input.isAnonymous) {
      logger.info("report-issue.identity.normalized", {
        source,
        inputIsAnonymous: input.isAnonymous,
        hasInputUserId: Boolean(input.userId),
        hasSessionUserId: sessionUser !== null,
        sessionProvider: sessionUser?.app_metadata?.provider ?? null,
        sessionIsAnonymous: sessionUser?.is_anonymous ?? null,
      });
    }
    logger.info("report-issue.submit.start", {
      source,
      isAnonymous: reportAsAnonymous,
      hasUserId: reporterUserId !== null,
      issueLength: issueDetails.length,
    });

    let anonymousDeviceId: string | null = null;
    if (reportAsAnonymous) {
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
      reporter_user_id: reporterUserId,
      reporter_is_anonymous: reportAsAnonymous,
      anonymous_device_id: anonymousDeviceId,
      source,
      issue_details: issueDetails,
      status: "open",
      app_platform: Platform.OS,
      metadata: input.metadata ?? {},
    };

    const submittedAt = new Date().toISOString();
    const { error } = await supabase.from("reported_issues").insert(payload);
    if (error) {
      logger.info("report-issue.submit.failure", {
        source,
        isAnonymous: reportAsAnonymous,
        error,
      });
      throw new Error("Couldn't submit your issue right now. Please try again.");
    }

    logger.info("report-issue.submit.success", {
      source,
      submittedAt,
      isAnonymous: reportAsAnonymous,
      hasMetadata: Boolean(input.metadata && Object.keys(input.metadata).length > 0),
    });

    return {
      issueId: null,
      createdAt: submittedAt,
    };
  }
}

export const reportIssueService = new ReportIssueService();
