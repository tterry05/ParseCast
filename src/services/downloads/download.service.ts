import { Directory, File, Paths } from "expo-file-system";

import { mapEpisodeRow } from "@/src/services/parsecast.service";
import { supabase } from "@/src/services/supabase";
import type { DownloadProgress, DownloadedEpisode, DownloadedEpisodeRecord, DownloadQuota } from "@/src/types/downloads";
import type { Episode } from "@/src/types/episode";
import type { EpisodeRow } from "@/src/types/supabase";

const DOWNLOAD_DIRECTORY_SEGMENTS = ["parsecast", "downloads"] as const;
const FALLBACK_DURATION_SECONDS = 180;
const FALLBACK_BYTES_PER_SECOND = 32_000;
const MIN_FALLBACK_FILE_SIZE_BYTES = 96_000;

type DownloadProgressListener = (progress: DownloadProgress) => void;

interface DownloadedEpisodeRow {
  id: string;
  user_id: string;
  episode_id: string;
  local_file_uri: string;
  file_size_bytes: number;
  downloaded_at: string;
  last_accessed_at: string;
}

interface DownloadedEpisodeWithEpisodeRow extends DownloadedEpisodeRow {
  episodes: unknown;
}

interface DownloadEpisodeParams {
  userId: string;
  episode: Episode;
  onProgress?: DownloadProgressListener;
}

interface DownloadPermissionResult {
  allowed: boolean;
  reason: string | null;
}

interface FileSystemRoots {
  document?: Directory | string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object";
}

function isEpisodeRow(value: unknown): value is EpisodeRow {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.id === "string" &&
    typeof value.reddit_url === "string" &&
    typeof value.reddit_url_hash === "string" &&
    typeof value.subreddit === "string" &&
    typeof value.title === "string" &&
    typeof value.audio_url === "string" &&
    typeof value.audio_mime_type === "string" &&
    typeof value.voice_id === "string" &&
    typeof value.generation_model === "string" &&
    typeof value.generation_prompt_version === "string" &&
    typeof value.created_at === "string"
  );
}

function parseDownloadedEpisodeRow(value: unknown): DownloadedEpisodeRow | null {
  if (!isRecord(value)) {
    return null;
  }

  const id = value.id;
  const userId = value.user_id;
  const episodeId = value.episode_id;
  const localFileUri = value.local_file_uri;
  const fileSizeBytes = value.file_size_bytes;
  const downloadedAt = value.downloaded_at;
  const lastAccessedAt = value.last_accessed_at;

  if (
    typeof id !== "string" ||
    typeof userId !== "string" ||
    typeof episodeId !== "string" ||
    typeof localFileUri !== "string" ||
    typeof fileSizeBytes !== "number" ||
    typeof downloadedAt !== "string" ||
    typeof lastAccessedAt !== "string"
  ) {
    return null;
  }

  return {
    id,
    user_id: userId,
    episode_id: episodeId,
    local_file_uri: localFileUri,
    file_size_bytes: fileSizeBytes,
    downloaded_at: downloadedAt,
    last_accessed_at: lastAccessedAt,
  };
}

function mapDownloadedEpisodeRecord(row: DownloadedEpisodeRow): DownloadedEpisodeRecord {
  return {
    id: row.id,
    userId: row.user_id,
    episodeId: row.episode_id,
    localFileUri: row.local_file_uri,
    fileSizeBytes: Math.max(0, row.file_size_bytes),
    downloadedAt: row.downloaded_at,
    lastAccessedAt: row.last_accessed_at,
  };
}

function sanitizeFileNameSegment(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, "_");
}

function resolveFileExtension(mimeType: string): string {
  const normalized = mimeType.toLowerCase();
  if (normalized.includes("mpeg") || normalized.includes("mp3")) {
    return "mp3";
  }
  if (normalized.includes("mp4") || normalized.includes("m4a")) {
    return "m4a";
  }
  if (normalized.includes("aac")) {
    return "aac";
  }
  if (normalized.includes("ogg")) {
    return "ogg";
  }
  if (normalized.includes("wav")) {
    return "wav";
  }
  return "audio";
}

