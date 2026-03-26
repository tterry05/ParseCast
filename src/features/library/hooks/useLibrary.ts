import { useCallback, useMemo, useState } from "react";

import { LibraryService } from "@/src/services";
import { useUserStore } from "@/src/store";
import type { Episode } from "@/src/types";

const libraryService = new LibraryService();

export interface LibraryState {
  loading: boolean;
  episodes: Episode[];
  errorMessage: string | null;
  refresh: () => Promise<void>;
  removeEpisode: (episodeId: string) => Promise<void>;
}

export function useLibrary(): LibraryState {
  const userId = useUserStore((state) => state.userId);
  const isAnonymous = useUserStore((state) => state.isAnonymous);
  const [loading, setLoading] = useState(false);
  const [episodes, setEpisodes] = useState<Episode[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!userId || isAnonymous) {
      setEpisodes([]);
      setErrorMessage(null);
      return;
    }

    setLoading(true);
    setErrorMessage(null);
    try {
      const nextEpisodes = await libraryService.listSavedEpisodes(userId);
      setEpisodes(nextEpisodes);
    } catch (error) {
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
      errorMessage,
      refresh,
      removeEpisode,
    }),
    [episodes, errorMessage, loading, refresh, removeEpisode]
  );
}
