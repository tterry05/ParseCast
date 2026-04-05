import { useCallback, useMemo, useState } from "react";

import { audioService, LibraryService } from "@/src/services";
import { useUserStore } from "@/src/store";
import type { Episode, GenerationJobListItem } from "@/src/types";

const libraryService = new LibraryService();
const PENDING_GENERATION_STATUSES: ReadonlyArray<GenerationJobListItem["status"]> = ["pending", "in_progress"];

export interface LibraryState {
  loading: boolean;
  episodes: Episode[];
  pendingGenerations: GenerationJobListItem[];
  errorMessage: string | null;
  refresh: () => Promise<void>;
  removeEpisode: (episodeId: string) => Promise<void>;
}

export function useLibrary(): LibraryState {
  const userId = useUserStore((state) => state.userId);
  const isAnonymous = useUserStore((state) => state.isAnonymous);
  const [loading, setLoading] = useState(false);
  const [episodes, setEpisodes] = useState<Episode[]>([]);
  const [pendingGenerations, setPendingGenerations] = useState<GenerationJobListItem[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!userId || isAnonymous) {
      setEpisodes([]);
      setPendingGenerations([]);
      setErrorMessage(null);
      return;
    }

    setLoading(true);
    setErrorMessage(null);
    try {
      const [nextEpisodes, pendingJobsResult] = await Promise.all([
        libraryService.listSavedEpisodes(userId),
        audioService.listGenerationJobs({
          statuses: [...PENDING_GENERATION_STATUSES],
          limit: 20,
        }),
      ]);
      setEpisodes(nextEpisodes);

      if (pendingJobsResult.error || !pendingJobsResult.data) {
        setPendingGenerations([]);
        setErrorMessage(
          pendingJobsResult.error?.detail ??
            pendingJobsResult.error?.title ??
            "Generation queue unavailable."
        );
        return;
      }

      setPendingGenerations(
        pendingJobsResult.data.jobs.filter((job) => PENDING_GENERATION_STATUSES.includes(job.status))
      );
    } catch (error) {
      setPendingGenerations([]);
      setErrorMessage(error instanceof Error ? error.message : "Failed to load library.");
    } finally {
      setLoading(false);
    }
  }, [isAnonymous, userId]);

  const removeEpisode = useCallback(
    async (episodeId: string) => {
      if (!userId || isAnonymous) {
        setErrorMessage("Sign in with email to remove saved episodes.");
        return;
      }

      setLoading(true);
      setErrorMessage(null);
      try {
        await libraryService.removeEpisode(userId, episodeId);
        setEpisodes((current) => current.filter((episode) => episode.id !== episodeId));
      } catch (error) {
        setErrorMessage(error instanceof Error ? error.message : "Failed to remove saved episode.");
      } finally {
        setLoading(false);
      }
    },
    [isAnonymous, userId]
  );

  return useMemo(
    () => ({
      loading,
      episodes,
      pendingGenerations,
      errorMessage,
      refresh,
      removeEpisode,
    }),
    [episodes, errorMessage, loading, pendingGenerations, refresh, removeEpisode]
  );
}
