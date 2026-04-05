import { Directory, File, Paths } from "expo-file-system";

const SUPPORTED_AUDIO_EXTENSIONS = [".mp3", ".wav"] as const;

interface FileSystemRoots {
  cache?: Directory | string;
  document?: Directory | string;
}

function isSupportedAudioFile(file: File): boolean {
  const normalizedUri = (file.uri.split("?")[0] ?? "").toLowerCase();
  return SUPPORTED_AUDIO_EXTENSIONS.some((extension) => normalizedUri.endsWith(extension));
}

function listRootDirectories(): Directory[] {
  const roots = Paths as unknown as FileSystemRoots;
  const candidates: Array<Directory | string | undefined> = [roots.cache, roots.document];
  const directories: Directory[] = [];

  for (const candidate of candidates) {
    if (!candidate) {
      continue;
    }
    directories.push(candidate instanceof Directory ? candidate : new Directory(candidate));
  }

  return directories;
}

function removeAudioFilesFromDirectory(directory: Directory): number {
  let removedCount = 0;
  const entries = directory.list();

  for (const entry of entries) {
    if (entry instanceof Directory) {
      removedCount += removeAudioFilesFromDirectory(entry);
      continue;
    }

    if (entry instanceof File && isSupportedAudioFile(entry)) {
      entry.delete();
      removedCount += 1;
    }
  }

  return removedCount;
}

export interface IDownloadCacheService {
  clearLocalCache(): Promise<number>;
}

export class DownloadCacheService implements IDownloadCacheService {
  async clearLocalCache(): Promise<number> {
    let removedCount = 0;

    for (const rootDirectory of listRootDirectories()) {
      if (!rootDirectory.exists) {
        continue;
      }
      removedCount += removeAudioFilesFromDirectory(rootDirectory);
    }

    return removedCount;
  }
}

export const downloadCacheService = new DownloadCacheService();
