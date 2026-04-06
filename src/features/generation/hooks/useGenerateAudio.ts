import { useCallback, useMemo, useRef, useState } from "react";

import { audioService } from "@/src/services";
import { useAudioStore } from "@/src/store";
import type { GenerateAudioRequest, ProblemDetails } from "@/src/types";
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

export interface GenerationState {
  loading: boolean;
  problem: ProblemDetails | null;
  statusMessage: string;
  generate: (request: GenerateAudioRequest) => Promise<boolean>;
}

export function useGenerateAudio(): GenerationState {
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState<ProblemDetails | null>(null);
  const [statusMessage, setStatusMessage] = useState("Ready to queue your first episode.");
  const activeGenerateRequest = useRef<string | null>(null);
  const setStatus = useAudioStore((state) => state.setStatus);
  const setAudioError = useAudioStore((state) => state.setAudioError);

  const generate = useCallback(
    async (request: GenerateAudioRequest) => {
      const requestKey = `${request.mode ?? "narration"}:${request.voiceId}:${request.podcastHostVoiceId ?? "none"}:${request.podcastGuestVoiceId ?? "none"}:${request.redditUrl.trim().toLowerCase()}`;
      const inputLog = sanitizeUrlForLog(request.redditUrl);
      logger.info("generation.start", {
        requestId: request.requestId ?? null,
        voiceId: request.voiceId,
        mode: request.mode ?? "narration",
        podcastHostVoiceId: request.podcastHostVoiceId ?? null,
        podcastGuestVoiceId: request.podcastGuestVoiceId ?? null,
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
        return false;
      }

      activeGenerateRequest.current = requestKey;
      setLoading(true);
      setProblem(null);
      setStatus("loading");
      setAudioError(null);
      setStatusMessage("Submitting to the queue...");

      try {
        const mode = request.mode ?? "narration";
        const result = await audioService.submitGenerationJob({
          redditUrl: request.redditUrl,
          voiceId: request.voiceId,
          mode,
          ...(mode === "podcast"
            ? {
                podcastHostVoiceId: request.podcastHostVoiceId,
                podcastGuestVoiceId: request.podcastGuestVoiceId,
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
          return false;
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
        return true;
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
        return false;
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
