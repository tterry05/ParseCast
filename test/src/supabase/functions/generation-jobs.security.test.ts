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

  it("enforces podcast unlock + dual-voice validation before queuing", () => {
    const source = readGenerationJobsSource();

    expect(source).toContain("podcastHostVoiceId and podcastGuestVoiceId are required for podcast mode.");
    expect(source).toContain("podcastHostVoiceId and podcastGuestVoiceId must be different.");
    expect(source).toContain("Podcast Mode requires ParseCast Pro or a recent rewarded ad unlock.");
    expect(source).toContain(".from(\"ad_reward_events\")");
    expect(source).toContain(".eq(\"placement\", \"podcast-mode-unlock\")");
  });

  it("hydrates reddit payload from canonical .json and invokes generate-audio", () => {
    const source = readGenerationJobsSource();

    expect(source).toContain("const redditJsonUrl = `${trimTrailingSlash(canonicalUrl)}.json?raw_json=1`;");
    expect(source).toContain("user-agent\": \"ParseCastEdge/1.0 (+https://www.parsecast.app)\"");
    expect(source).toContain("`${params.authContext.env.supabaseUrl}/functions/v1/generate-audio`");
    expect(source).toContain("mode: runningJob.generation_mode");
    expect(source).toContain("podcastHostVoiceId: runningJob.podcast_host_voice_id ?? undefined");
    expect(source).toContain("podcastGuestVoiceId: runningJob.podcast_guest_voice_id ?? undefined");
  });
});
