interface MemoryFile {
  content: string;
}

const files = new Map<string, MemoryFile>();
const directories = new Set<string>();

function normalizeSegments(segments: string[]): string[] {
  const normalized: string[] = [];
  for (const segment of segments) {
    if (!segment || segment === ".") {
      continue;
    }
    if (segment === "..") {
      normalized.pop();
      continue;
    }
    normalized.push(segment);
  }
  return normalized;
}

function normalizePath(path: string): string {
  const withoutScheme = path.replace(/^file:\/\//i, "");
  const replaced = withoutScheme.replace(/\\/g, "/").replace(/\/+/g, "/");
  const hasLeadingSlash = replaced.startsWith("/");
  const rawSegments = replaced.split("/");
  const segments = normalizeSegments(rawSegments);
  const joined = segments.join("/");
  return hasLeadingSlash ? `/${joined}` : joined;
}

function joinPath(base: string, segment: string): string {
  if (segment.startsWith("/") || /^[A-Za-z]:/.test(segment)) {
    return normalizePath(segment);
  }
  return normalizePath([base, segment].filter(Boolean).join("/"));
}

function getDirectoryPath(input: Directory | string): string {
  if (typeof input === "string") {
    return normalizePath(input);
  }
  return input.path;
}

function ensureParentDirectories(path: string): void {
  const normalized = normalizePath(path);
  const parts = normalized.split("/");
  parts.pop();
  let cursor = "";
  for (const part of parts) {
    cursor = cursor ? `${cursor}/${part}` : part;
    directories.add(cursor);
  }
}

export interface DirectoryCreateOptions {
  intermediates?: boolean;
  idempotent?: boolean;
}

export interface FileCreateOptions {
  intermediates?: boolean;
  overwrite?: boolean;
}

export interface DownloadFileOptions {
  idempotent?: boolean;
}

export class Directory {
  public readonly path: string;

  constructor(base: Directory | string, name?: string) {
    const basePath = getDirectoryPath(base);
    this.path = name ? joinPath(basePath, name) : basePath;
  }

  get exists(): boolean {
    return directories.has(this.path);
  }

  create(options?: DirectoryCreateOptions): void {
    if (this.exists) {
      if (options?.idempotent) {
        return;
      }
      throw new Error(`Directory already exists at ${this.path}`);
    }

    if (!options?.intermediates) {
      const parentPath = this.path.split("/").slice(0, -1).join("/");
      if (parentPath && !directories.has(parentPath)) {
        throw new Error(`Parent directory does not exist: ${parentPath}`);
      }
    }

    directories.add(this.path);
    if (options?.intermediates) {
      ensureParentDirectories(this.path);
    }
  }
}

export class File {
  public readonly path: string;
  public readonly uri: string;

  constructor(base: Directory | string, name?: string) {
    if (typeof base === "string" && !name) {
      this.path = normalizePath(base);
    } else if (name) {
      this.path = joinPath(getDirectoryPath(base), name);
    } else {
      throw new Error("File path requires either a string path or a base and name.");
    }
    this.uri = `file://${this.path}`;
  }

  get exists(): boolean {
    return files.has(this.path);
  }

  create(options?: FileCreateOptions): void {
    if (this.exists && !options?.overwrite) {
      throw new Error(`File already exists at ${this.path}`);
    }

    if (options?.intermediates) {
      ensureParentDirectories(this.path);
    }

    files.set(this.path, { content: files.get(this.path)?.content ?? "" });
  }

  write(content: string): void {
    files.set(this.path, { content });
  }

  async text(): Promise<string> {
    const entry = files.get(this.path);
    return entry?.content ?? "";
  }

  info(): { exists: boolean; size?: number } {
    const entry = files.get(this.path);
    if (!entry) {
      return { exists: false };
    }
    return { exists: true, size: entry.content.length };
  }

  delete(): void {
    files.delete(this.path);
  }

  static async downloadFileAsync(url: string, destination: File, options?: DownloadFileOptions): Promise<File> {
    if (!options?.idempotent && destination.exists) {
      throw new Error(`Destination already exists at ${destination.path}`);
    }

    destination.create({ intermediates: true, overwrite: true });
    destination.write(`downloaded:${url}`);
    return destination;
  }
}

export const Paths = {
  document: "document",
} as const;

export function __resetExpoFileSystemMock(): void {
  files.clear();
  directories.clear();
}

export function __seedFile(path: string, content: string): void {
  const normalized = normalizePath(path);
  ensureParentDirectories(normalized);
  files.set(normalized, { content });
}

export function __getFileContent(path: string): string | null {
  const normalized = normalizePath(path);
  return files.get(normalized)?.content ?? null;
}

export const __internal = {
  files,
  directories,
  normalizePath,
  joinPath,
};
