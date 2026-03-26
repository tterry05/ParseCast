import { useCallback, useMemo, useState } from "react";

import { LibraryService } from "@/src/services";
import { useUserStore } from "@/src/store";

const libraryService = new LibraryService();

export interface SaveToLibraryState {
  isSaving: boolean;
  saveError: string | null;
  saveCurrentEpisode: (episodeId: string) => Promise<boolean>;
}

export function useSaveToLibrary(): SaveToLibraryState {
  const userId = useUserStore((state) => state.userId);
  const isAnonymous = useUserStore((state) => state.isAnonymous);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const saveCurrentEpisode = useCallback(
    async (episodeId: string) => {
      if (!userId || isAnonymous) {
        setSaveError("Sign in with email to save episodes and playlists.");
        return false;
      }

      setIsSaving(true);
      setSaveError(null);

      try {
        await libraryService.saveEpisode(userId, episodeId);
        return true;
      } catch (error) {
        setSaveError(error instanceof Error ? error.message : "Failed to save episode.");
        return false;
      } finally {
        setIsSaving(false);
      }
    },
    [isAnonymous, userId]
  );

  return useMemo(
    () => ({
      isSaving,
      saveError,
      saveCurrentEpisode,
    }),
    [isSaving, saveCurrentEpisode, saveError]
  );
}
