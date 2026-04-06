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

  it("enforces cache-reuse and voice-variant confirmation submit contract", () => {
    const source = readGenerationJobsSource();

    expect(source).toContain("confirmVoiceVariant: z.unknown().optional()");
    expect(source).toContain("outcome: \"cache_reused\"");
    expect(source).toContain("outcome: \"voice_variant_confirmation_required\"");
    expect(source).toContain("episodeMatchesRequestedGenerationVariant");
    expect(source).toContain("https://www.reddit.com/comments/${sourcePostId.toLowerCase()}/");
  });

  it("tracks queue lifecycle with pending and in_progress statuses", () => {
    const source = readGenerationJobsSource();

    expect(source).toContain("const GENERATION_JOB_STATUSES = [\"pending\", \"in_progress\", \"succeeded\", \"failed\"] as const;");
    expect(source).toContain('.eq("status", "pending")');
    expect(source).toContain('status: "in_progress"');
  });

  it("hydrates reddit payload from canonical .json and routes generation through shared engine", () => {
    const source = readGenerationJobsSource();

    expect(source).toContain("const redditJsonUrl = `${trimTrailingSlash(canonicalUrl)}.json?raw_json=1`;");
    expect(source).toContain('"User-Agent":');
    expect(source).toContain("GenerationEngine,");
    expect(source).toContain("const engineInput: GenerationEngineInput = {");
    expect(source).toContain("podcastHostVoiceId: params.job.podcast_host_voice_id");
    expect(source).toContain("podcastGuestVoiceId: params.job.podcast_guest_voice_id");
    expect(source).toContain("const generationEngine = new GenerationEngine<");
    expect(source).toContain("const result: GenerationEngineResult<");
    expect(source).not.toContain('import { handleGenerateAudioRequest } from "../generate-audio/index.ts";');
    expect(source).not.toContain("internalGenerateAudioRequest");
  });

  it("rejects unresolved reddit share links with actionable submit-time detail", () => {
    const source = readGenerationJobsSource();

    expect(source).toContain("const REDDIT_SHARE_RESOLUTION_ERROR_DETAIL =");
    expect(source).toContain("normalized.isShareLink || looksLikeRedditShareToken(normalized.postId)");
    expect(source).toContain("throw new Error(REDDIT_SHARE_RESOLUTION_ERROR_DETAIL);");
    expect(source).toContain('detail: canonicalUrlErrorDetail ?? "Reddit URL could not be normalized.",');
  });

  it("guards queue outcomes for entitlement denial and stage failure classification", () => {
    const source = readGenerationJobsSource();

    expect(source).toContain("const preflightCacheDecision = await getCacheDecision(input);");
    expect(source).toContain("if (preflightCacheDecision.cache === \"hit\")");
    expect(source).toContain("allowed: true,");
    expect(source).toContain('if (result.status === "entitlement_denied")');
    expect(source).toContain("throw new GenerationJobFailure(toEntitlementDeniedMessage");
    expect(source).toContain("function classifyGenerationJobFailure");
    expect(source).toContain("error instanceof GenerationEngineError");
    expect(source).toContain("await updateJobFailed({");
    expect(source).toContain("authContext: params.authContext,");
    expect(source).toContain("jobId: runningJob.id,");
    expect(source).toContain("message: classified.detail,");
    expect(source).toContain("retryable: classified.retryable,");
    expect(source).toContain("status: \"succeeded\"");
    expect(source).toContain("episode_id: execution.episodeId");
  });

  it("blocks NSFW generations with entitlement refund diagnostics", () => {
    const source = readGenerationJobsSource();

    expect(source).toContain("GeminiNsfwBlockedError");
    expect(source).toContain("refundConsumedEntitlement");
    expect(source).toContain("generation-job-content-policy-blocked");
    expect(source).toContain("NSFW content blocked by policy. ${refundDetail}");
    expect(source).toContain('? "Credit refunded."');
    expect(source).toContain("contains_swearing: transcriptSafetyAssessment.containsSwearing");
    expect(source).toContain("contains_nsfw: transcriptSafetyAssessment.isNsfw");
  });

  it("uses mode-agnostic entitlement credit cost", () => {
    const source = readGenerationJobsSource();

    expect(source).toContain("function resolveRequiredCredits(_generationMode: GenerationMode): 1 | 2 {");
    expect(source).toContain("  return 1;");
    expect(source).toContain("Premium access is required for this generation request.");
  });

  it("blocks NSFW content in async jobs and refunds consumed entitlements", () => {
    const source = readGenerationJobsSource();

    expect(source).toContain("GeminiNsfwBlockedError");
    expect(source).toContain("nsfw_allowed");
    expect(source).toContain("refundConsumedEntitlement");
    expect(source).toContain("generation-job-content-policy-blocked");
    expect(source).toContain("NSFW content blocked by policy.");
  });

  it("registers anonymous devices before inserting generation jobs", () => {
    const source = readGenerationJobsSource();

    expect(source).toContain("async function ensureAnonymousDeviceRegistration");
    expect(source).toContain('.from("anonymous_usage_counters")');
    expect(source).toContain("anonymous-device-registration-ready");
    expect(source).toContain("const anonymousDeviceRegistrationError = await ensureAnonymousDeviceRegistration({");
    expect(source).toContain("if (anonymousDeviceRegistrationError) {");
  });
});
