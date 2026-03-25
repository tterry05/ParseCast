import * as FileSystem from "expo-file-system/legacy";
import { supabase } from "@/src/services/supabase";
import type {
  DownloadedEpisode,
  DownloadProgress,
  DownloadState,
  StorageQuota,
} from "@/src/types/downloads";
import type { Episode } from "@/src/types/episode";

const DOWNLOAD_DIR = `${FileSystem.documentDirectory}downloads/`;

export class DownloadService {
  private downloadState: DownloadState = {
    downloads: {},
    inProgress: {},
    queue: [],
  };

  private listeners: Set<(state: DownloadState) => void> = new Set();

  constructor() {
    this.ensureDownloadDirectory();
    this.loadDownloadedEpisodes();
  }

  private async ensureDownloadDirectory(): Promise<void> {
    const dirInfo = await FileSystem.getInfoAsync(DOWNLOAD_DIR);
    if (!dirInfo.exists) {
      await FileSystem.makeDirectoryAsync(DOWNLOAD_DIR, { intermediates: true });
    }
  }

  async loadDownloadedEpisodes(): Promise<void> {
    const { data: user } = await supabase.auth.getUser();
    if (!user.user) return;

    const { data, error } = await supabase
      .from("downloaded_episodes")
      .select("*")
      .eq("user_id", user.user.id);

    if (error) {
      console.error("Failed to load downloads:", error);
      return;
    }

    const downloads: Record<string, DownloadedEpisode> = {};
    for (const row of data || []) {
      downloads[row.episode_id] = {
        id: row.id,
        userId: row.user_id,
        episodeId: row.episode_id,
        localFileUri: row.local_file_uri,
        fileSizeBytes: row.file_size_bytes,
        downloadedAt: row.downloaded_at,
        lastAccessedAt: row.last_accessed_at,
      };
    }

    this.downloadState.downloads = downloads;
    this.notifyListeners();
  }

  isDownloaded(episodeId: string): boolean {
    return !!this.downloadState.downloads[episodeId];
  }

  getProgress(episodeId: string): DownloadProgress | null {
    return this.downloadState.inProgress[episodeId] || null;
  }

  getDownloadedEpisodes(): DownloadedEpisode[] {
    return Object.values(this.downloadState.downloads);
  }