function emitProgress(
  listener: DownloadProgressListener | undefined,
  episodeId: string,
  update: Omit<DownloadProgress, "episodeId">
): void {
  if (!listener) {
    return;
  }

  listener({
    episodeId,
    ...update,
  });
}

function resolveDownloadDirectory(): Directory {
  const roots = Paths as unknown as FileSystemRoots;
  if (!roots.document) {
    throw new Error("Offline downloads are unavailable because document storage is not accessible.");
  }

  return new Directory(roots.document, ...DOWNLOAD_DIRECTORY_SEGMENTS);
}

function ensureDownloadDirectoryExists(): Directory {
  const directory = resolveDownloadDirectory();
  if (!directory.exists) {
    directory.create({
      idempotent: true,
      intermediates: true,
    });
  }
  return directory;
}

export interface IDownloadService {
  listDownloads(userId: string): Promise<DownloadedEpisode[]>;
  getStorageQuota(userId: string): Promise<DownloadQuota>;
  downloadEpisode(params: DownloadEpisodeParams): Promise<DownloadedEpisode>;
  removeDownload(userId: string, episodeId: string): Promise<void>;
  markAccessed(userId: string, episodeId: string): Promise<void>;
}

export class DownloadService implements IDownloadService {
  async listDownloads(userId: string): Promise<DownloadedEpisode[]> {
    const { data, error } = await supabase
      .from("downloaded_episodes")
      .select("id, user_id, episode_id, local_file_uri, file_size_bytes, downloaded_at, last_accessed_at, episodes(*)")
      .eq("user_id", userId)
      .order("downloaded_at", { ascending: false });

    if (error) {
      throw new Error(error.message);
    }

    if (!Array.isArray(data)) {
      return [];
    }

    const downloads: DownloadedEpisode[] = [];
    const staleEpisodeIds: string[] = [];

    for (const rawRow of data) {
      const parsedRow = parseDownloadedEpisodeRow(rawRow);
      if (!parsedRow) {
        continue;
      }

      const downloadedFile = new File(parsedRow.local_file_uri);
      if (!downloadedFile.exists) {
        staleEpisodeIds.push(parsedRow.episode_id);
        continue;
      }

      const rowWithEpisode = rawRow as DownloadedEpisodeWithEpisodeRow;
      const nestedEpisode = Array.isArray(rowWithEpisode.episodes) ? rowWithEpisode.episodes[0] : rowWithEpisode.episodes;
      if (!isEpisodeRow(nestedEpisode)) {
        continue;
      }

      downloads.push({
        ...mapDownloadedEpisodeRecord(parsedRow),
        episode: mapEpisodeRow(nestedEpisode),
      });
    }

    if (staleEpisodeIds.length > 0) {
      const staleDelete = await supabase
        .from("downloaded_episodes")
        .delete()
        .eq("user_id", userId)
        .in("episode_id", staleEpisodeIds);
      if (staleDelete.error) {
        console.warn("[downloads] Failed to clean stale download rows:", staleDelete.error.message);
      }
    }

    return downloads;
  }

  async getStorageQuota(userId: string): Promise<DownloadQuota> {
    const { data, error } = await supabase
      .from("profiles")
      .select("total_downloads_bytes, download_quota_bytes")
      .eq("id", userId)
      .maybeSingle();

    if (error) {
      throw new Error(error.message);
    }

    const usedBytes =
      typeof data?.total_downloads_bytes === "number" && Number.isFinite(data.total_downloads_bytes)
        ? Math.max(0, Math.round(data.total_downloads_bytes))
        : 0;
    const quotaBytes =
      typeof data?.download_quota_bytes === "number" && Number.isFinite(data.download_quota_bytes)
        ? Math.max(0, Math.round(data.download_quota_bytes))
        : 0;
    const isUnlimited = quotaBytes === 0;

    return {
      usedBytes,
      quotaBytes,
      remainingBytes: isUnlimited ? Number.POSITIVE_INFINITY : Math.max(0, quotaBytes - usedBytes),
      isUnlimited,
    };
  }

