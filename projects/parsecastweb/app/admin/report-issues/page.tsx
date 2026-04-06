import { revalidatePath } from "next/cache";

import {
  hasReportIssueAdminConfig,
  listReportedIssues,
  updateReportedIssueStatus,
  type ReportedIssueRecord,
} from "../../../src/lib/report-issues";

async function updateIssueStatusAction(formData: FormData): Promise<void> {
  "use server";

  const issueId = formData.get("issueId");
  if (typeof issueId !== "string") {
    throw new Error("Missing issue identifier.");
  }

  const markDone = formData.get("markDone") === "true";
  await updateReportedIssueStatus(issueId, markDone ? "done" : "open");
  revalidatePath("/admin/report-issues");
}

function formatIssueTimestamp(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  return parsed.toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function renderIssueReporter(issue: ReportedIssueRecord): string {
  if (issue.reporterUserId) {
    return `user:${issue.reporterUserId}`;
  }

  if (issue.anonymousDeviceId) {
    return `anonymous:${issue.anonymousDeviceId.slice(0, 8)}`;
  }

  return issue.reporterIsAnonymous ? "anonymous:unknown" : "user:unknown";
}

export default async function ReportIssuesAdminPage() {
  if (!hasReportIssueAdminConfig()) {
    return (
      <>
        <h1 className="title">Admin · Reported Issues</h1>
        <p className="subtitle">
          Configure <code>NEXT_PUBLIC_SUPABASE_URL</code> and <code>SUPABASE_SERVICE_ROLE_KEY</code> to load reports.
        </p>
      </>
    );
  }

  let issues: ReportedIssueRecord[] = [];
  let loadError: string | null = null;

  try {
    issues = await listReportedIssues();
  } catch (error) {
    loadError = error instanceof Error ? error.message : "Unknown report issue load failure.";
  }

  return (
    <>
      <h1 className="title">Admin · Reported Issues</h1>
      <p className="subtitle">Review issues submitted from the mobile app and mark completed triage items as done.</p>

      {loadError ? <p className="reportIssuesError">{loadError}</p> : null}

      {!loadError && issues.length === 0 ? (
        <div className="reportIssuesEmpty">No issues have been reported yet.</div>
      ) : null}

      <section className="reportIssuesList" aria-label="Reported issues">
        {issues.map((issue) => (
          <article key={issue.id} className="reportIssueCard">
            <div className="reportIssueHeader">
              <div>
                <p className="reportIssueMeta">
                  <strong>ID:</strong> {issue.id}
                </p>
                <p className="reportIssueMeta">
                  <strong>Source:</strong> {issue.source} · <strong>Reporter:</strong> {renderIssueReporter(issue)}
                </p>
                <p className="reportIssueMeta">
                  <strong>Created:</strong> {formatIssueTimestamp(issue.createdAt)}
                  {issue.appPlatform ? ` · ${issue.appPlatform}` : ""}
                  {issue.appVersion ? ` · v${issue.appVersion}` : ""}
                </p>
              </div>
              <span className={issue.status === "done" ? "reportIssueStatusDone" : "reportIssueStatusOpen"}>
                {issue.status === "done" ? "Done" : "Open"}
              </span>
            </div>

            <pre className="reportIssueDetails">{issue.issueDetails}</pre>

            <form action={updateIssueStatusAction} className="reportIssueActionForm">
              <input type="hidden" name="issueId" value={issue.id} />
              <label className="reportIssueCheckboxLabel">
                <input
                  type="checkbox"
                  name="markDone"
                  value="true"
                  defaultChecked={issue.status === "done"}
                  aria-label={`Mark issue ${issue.id} done`}
                />
                Mark as done
              </label>
              <button type="submit" className="reportIssueSaveButton">
                Save
              </button>
            </form>
          </article>
        ))}
      </section>
    </>
  );
}