  async getStorageQuota(): Promise<StorageQuota> {
    const { data: user } = await supabase.auth.getUser();
    if (!user.user) {
      return {
        usedBytes: 0,
        quotaBytes: 0,
        remainingBytes: 0,
        percentage: 0,
      };
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("total_downloads_bytes, download_quota_bytes")
      .eq("id", user.user.id)
      .single();

    if (!profile) {
      return {
        usedBytes: 0,
        quotaBytes: 0,
        remainingBytes: 0,
        percentage: 0,
      };
    }

    const usedBytes = profile.total_downloads_bytes || 0;
    const quotaBytes = profile.download_quota_bytes || 0;
    const remainingBytes = quotaBytes === 0 ? Infinity : Math.max(0, quotaBytes - usedBytes);
    const percentage = quotaBytes === 0 ? 0 : Math.min(100, (usedBytes / quotaBytes) * 100);

    return {
      usedBytes,
      quotaBytes,
      remainingBytes,
      percentage,
    };
  }

  async canDownload(fileSizeBytes: number): Promise<{ allowed: boolean; reason?: string }> {
    const { data: user } = await supabase.auth.getUser();
    if (!user.user) {
      return { allowed: false, reason: "Not authenticated" };
    }

    const { data, error } = await supabase.rpc("can_download_episode", {
      p_user_id: user.user.id,
      p_file_size_bytes: fileSizeBytes,
    });

    if (error || !data) {
      return { allowed: false, reason: "Pro subscription required" };
    }

    const quota = await this.getStorageQuota();
    if (quota.quotaBytes > 0 && quota.remainingBytes < fileSizeBytes) {
      return { allowed: false, reason: "Storage quota exceeded" };
    }

    return { allowed: true };
  }

  async downloadEpisode(episode: Episode): Promise<void> {
    if (this.isDownloaded(episode.id)) return;
    if (this.downloadState.inProgress[episode.id]) return;

    const estimatedSize = (episode.durationSeconds || 180) * 32000;
    const canDownloadCheck = await this.canDownload(estimatedSize);
    if (!canDownloadCheck.allowed) {
      throw new Error(canDownloadCheck.reason || "Cannot download");
    }

    this.downloadState.inProgress[episode.id] = {
      episodeId: episode.id,
      progress: 0,
      bytesDownloaded: 0,
      totalBytes: estimatedSize,
      status: "downloading",
    };
    this.notifyListeners();

    try {
      const fileName = `${episode.id}.${this.getFileExtension(episode.audioMimeType)}`;
      const fileUri = `${DOWNLOAD_DIR}${fileName}`;

      const downloadResumable = FileSystem.createDownloadResumable(
        episode.audioUrl,
        fileUri,
        {},
        (downloadProgress) => {
          const progress = downloadProgress.totalBytesWritten / downloadProgress.totalBytesExpectedToWrite;
          this.downloadState.inProgress[episode.id] = {
            episodeId: episode.id,
            progress,
            bytesDownloaded: downloadProgress.totalBytesWritten,
            totalBytes: downloadProgress.totalBytesExpectedToWrite,
            status: "downloading",
          };
          this.notifyListeners();
        }
      );

      const result = await downloadResumable.downloadAsync();
      if (!result) throw new Error("Download failed");

      const { uri } = result;
      const fileInfo = await FileSystem.getInfoAsync(uri);
      if (!fileInfo.exists) throw new Error("Downloaded file not found");

      const fileSizeBytes = fileInfo.size || 0;
      const { data: user } = await supabase.auth.getUser();
      if (!user.user) throw new Error("Not authenticated");

      const { data: downloaded, error } = await supabase
        .from("downloaded_episodes")
        .insert({
          user_id: user.user.id,
          episode_id: episode.id,
          local_file_uri: uri,
          file_size_bytes: fileSizeBytes,
        })
        .select()
        .single();

      if (error) {
        await FileSystem.deleteAsync(uri, { idempotent: true });
        throw error;
      }

      this.downloadState.downloads[episode.id] = {
        id: downloaded.id,
        userId: downloaded.user_id,
        episodeId: downloaded.episode_id,
        localFileUri: downloaded.local_file_uri,
        fileSizeBytes: downloaded.file_size_bytes,
        downloadedAt: downloaded.downloaded_at,
        lastAccessedAt: downloaded.last_accessed_at,
      };

      delete this.downloadState.inProgress[episode.id];
      this.notifyListeners();
    } catch (error) {
      const progress = this.downloadState.inProgress[episode.id];
      if (progress) {
        progress.status = "failed";
        progress.error = error instanceof Error ? error.message : "Download failed";
        this.notifyListeners();
      }
      throw error;
    }
  }

  async deleteDownload(episodeId: string): Promise<void> {
    const downloaded = this.downloadState.downloads[episodeId];
    if (!downloaded) return;

    try {
      await FileSystem.deleteAsync(downloaded.localFileUri, { idempotent: true });

      const { error } = await supabase
        .from("downloaded_episodes")
        .delete()
        .eq("id", downloaded.id);

      if (error) throw error;

      delete this.downloadState.downloads[episodeId];
      this.notifyListeners();
    } catch (error) {
      console.error("Failed to delete download:", error);
      throw error;
    }
  }

  async markAccessed(episodeId: string): Promise<void> {
    const downloaded = this.downloadState.downloads[episodeId];
    if (!downloaded) return;

    const { error } = await supabase
      .from("downloaded_episodes")
      .update({ last_accessed_at: new Date().toISOString() })
      .eq("id", downloaded.id);

    if (!error) {
      downloaded.lastAccessedAt = new Date().toISOString();
      this.notifyListeners();
    }
  }

  async cleanupOldDownloads(targetBytes: number): Promise<number> {
    const downloads = Object.values(this.downloadState.downloads).sort(
      (a, b) => new Date(a.lastAccessedAt).getTime() - new Date(b.lastAccessedAt).getTime()
    );

    let freedBytes = 0;
    for (const download of downloads) {
      if (freedBytes >= targetBytes) break;
      await this.deleteDownload(download.episodeId);
      freedBytes += download.fileSizeBytes;
    }

    return freedBytes;
  }

  subscribe(listener: (state: DownloadState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notifyListeners(): void {
    this.listeners.forEach((listener) => listener(this.downloadState));
  }

  private getFileExtension(mimeType: string): string {
    const mimeMap: Record<string, string> = {
      "audio/wav": "wav",
      "audio/mpeg": "mp3",
      "audio/mp4": "m4a",
      "audio/aac": "aac",
      "audio/ogg": "ogg",
    };
    return mimeMap[mimeType] || "audio";
  }
}

export const downloadService = new DownloadService();
