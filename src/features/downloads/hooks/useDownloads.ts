import { useCallback, useMemo, useState } from "react";

import { downloadService } from "@/src/services/downloads";
import { useUserStore } from "@/src/store";
import type { DownloadProgress, DownloadedEpisode, DownloadQuota, Episode } from "@/src/types";

interface DownloadMap {
  [episodeId: string]: DownloadedEpisode;
}

interface DownloadProgressMap {
  [episodeId: string]: DownloadProgress;
}

export interface DownloadsState {
  downloads: DownloadedEpisode[];
  downloadByEpisodeId: DownloadMap;
  progressByEpisodeId: DownloadProgressMap;
  quota: DownloadQuota | null;
  loading: boolean;
  errorMessage: string | null;
  refresh: () => Promise<void>;
  isDownloaded: (episodeId: string) => boolean;
  downloadEpisode: (episode: Episode) => Promise<boolean>;
  removeDownload: (episodeId: string) => Promise<boolean>;
  resolvePlaybackEpisode: (episode: Episode) => Episode;
}

function toErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export function useDownloads(): DownloadsState {
  const userId = useUserStore((state) => state.userId);
  const isAnonymous = useUserStore((state) => state.isAnonymous);
  const [downloads, setDownloads] = useState<DownloadedEpisode[]>([]);
  const [progressByEpisodeId, setProgressByEpisodeId] = useState<DownloadProgressMap>({});
  const [quota, setQuota] = useState<DownloadQuota | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const downloadByEpisodeId = useMemo<DownloadMap>(() => {
    const map: DownloadMap = {};
    for (const download of downloads) {
      map[download.episodeId] = download;
    }
    return map;
  }, [downloads]);

  const refresh = useCallback(async () => {
    if (!userId || isAnonymous) {
      setDownloads([]);
      setProgressByEpisodeId({});
      setQuota(null);
      setErrorMessage(null);
      return;
    }

    setLoading(true);
    setErrorMessage(null);

    const [downloadsResult, quotaResult] = await Promise.allSettled([
      downloadService.listDownloads(userId),
      downloadService.getStorageQuota(userId),
    ]);

    if (downloadsResult.status === "fulfilled") {
      setDownloads(downloadsResult.value);
      setErrorMessage(null);
    } else {
      setErrorMessage(toErrorMessage(downloadsResult.reason, "Unable to load offline downloads."));
    }

    if (quotaResult.status === "fulfilled") {
      setQuota(quotaResult.value);
    } else {
      setQuota(null);
    }

    setLoading(false);
  }, [isAnonymous, userId]);

  const isDownloaded = useCallback(
    (episodeId: string) => {
      return Boolean(downloadByEpisodeId[episodeId]);
    },
    [downloadByEpisodeId]
  );

  const downloadEpisode = useCallback(
    async (episode: Episode) => {
      if (!userId || isAnonymous) {
        setErrorMessage("Sign in with email to download episodes.");
        return false;
      }

      setErrorMessage(null);
      setProgressByEpisodeId((current) => ({
        ...current,
        [episode.id]: {
          episodeId: episode.id,
          status: "checking",
          progress: 0,
          bytesDownloaded: 0,
          totalBytes: null,
          errorMessage: null,
        },
      }));

      try {
        const downloaded = await downloadService.downloadEpisode({
          userId,
          episode,
          onProgress: (progress) => {
            setProgressByEpisodeId((current) => ({
              ...current,
              [progress.episodeId]: progress,
            }));
          },
        });

        setDownloads((current) => {
          const withoutEpisode = current.filter((item) => item.episodeId !== downloaded.episodeId);
          return [downloaded, ...withoutEpisode];
        });

        setProgressByEpisodeId((current) => {
          const next = { ...current };
          delete next[episode.id];
          return next;
        });

        try {
          const nextQuota = await downloadService.getStorageQuota(userId);
          setQuota(nextQuota);
        } catch {
          // Quota refresh is best-effort.
        }

        return true;
      } catch (error) {
        const message = toErrorMessage(error, "Download failed.");
        setErrorMessage(message);
        setProgressByEpisodeId((current) => ({
          ...current,
          [episode.id]: {
            episodeId: episode.id,
            status: "failed",
            progress: 0,
            bytesDownloaded: 0,
            totalBytes: null,
            errorMessage: message,
          },
        }));
        return false;
      }
    },
    [isAnonymous, userId]
  );

  const removeDownload = useCallback(
    async (episodeId: string) => {
      if (!userId || isAnonymous) {
        setErrorMessage("Sign in with email to manage downloads.");
        return false;
      }

      setErrorMessage(null);
      try {
        await downloadService.removeDownload(userId, episodeId);
        setDownloads((current) => current.filter((download) => download.episodeId !== episodeId));
        setProgressByEpisodeId((current) => {
          if (!current[episodeId]) {
            return current;
          }
          const next = { ...current };
          delete next[episodeId];
          return next;
        });
        try {
          const nextQuota = await downloadService.getStorageQuota(userId);
          setQuota(nextQuota);
        } catch {
          // Quota refresh is best-effort.
        }
        return true;
      } catch (error) {
        setErrorMessage(toErrorMessage(error, "Unable to remove downloaded episode."));
        return false;
      }
    },
    [isAnonymous, userId]
  );

  const resolvePlaybackEpisode = useCallback(
    (episode: Episode): Episode => {
      const downloaded = downloadByEpisodeId[episode.id];
      if (!downloaded) {
        return episode;
      }

      if (userId && !isAnonymous) {
        void downloadService.markAccessed(userId, episode.id);
      }

      const remoteAudioUrl = episode.remoteAudioUrl ?? episode.audioUrl;

      return {
        ...episode,
        audioUrl: downloaded.localFileUri,
        remoteAudioUrl,
      };
    },
    [downloadByEpisodeId, isAnonymous, userId]
  );

  return useMemo(
    () => ({
      downloads,
      downloadByEpisodeId,
      progressByEpisodeId,
      quota,
      loading,
      errorMessage,
      refresh,
      isDownloaded,
      downloadEpisode,
      removeDownload,
      resolvePlaybackEpisode,
    }),
    [
      downloadByEpisodeId,
      downloadEpisode,
      downloads,
      errorMessage,
      isDownloaded,
      loading,
      progressByEpisodeId,
      quota,
      refresh,
      removeDownload,
      resolvePlaybackEpisode,
    ]
  );
}
