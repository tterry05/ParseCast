import { useCallback, useMemo, useRef, useState } from "react";

import { audioService } from "@/src/services";
import { useAudioStore } from "@/src/store";
import type {
  GenerateAudioRequest,
  GenerationJobCacheReusedResponse,
  GenerationJobCreateResponse,
  ProblemDetails,
} from "@/src/types";
import { createClientLogger } from "@/src/utils/client-logger";
import { presentGenerationProblem } from "@/src/utils/generation-error";

const logger = createClientLogger("generation-hook");

function sanitizeUrlForLog(url: string): { host: string | null; pathPreview: string | null } {
  const trimmed = url.trim();
  if (trimmed.length === 0) {
    return { host: null, pathPreview: null };
  }

  try {
    const parsed = new URL(trimmed);
    return {
      host: parsed.host,
      pathPreview: parsed.pathname.slice(0, 120),
    };
  } catch {
    return {
      host: null,
      pathPreview: trimmed.replace(/^https?:\/\//i, "").slice(0, 120),
    };
  }
}

function describeCacheReuseResponse(response: GenerationJobCacheReusedResponse): string {
  const detail = response.cacheHit?.detail?.trim();
  if (detail && detail.length > 0) {
    return detail;
  }

  return "This story already exists for the selected voice. No additional credit was used.";
}

export interface GenerationState {
  loading: boolean;
  problem: ProblemDetails | null;
  statusMessage: string;
  generate: (request: GenerateAudioRequest) => Promise<GenerateRequestResult>;
}

export interface GenerateRequestResult {
  outcome: GenerationJobCreateResponse["outcome"] | "error";
  response?: GenerationJobCreateResponse;
  problem?: ProblemDetails;
}

export function useGenerateAudio(): GenerationState {
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState<ProblemDetails | null>(null);
  const [statusMessage, setStatusMessage] = useState("Ready to queue your first episode.");
  const activeGenerateRequest = useRef<string | null>(null);
  const setStatus = useAudioStore((state) => state.setStatus);
  const setAudioError = useAudioStore((state) => state.setAudioError);

  const generate = useCallback(
    async (request: GenerateAudioRequest): Promise<GenerateRequestResult> => {
      const mode = request.mode ?? "narration";
      const podcastHostVoiceId = mode === "podcast" ? request.podcastHostVoiceId : undefined;
      const podcastGuestVoiceId = mode === "podcast" ? request.podcastGuestVoiceId : undefined;
      const requestKey = `${mode}:${request.voiceId}:${podcastHostVoiceId ?? "none"}:${podcastGuestVoiceId ?? "none"}:${request.confirmVoiceVariant === true ? "confirm" : "default"}:${request.redditUrl.trim().toLowerCase()}`;
      const inputLog = sanitizeUrlForLog(request.redditUrl);
      logger.info("generation.start", {
        requestId: request.requestId ?? null,
        voiceId: request.voiceId,
        mode,
        podcastHostVoiceId: podcastHostVoiceId ?? null,
        podcastGuestVoiceId: podcastGuestVoiceId ?? null,
        redditInputLength: request.redditUrl.trim().length,
        redditInputHost: inputLog.host,
        redditInputPathPreview: inputLog.pathPreview,
        hasInlineRedditPayload: Boolean(request.reddit),
      });
      if (activeGenerateRequest.current === requestKey) {
        logger.debug("generation.duplicate.request.ignored", {
          requestId: request.requestId ?? null,
          voiceId: request.voiceId,
        });
        setStatusMessage("Generation already in progress for this URL.");
        return {
          outcome: "error",
        };
      }

      activeGenerateRequest.current = requestKey;
      setLoading(true);
      setProblem(null);
      setStatus("loading");
      setAudioError(null);
      setStatusMessage("Submitting to the queue...");

      try {
        const result = await audioService.submitGenerationJob({
          redditUrl: request.redditUrl,
          voiceId: request.voiceId,
          mode,
          ...(mode === "podcast"
            ? {
                podcastHostVoiceId: request.podcastHostVoiceId!,
                podcastGuestVoiceId: request.podcastGuestVoiceId!,
              }
            : {}),
          ...(request.confirmVoiceVariant !== undefined
            ? {
                confirmVoiceVariant: request.confirmVoiceVariant,
              }
            : {}),
          triggerSource: "home",
          ...(request.requestId ? { requestId: request.requestId } : {}),
        });

        if (result.error) {
          const presentation = presentGenerationProblem(result.error);
          logger.warn("generation.result.error", {
            requestId: request.requestId ?? null,
            status: result.error.status,
            title: result.error.title,
            detail: result.error.detail ?? null,
            problemType: result.error.type,
            errorKind: presentation.kind,
          });
          setProblem(result.error);
          setAudioError(presentation.message);
          setStatus("error");
          setStatusMessage(presentation.title);
          return {
            outcome: "error",
            problem: result.error,
          };
        }

        if (result.data.outcome === "cache_reused") {
          logger.info("generation.job.cache-reused", {
            requestId: request.requestId ?? null,
            canonicalUrl: result.data.resolvedReddit.canonicalUrl,
            episodeId: result.data.episode.id,
            voiceId: result.data.episode.voiceId,
            refundApplied: result.data.cacheHit.refund.refunded,
            refundReason: result.data.cacheHit.refund.reason,
            libraryAddReason: result.data.cacheHit.libraryAdd.reason,
          });
          setProblem(null);
          setAudioError(null);
          setStatus("idle");
          setStatusMessage(describeCacheReuseResponse(result.data));
          return {
            outcome: result.data.outcome,
            response: result.data,
          };
        }

        if (result.data.outcome === "voice_variant_confirmation_required") {
          logger.info("generation.job.confirmation-required", {
            requestId: request.requestId ?? null,
            canonicalUrl: result.data.resolvedReddit.canonicalUrl,
            requestedVoiceId: result.data.requestedVoiceId,
            existingVoices: result.data.existingVoices,
          });
          setProblem(null);
          setAudioError(null);
          setStatus("idle");
          setStatusMessage("Confirm to generate a new voice variant for this story.");
          return {
            outcome: result.data.outcome,
            response: result.data,
          };
        }

        logger.info("generation.job.submit.success", {
          requestId: request.requestId ?? null,
          jobId: result.data.job.id,
          status: result.data.job.status,
          mode: result.data.job.generationMode,
          voiceId: result.data.job.requestedVoiceId,
        });
        logger.info("generation.job.pending", {
          requestId: request.requestId ?? null,
          jobId: result.data.job.id,
          mode: result.data.job.generationMode,
        });
        setStatus("idle");
        setStatusMessage("Submitted successfully. Track progress in Library.");
        return {
          outcome: result.data.outcome,
          response: result.data,
        };
      } catch (error) {
        logger.error("generation.result.exception", error, {
          requestId: request.requestId ?? null,
        });
        const problemDetail: ProblemDetails = {
          type: "urn:parsecast:problems:generate-unexpected-error",
          title: "Generate request failed",
          status: 500,
          detail: error instanceof Error ? error.message : "Unexpected generation error.",
        };
        const presentation = presentGenerationProblem(problemDetail);
        setProblem(problemDetail);
        setAudioError(presentation.message);
        setStatus("error");
        setStatusMessage(presentation.title);
        return {
          outcome: "error",
          problem: problemDetail,
        };
      } finally {
        activeGenerateRequest.current = null;
        setLoading(false);
      }
    },
    [setAudioError, setStatus]
  );

  return useMemo(
    () => ({
      loading,
      problem,
      statusMessage,
      generate,
    }),
    [generate, loading, problem, statusMessage]
  );
}
