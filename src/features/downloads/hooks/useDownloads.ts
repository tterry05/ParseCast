import { useEffect, useState, useCallback } from "react";
import { downloadService } from "@/src/services/downloads";
import type { DownloadedEpisode, DownloadProgress, StorageQuota } from "@/src/types/downloads";
import type { Episode } from "@/src/types/episode";

export interface UseDownloadsState {
  downloads: DownloadedEpisode[];
  inProgress: Record<string, DownloadProgress>;
  storageQuota: StorageQuota | null;
  isDownloaded: (episodeId: string) => boolean;
  getProgress: (episodeId: string) => DownloadProgress | null;
  downloadEpisode: (episode: Episode) => Promise<void>;
  deleteDownload: (episodeId: string) => Promise<void>;
  refreshQuota: () => Promise<void>;
  loading: boolean;
  error: string | null;
}

export function useDownloads(): UseDownloadsState {
  const [downloads, setDownloads] = useState<DownloadedEpisode[]>([]);
  const [inProgress, setInProgress] = useState<Record<string, DownloadProgress>>({});
  const [storageQuota, setStorageQuota] = useState<StorageQuota | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = downloadService.subscribe((state) => {
      setDownloads(Object.values(state.downloads));
      setInProgress(state.inProgress);
    });

    downloadService.loadDownloadedEpisodes().catch(console.error);
    
    return unsubscribe;
  }, []);

  useEffect(() => {
    refreshQuota();
  }, []);

  const refreshQuota = useCallback(async () => {
    try {
      const quota = await downloadService.getStorageQuota();
      setStorageQuota(quota);
    } catch (err) {
      console.error("Failed to refresh quota:", err);
    }
  }, []);

  const isDownloaded = useCallback(
    (episodeId: string) => {
      return downloadService.isDownloaded(episodeId);
    },
    [downloads]
  );

  const getProgress = useCallback(
    (episodeId: string) => {
      return downloadService.getProgress(episodeId);
    },
    [inProgress]
  );

  const downloadEpisode = useCallback(
    async (episode: Episode) => {
      setLoading(true);
      setError(null);
      try {
        await downloadService.downloadEpisode(episode);
        await refreshQuota();
      } catch (err) {
        const message = err instanceof Error ? err.message : "Download failed";
        setError(message);
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [refreshQuota]
  );

  const deleteDownload = useCallback(
    async (episodeId: string) => {
      setLoading(true);
      setError(null);
      try {
        await downloadService.deleteDownload(episodeId);
        await refreshQuota();
      } catch (err) {
        const message = err instanceof Error ? err.message : "Delete failed";
        setError(message);
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [refreshQuota]
  );

  return {
    downloads,
    inProgress,
    storageQuota,
    isDownloaded,
    getProgress,
    downloadEpisode,
    deleteDownload,
    refreshQuota,
    loading,
    error,
  };
}