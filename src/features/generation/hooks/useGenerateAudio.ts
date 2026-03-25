import { useCallback, useMemo, useState } from "react";

import { AudioService } from "@/src/services";
import { useAudioStore, useUserStore } from "@/src/store";
import type { GenerateAudioRequest, ProblemDetails } from "@/src/types";
import { canonicalizeAndHashRedditUrl } from "@/src/utils";

const audioService = new AudioService();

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
  const setStatus = useAudioStore((state) => state.setStatus);
  const setCurrentEpisode = useAudioStore((state) => state.setCurrentEpisode);
  const setAudioError = useAudioStore((state) => state.setAudioError);
  const incrementInterstitialCounter = useUserStore((state) => state.incrementInterstitialCounter);
  const profile = useUserStore((state) => state.profile);
  const setProfile = useUserStore((state) => state.setProfile);

  const generate = useCallback(
    async (request: GenerateAudioRequest) => {
      setLoading(true);
      setProblem(null);
      setStatus("loading");
      setAudioError(null);
      setStatusMessage("Generating audio...");

      const result = await audioService.generateAudio(request);

      if (result.error) {
        setProblem(result.error);
        setAudioError(result.error.detail ?? result.error.title);
        setStatus("error");
        setStatusMessage(result.error.title);
        setLoading(false);
        return false;
      }

      let canonicalized;
      try {
        canonicalized = await canonicalizeAndHashRedditUrl(request.redditUrl);
      } catch (error) {
        setProblem({
          type: "https://postcast.app/problems/invalid-url",
          title: "Invalid reddit URL",
          status: 400,
          detail: error instanceof Error ? error.message : "Could not normalize reddit URL.",
        });
        setStatus("error");
        setLoading(false);
        return false;
      }

      setCurrentEpisode({
        id: result.data.episode.id,
        redditUrl: canonicalized.normalized.canonicalUrl,
        redditUrlHash: canonicalized.hash.value,
        subreddit: result.data.episode.subreddit,
        title: result.data.episode.title,
        sourcePostId: null,
        sourceAuthor: null,
        audioUrl: result.data.episode.audioUrl,
        audioMimeType: "audio/wav",
        durationSeconds: result.data.episode.durationSeconds,
        voiceId: result.data.episode.voiceId,
        generationModel: result.data.episode.generationModel,
        generationPromptVersion: "v1",
        createdAt: result.data.episode.createdAt,
      });
      setStatus("paused");
      incrementInterstitialCounter();
      if (result.data.usage && profile) {
        setProfile({
          ...profile,
          dailyCount: result.data.usage.usedToday,
          dailyLimit: result.data.usage.dailyLimit,
          lastResetAt: result.data.usage.resetAt,
          quota: {
            usedToday: result.data.usage.usedToday,
            dailyLimit: result.data.usage.dailyLimit,
            remaining: result.data.usage.remaining,
            resetAt: result.data.usage.resetAt,
          },
        });
      }
      const cachePolicyMessage =
        result.data.cachePolicy?.voiceOverriddenByCache &&
        result.data.cachePolicy.requestedVoiceId !== result.data.cachePolicy.selectedVoiceId
          ? ` Requested voice ${result.data.cachePolicy.requestedVoiceId} was overridden by cache (${result.data.cachePolicy.selectedVoiceId}).`
          : "";
      setStatusMessage(`Episode ready (${result.data.cache.toUpperCase()} cache).${cachePolicyMessage}`);
      setLoading(false);
      return true;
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
