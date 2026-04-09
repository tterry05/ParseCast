import type { Episode } from "@/src/types/episode";

export type DownloadProgressStatus = "checking" | "downloading" | "saving" | "completed" | "failed";

export interface DownloadedEpisodeRecord {
  id: string;
  userId: string;
  episodeId: string;
  localFileUri: string;
  fileSizeBytes: number;
  downloadedAt: string;
  lastAccessedAt: string;
}

export interface DownloadedEpisode extends DownloadedEpisodeRecord {
  episode: Episode;
}

export interface DownloadProgress {
  episodeId: string;
  status: DownloadProgressStatus;
  progress: number;
  bytesDownloaded: number;
  totalBytes: number | null;
  errorMessage: string | null;
}

export interface DownloadQuota {
  usedBytes: number;
  quotaBytes: number;
  remainingBytes: number;
  isUnlimited: boolean;
}

export interface Playlist {
  id: string;
  userId: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PlaylistItem {
  playlistId: string;
  episodeId: string;
  position: number;
  addedAt: string;
  episode?: Episode;
}

export interface PlaylistWithItems extends Playlist {
  items: PlaylistItem[];
  episodeCount: number;
}

export interface PlaylistUpdate {
  name?: string;
  description?: string | null;
}