  async downloadEpisode({ userId, episode, onProgress }: DownloadEpisodeParams): Promise<DownloadedEpisode> {
    const existing = await this.getDownloadByEpisodeId(userId, episode.id);
    if (existing) {
      const existingFile = new File(existing.local_file_uri);
      if (existingFile.exists) {
        return {
          ...mapDownloadedEpisodeRecord(existing),
          episode,
        };
      }
      await this.removeDownload(userId, episode.id);
    }

    emitProgress(onProgress, episode.id, {
      status: "checking",
      progress: 0,
      bytesDownloaded: 0,
      totalBytes: null,
      errorMessage: null,
    });

    const estimatedBytes = await this.estimateFileSizeBytes(episode);
    const initialPermission = await this.canDownloadEpisode(userId, estimatedBytes);
    if (!initialPermission.allowed) {
      const reason = initialPermission.reason ?? "Premium plan required or download quota exceeded.";
      emitProgress(onProgress, episode.id, {
        status: "failed",
        progress: 0,
        bytesDownloaded: 0,
        totalBytes: estimatedBytes,
        errorMessage: reason,
      });
      throw new Error(reason);
    }

    emitProgress(onProgress, episode.id, {
      status: "downloading",
      progress: 0.35,
      bytesDownloaded: 0,
      totalBytes: estimatedBytes,
      errorMessage: null,
    });

    const downloadsDirectory = ensureDownloadDirectoryExists();
    const targetFile = new File(
      downloadsDirectory,
      `${sanitizeFileNameSegment(episode.id)}.${resolveFileExtension(episode.audioMimeType)}`
    );
    if (targetFile.exists) {
      targetFile.delete();
    }

    let downloadedFile: File;
    try {
      downloadedFile = await File.downloadFileAsync(episode.audioUrl, targetFile, {
        idempotent: true,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Download failed.";
      emitProgress(onProgress, episode.id, {
        status: "failed",
        progress: 0,
        bytesDownloaded: 0,
        totalBytes: estimatedBytes,
        errorMessage: message,
      });
      throw new Error(message);
    }

    const downloadedSize = downloadedFile.size > 0 ? downloadedFile.size : estimatedBytes;

    emitProgress(onProgress, episode.id, {
      status: "saving",
      progress: 0.8,
      bytesDownloaded: downloadedSize,
      totalBytes: downloadedSize,
      errorMessage: null,
    });

    const finalPermission = await this.canDownloadEpisode(userId, downloadedSize);
    if (!finalPermission.allowed) {
      this.safeDeleteFile(downloadedFile.uri);
      const reason = finalPermission.reason ?? "Premium plan required or download quota exceeded.";
      emitProgress(onProgress, episode.id, {
        status: "failed",
        progress: 0,
        bytesDownloaded: 0,
        totalBytes: downloadedSize,
        errorMessage: reason,
      });
      throw new Error(reason);
    }

    const { data, error } = await supabase
      .from("downloaded_episodes")
      .insert({
        user_id: userId,
        episode_id: episode.id,
        local_file_uri: downloadedFile.uri,
        file_size_bytes: downloadedSize,
      })
      .select("id, user_id, episode_id, local_file_uri, file_size_bytes, downloaded_at, last_accessed_at")
      .single();

    if (error) {
      this.safeDeleteFile(downloadedFile.uri);
      const message = error.message || "Failed to persist downloaded episode.";
      emitProgress(onProgress, episode.id, {
        status: "failed",
        progress: 0,
        bytesDownloaded: 0,
        totalBytes: downloadedSize,
        errorMessage: message,
      });
      throw new Error(message);
    }

    const parsedRow = parseDownloadedEpisodeRow(data);
    if (!parsedRow) {
      this.safeDeleteFile(downloadedFile.uri);
      emitProgress(onProgress, episode.id, {
        status: "failed",
        progress: 0,
        bytesDownloaded: 0,
        totalBytes: downloadedSize,
        errorMessage: "Downloaded metadata was malformed.",
      });
      throw new Error("Downloaded metadata was malformed.");
    }

    emitProgress(onProgress, episode.id, {
      status: "completed",
      progress: 1,
      bytesDownloaded: downloadedSize,
      totalBytes: downloadedSize,
      errorMessage: null,
    });

    return {
      ...mapDownloadedEpisodeRecord(parsedRow),
      episode,
    };
  }

  async removeDownload(userId: string, episodeId: string): Promise<void> {
    const existing = await this.getDownloadByEpisodeId(userId, episodeId);
    if (!existing) {
      return;
    }

    this.safeDeleteFile(existing.local_file_uri);

    const { error } = await supabase
      .from("downloaded_episodes")
      .delete()
      .eq("user_id", userId)
      .eq("episode_id", episodeId);

    if (error) {
      throw new Error(error.message);
    }
  }

  async markAccessed(userId: string, episodeId: string): Promise<void> {
    const { error } = await supabase
      .from("downloaded_episodes")
      .update({ last_accessed_at: new Date().toISOString() })
      .eq("user_id", userId)
      .eq("episode_id", episodeId);

    if (error) {
      console.warn("[downloads] Failed to update last_accessed_at:", error.message);
    }
  }

  private async getDownloadByEpisodeId(userId: string, episodeId: string): Promise<DownloadedEpisodeRow | null> {
    const { data, error } = await supabase
      .from("downloaded_episodes")
      .select("id, user_id, episode_id, local_file_uri, file_size_bytes, downloaded_at, last_accessed_at")
      .eq("user_id", userId)
      .eq("episode_id", episodeId)
      .maybeSingle();

    if (error) {
      throw new Error(error.message);
    }

    if (!data) {
      return null;
    }

    return parseDownloadedEpisodeRow(data);
  }

  private async estimateFileSizeBytes(episode: Episode): Promise<number> {
    try {
      const response = await fetch(episode.audioUrl, {
        method: "HEAD",
      });
      if (response.ok) {
        const contentLength = Number(response.headers.get("content-length"));
        if (Number.isFinite(contentLength) && contentLength > 0) {
          return Math.round(contentLength);
        }
      }
    } catch {
      // Best-effort HEAD request only.
    }

    const durationSeconds =
      typeof episode.durationSeconds === "number" && episode.durationSeconds > 0
        ? episode.durationSeconds
        : FALLBACK_DURATION_SECONDS;

    return Math.max(MIN_FALLBACK_FILE_SIZE_BYTES, Math.round(durationSeconds * FALLBACK_BYTES_PER_SECOND));
  }

  private async canDownloadEpisode(userId: string, fileSizeBytes: number): Promise<DownloadPermissionResult> {
    const { data, error } = await supabase.rpc("can_download_episode", {
      p_user_id: userId,
      p_file_size_bytes: fileSizeBytes,
    });

    if (error) {
      return {
        allowed: false,
        reason: error.message || "Unable to validate download quota.",
      };
    }

    if (data !== true) {
      return {
        allowed: false,
        reason: "Premium plan required or download quota exceeded.",
      };
    }

    return {
      allowed: true,
      reason: null,
    };
  }

  private safeDeleteFile(uri: string): void {
    try {
      const file = new File(uri);
      if (file.exists) {
        file.delete();
      }
    } catch {
      // Best-effort cleanup only.
    }
  }
}

export const downloadService = new DownloadService();
