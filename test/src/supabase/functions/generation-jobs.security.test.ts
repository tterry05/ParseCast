import fs from "node:fs";
import path from "node:path";

function readGenerationJobsSource(): string {
  const modulePath = path.resolve(__dirname, "../../../../supabase/functions/generation-jobs/index.ts");
  return fs.readFileSync(modulePath, "utf8");
}

describe("supabase/functions/generation-jobs safeguards", () => {
  it("processes jobs asynchronously through EdgeRuntime.waitUntil", () => {
    const source = readGenerationJobsSource();

    expect(source).toContain("EdgeRuntime?: { waitUntil?: (promise: Promise<unknown>) => void }");
    expect(source).toContain("edgeRuntime.waitUntil(task);");
    expect(source).toContain("runInBackground(");
  });

  it("enforces dual-voice validation before queuing", () => {
    const source = readGenerationJobsSource();

    expect(source).toContain("podcastHostVoiceId and podcastGuestVoiceId are required for podcast mode.");
    expect(source).toContain("podcastHostVoiceId and podcastGuestVoiceId must be different.");
  });

  it("uses zod request schemas for submit/list validation", () => {
    const source = readGenerationJobsSource();

    expect(source).toContain('import { z } from "npm:zod@3.24.1";');
    expect(source).toContain("const generationJobsRequestSchema = z.object({");
    expect(source).toContain("generationJobsRequestSchema.safeParse(payloadUnknown)");
  });

  it("tracks queue lifecycle with pending and in_progress statuses", () => {
    const source = readGenerationJobsSource();

    expect(source).toContain("const GENERATION_JOB_STATUSES = [\"pending\", \"in_progress\", \"succeeded\", \"failed\"] as const;");
    expect(source).toContain(".eq(\"status\", \"pending\")");
    expect(source).toContain("status: \"in_progress\"");
  });

  it("hydrates reddit payload from canonical .json and routes generation through local handler", () => {
    const source = readGenerationJobsSource();

    expect(source).toContain("const redditJsonUrl = `${trimTrailingSlash(canonicalUrl)}.json?raw_json=1`;");
    expect(source).toContain("\"User-Agent\":");
    expect(source).toContain('import { handleGenerateAudioRequest } from "../generate-audio/index.ts";');
    expect(source).toContain("const internalGenerateAudioRequest = new Request(`${params.authContext.env.supabaseUrl}/functions/v1/generate-audio`");
    expect(source).toContain("await handleGenerateAudioRequest(internalGenerateAudioRequest);");
    expect(source).toContain("mode: runningJob.generation_mode");
    expect(source).toContain("podcastHostVoiceId: runningJob.podcast_host_voice_id ?? undefined");
    expect(source).toContain("podcastGuestVoiceId: runningJob.podcast_guest_voice_id ?? undefined");
  });

  it("rejects unresolved reddit share links with actionable submit-time detail", () => {
    const source = readGenerationJobsSource();

    expect(source).toContain("const REDDIT_SHARE_RESOLUTION_ERROR_DETAIL =");
    expect(source).toContain("normalized.isShareLink || looksLikeRedditShareToken(normalized.postId)");
    expect(source).toContain("throw new Error(REDDIT_SHARE_RESOLUTION_ERROR_DETAIL);");
    expect(source).toContain('detail: canonicalUrlErrorDetail ?? "Reddit URL could not be normalized.",');
  });
});
