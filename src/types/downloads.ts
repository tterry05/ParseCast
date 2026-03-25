// Premium feature types for downloads and playlists

export interface DownloadedEpisode {
  id: string;
  userId: string;
  episodeId: string;
  localFileUri: string;
  fileSizeBytes: number;
  downloadedAt: string;
  lastAccessedAt: string;
}

export interface DownloadProgress {
  episodeId: string;
  progress: number; // 0-1
  bytesDownloaded: number;
  totalBytes: number;
  status: 'queued' | 'downloading' | 'completed' | 'failed' | 'paused';
  error?: string;
}

export interface DownloadState {
  downloads: Record<string, DownloadedEpisode>;
  inProgress: Record<string, DownloadProgress>;
  queue: string[]; // episode IDs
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
}

export interface PlaylistWithItems extends Playlist {
  items: PlaylistItem[];
  episodeCount: number;
}

export interface ListeningSession {
  id: string;
  userId: string;
  episodeId: string;
  durationSeconds: number;
  completed: boolean;
  listenedAt: string;
}

export interface ListeningStats {
  totalEpisodes: number;
  totalMinutes: number;
  completedEpisodes: number;
  avgDurationMinutes: number;
}

export interface UserPreferences {
  preferredVoice: string | null;
  preferredPlaybackSpeed: number;
  preferredAudioQuality: 'standard' | 'high' | 'premium';
}

export interface StorageQuota {
  usedBytes: number;
  quotaBytes: number; // 0 = unlimited
  remainingBytes: number;
  percentage: number; // 0-100
}
