import { revalidatePath } from "next/cache";

import {
  getSafetyRulesSnapshot,
  hasSafetyRulesAdminConfig,
  updateSafetyRules,
} from "../../../src/lib/safety-rules";

async function updateSafetyRulesAction(formData: FormData): Promise<void> {
  "use server";

  const blockNsfw = formData.get("blockNsfw") === "true";
  const minimumTextLengthInput = formData.get("minimumTextLength");
  const minimumTextLength =
    typeof minimumTextLengthInput === "string" && minimumTextLengthInput.trim().length > 0
      ? Number.parseInt(minimumTextLengthInput.trim(), 10)
      : 0;

  await updateSafetyRules({
    nsfwAllowed: !blockNsfw,
    minimumTextLength: Number.isFinite(minimumTextLength) ? Math.max(0, minimumTextLength) : 0,
  });

  revalidatePath("/admin/safety-rules");
}

function formatTimestamp(value: string | null): string {
  if (!value) {
    return "never";
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }

  return parsed.toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export default async function SafetyRulesAdminPage() {
  if (!hasSafetyRulesAdminConfig()) {
    return (
      <>
        <h1 className="title">Admin · Safety Rules</h1>
        <p className="subtitle">
          Configure <code>NEXT_PUBLIC_SUPABASE_URL</code> and <code>SUPABASE_SERVICE_ROLE_KEY</code> to manage safety rules.
        </p>
      </>
    );
  }

  let snapshot = {
    nsfwAllowed: false,
    minimumTextLength: 0,
    nsfwAllowedVersion: 0,
    minimumTextLengthVersion: 0,
    updatedAt: null as string | null,
  };
  let loadError: string | null = null;

  try {
    snapshot = await getSafetyRulesSnapshot();
  } catch (error) {
    loadError = error instanceof Error ? error.message : "Unknown safety rules load failure.";
  }

  const blockNsfw = !snapshot.nsfwAllowed;

  return (
    <>
      <h1 className="title">Admin · Safety Rules</h1>
      <p className="subtitle">Control NSFW generation policy and minimum text thresholds used by ParseCast backend safety checks.</p>

      {loadError ? <p className="reportIssuesError">{loadError}</p> : null}

      {!loadError ? (
        <section className="safetyRulesCard" aria-label="Safety policy controls">
          <div className="safetyRulesStatus">
            <p className="reportIssueMeta">
              <strong>NSFW policy:</strong> {blockNsfw ? "Blocked" : "Allowed"} · v{snapshot.nsfwAllowedVersion}
            </p>
            <p className="reportIssueMeta">
              <strong>Minimum text length:</strong> {snapshot.minimumTextLength} · v{snapshot.minimumTextLengthVersion}
            </p>
            <p className="reportIssueMeta">
              <strong>Last updated:</strong> {formatTimestamp(snapshot.updatedAt)}
            </p>
          </div>

          <form action={updateSafetyRulesAction} className="safetyRulesForm">
            <label className="reportIssueCheckboxLabel">
              <input type="checkbox" name="blockNsfw" value="true" defaultChecked={blockNsfw} />
              Block NSFW generation content
            </label>

            <label className="safetyRulesFieldLabel">
              Minimum text length
              <input
                className="safetyRulesNumberInput"
                type="number"
                min={0}
                step={1}
                name="minimumTextLength"
                defaultValue={snapshot.minimumTextLength}
              />
            </label>

            <button type="submit" className="reportIssueSaveButton">
              Save safety rules
            </button>
          </form>
        </section>
      ) : null}
    </>
  );
}
