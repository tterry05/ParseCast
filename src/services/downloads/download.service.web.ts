import type { DownloadProgress, DownloadedEpisode, DownloadQuota, Episode } from "@/src/types";

interface DownloadEpisodeParams {
  userId: string;
  episode: Episode;
  onProgress?: (progress: DownloadProgress) => void;
}

const WEB_DOWNLOADS_UNAVAILABLE_REASON = "Offline downloads are unavailable on web.";

export class DownloadService {
  async listDownloads(userId: string): Promise<DownloadedEpisode[]> {
    void userId;
    return [];
  }

  async getStorageQuota(userId: string): Promise<DownloadQuota> {
    void userId;
    return {
      usedBytes: 0,
      quotaBytes: 0,
      remainingBytes: Number.POSITIVE_INFINITY,
      isUnlimited: true,
    };
  }

  async downloadEpisode({ episode, onProgress }: DownloadEpisodeParams): Promise<DownloadedEpisode> {
    onProgress?.({
      episodeId: episode.id,
      status: "failed",
      progress: 0,
      bytesDownloaded: 0,
      totalBytes: null,
      errorMessage: WEB_DOWNLOADS_UNAVAILABLE_REASON,
    });

    throw new Error(WEB_DOWNLOADS_UNAVAILABLE_REASON);
  }

  async removeDownload(userId: string, episodeId: string): Promise<void> {
    void userId;
    void episodeId;
    return;
  }

  async markAccessed(userId: string, episodeId: string): Promise<void> {
    void userId;
    void episodeId;
    return;
  }
}

export const downloadService = new DownloadService();
