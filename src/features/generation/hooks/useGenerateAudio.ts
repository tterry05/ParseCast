import { useCallback, useMemo, useRef, useState } from "react";

import { AudioService } from "@/src/services";
import { useAudioStore, useUserStore } from "@/src/store";
import type { GenerateAudioRequest, ProblemDetails } from "@/src/types";
import { createClientLogger } from "@/src/utils/client-logger";
import { canonicalizeAndHashRedditUrl } from "@/src/utils";

const audioService = new AudioService();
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
  const [statusMessage, setStatusMessage] = useState("Ready to generate your first episode.");
  const activeGenerateRequest = useRef<string | null>(null);
  const setStatus = useAudioStore((state) => state.setStatus);
  const setCurrentEpisode = useAudioStore((state) => state.setCurrentEpisode);
  const setAudioError = useAudioStore((state) => state.setAudioError);
  const incrementInterstitialCounter = useUserStore((state) => state.incrementInterstitialCounter);
  const profile = useUserStore((state) => state.profile);
  const setProfile = useUserStore((state) => state.setProfile);

  const generate = useCallback(
    async (request: GenerateAudioRequest) => {
      const requestKey = `${request.voiceId}:${request.redditUrl.trim().toLowerCase()}`;
      const inputLog = sanitizeUrlForLog(request.redditUrl);
      logger.info("generation.start", {
        requestId: request.requestId ?? null,
        voiceId: request.voiceId,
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
      setStatusMessage("Connecting to Reddit...");

      try {
        const result = await audioService.generateAudio(request);

        if (result.error) {
          logger.warn("generation.result.error", {
            requestId: request.requestId ?? null,
            status: result.error.status,
            title: result.error.title,
            detail: result.error.detail ?? null,
            problemType: result.error.type,
          });
          setProblem(result.error);
          setAudioError(result.error.detail ?? result.error.title);
          setStatus("error");
          setStatusMessage(result.error.title);
          return false;
        }

        logger.info("generation.result.success", {
          requestId: request.requestId ?? null,
          episodeId: result.data.episode.id,
          cache: result.data.cache,
          voiceId: result.data.episode.voiceId,
          durationSeconds: result.data.episode.durationSeconds ?? null,
          audioMimeType: result.data.episode.audioMimeType,
        });
        setStatusMessage("Finalizing your episode...");

        let resolvedCanonicalUrl = result.data.resolvedReddit?.canonicalUrl;
        let resolvedRedditUrlHash = result.data.resolvedReddit?.redditUrlHash;
        if (!resolvedCanonicalUrl || !resolvedRedditUrlHash) {
          logger.debug("generation.result.fallback.canonicalize", {
            requestId: request.requestId ?? null,
            hadResolvedCanonicalUrl: Boolean(resolvedCanonicalUrl),
            hadResolvedRedditUrlHash: Boolean(resolvedRedditUrlHash),
          });
          const fallbackCanonicalized = await canonicalizeAndHashRedditUrl(request.redditUrl);
          resolvedCanonicalUrl = fallbackCanonicalized.normalized.canonicalUrl;
          resolvedRedditUrlHash = fallbackCanonicalized.hash.value;
        }

        const audioUrlLog = sanitizeUrlForLog(result.data.episode.audioUrl);
        logger.info("generation.current-episode.payload", {
          requestId: request.requestId ?? null,
          episodeId: result.data.episode.id,
          hasEpisodeId: Boolean(result.data.episode.id),
          hasAudioUrl: Boolean(result.data.episode.audioUrl.trim().length > 0),
          audioUrlHost: audioUrlLog.host,
          audioUrlPathPreview: audioUrlLog.pathPreview,
          resolvedCanonicalUrlPresent: Boolean(resolvedCanonicalUrl),
          resolvedRedditUrlHashPresent: Boolean(resolvedRedditUrlHash),
        });
        setCurrentEpisode({
          id: result.data.episode.id,
          redditUrl: resolvedCanonicalUrl,
          redditUrlHash: resolvedRedditUrlHash,
          subreddit: result.data.episode.subreddit,
          title: result.data.episode.title,
          sourcePostId: null,
          sourceAuthor: null,
          audioUrl: result.data.episode.audioUrl,
          audioMimeType: result.data.episode.audioMimeType,
          durationSeconds: result.data.episode.durationSeconds,
          voiceId: result.data.episode.voiceId,
          generationModel: result.data.episode.generationModel,
          generationPromptVersion: result.data.episode.generationPromptVersion,
          createdAt: result.data.episode.createdAt,
        });
        setStatus("paused");
        incrementInterstitialCounter();
        if (result.data.usage && profile) {
          setProfile({
            ...profile,
            dailyCharsUsed: result.data.usage.charsUsedToday,
            dailyCharLimit: result.data.usage.baseCharLimit,
            adRewardChars: result.data.usage.adRewardChars,
            lastResetAt: result.data.usage.resetAt,
            quota: {
              charsUsedToday: result.data.usage.charsUsedToday,
              baseCharLimit: result.data.usage.baseCharLimit,
              adRewardChars: result.data.usage.adRewardChars,
              totalBudgetChars: result.data.usage.totalBudgetChars,
              remainingChars: result.data.usage.remainingChars,
              resetAt: result.data.usage.resetAt,
            },
          });
        }
        const cachePolicyMessage =
          result.data.cachePolicy?.voiceOverriddenByCache &&
          result.data.cachePolicy.requestedVoiceId !== result.data.cachePolicy.selectedVoiceId
            ? ` Requested voice ${result.data.cachePolicy.requestedVoiceId} was overridden by cache (${result.data.cachePolicy.selectedVoiceId}).`
            : "";
        logger.info("generation.ready", {
          requestId: request.requestId ?? null,
          episodeId: result.data.episode.id,
          cache: result.data.cache,
          cachePolicyVoiceOverride: result.data.cachePolicy?.voiceOverriddenByCache ?? false,
        });
        setStatusMessage(`Episode ready (${result.data.cache.toUpperCase()} cache).${cachePolicyMessage}`);
        return true;
      } catch (error) {
        logger.error("generation.result.exception", error, {
          requestId: request.requestId ?? null,
        });
        setProblem({
          type: "urn:parsecast:problems:generate-unexpected-error",
          title: "Generate request failed",
          status: 500,
          detail: error instanceof Error ? error.message : "Unexpected generation error.",
        });
        setAudioError(error instanceof Error ? error.message : "Unexpected generation error.");
        setStatus("error");
        setStatusMessage("Generate request failed");
        return false;
      } finally {
        activeGenerateRequest.current = null;
        setLoading(false);
      }
    },
    [incrementInterstitialCounter, profile, setAudioError, setCurrentEpisode, setProfile, setStatus]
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
