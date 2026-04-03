import { Directory, File } from "expo-file-system";
import { DownloadService } from "../../../../src/services/downloads/download.service";
import type {
  DownloadProgress,
  DownloadState,
  StorageQuota,
} from "../../../../src/types/downloads";
import type { Episode } from "../../../../src/types/episode";
import type { SupabaseHarness } from "../../../mocks/supabase-harness";

interface SupabaseMockModule {
  __harness: SupabaseHarness;
}

interface DownloadedEpisodeRow {
  id: string;
  user_id: string;
  episode_id: string;
  local_file_uri: string;
  file_size_bytes: number;
  downloaded_at: string;
  last_accessed_at: string;
}

interface ProfileQuotaRow {
  total_downloads_bytes: number;
  download_quota_bytes: number;
}

jest.mock("@/src/services/supabase", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { createSupabaseHarness } =
    require("../../../mocks/supabase-harness") as typeof import("../../../mocks/supabase-harness");
  const harness = createSupabaseHarness();

  return {
    __harness: harness,
    supabase: {
      auth: {
        getUser: harness.authGetUser,
      },
      from: harness.from,
      rpc: harness.rpc,
    },
  };
});

const { __harness: mockSupabaseHarness } = jest.requireMock(
  "@/src/services/supabase",
) as SupabaseMockModule;

function createEpisode(overrides: Partial<Episode> = {}): Episode {
  return {
    id: "episode-1",
    redditUrl: "https://www.reddit.com/r/reactnative/comments/abc123/post/",
    redditUrlHash: "hash-episode-1",
    subreddit: "r/reactnative",
    title: "Episode Title",
    sourcePostId: "abc123",
    sourceAuthor: "author1",
    audioUrl: "https://example.com/audio/episode-1.mp3",
    audioMimeType: "audio/mpeg",
    durationSeconds: 180,
    voiceId: "Puck",
    generationMode: "narration",
    podcastHostVoiceId: null,
    podcastGuestVoiceId: null,
    generationModel: "gemini-2.5-flash-preview-tts",
    generationPromptVersion: "v1",
    createdAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function createDownloadedEpisodeRow(
  overrides: Partial<DownloadedEpisodeRow> = {},
): DownloadedEpisodeRow {
  return {
    id: "download-1",
    user_id: "user-1",
    episode_id: "episode-1",
    local_file_uri: "file://document/downloads/episode-1.mp3",
    file_size_bytes: 128000,
    downloaded_at: "2026-01-01T00:00:00.000Z",
    last_accessed_at: "2026-01-02T00:00:00.000Z",
    ...overrides,
  };
}

function createQuotaRow(
  overrides: Partial<ProfileQuotaRow> = {},
): ProfileQuotaRow {
  return {
    total_downloads_bytes: 200,
    download_quota_bytes: 1000,
    ...overrides,
  };
}

async function createService(): Promise<DownloadService> {
  const service = new DownloadService();
  await Promise.resolve();
  await Promise.resolve();
  mockSupabaseHarness.reset();
  return service;
}

async function flushAsyncWork(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

async function seedDownloadedEpisode(
  service: DownloadService,
  row: DownloadedEpisodeRow,
): Promise<void> {
  mockSupabaseHarness.queueAuthUser(row.user_id);
  mockSupabaseHarness.queueQueryResponse("downloaded_episodes", "select", {
    data: [row],
    error: null,
  });
  await service.loadDownloadedEpisodes();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

describe("download.service", () => {
  beforeEach(() => {
    mockSupabaseHarness.reset();
    jest.restoreAllMocks();
  });

  it("records initialization errors and supports clearing lastError", async () => {
    jest.spyOn(Directory.prototype, "create").mockImplementation(() => {
      throw new Error("mkdir denied");
    });

    const service = new DownloadService();
    await flushAsyncWork();

    expect(service.getLastError()).toBe("mkdir denied");
    service.clearLastError();
    expect(service.getLastError()).toBeNull();
  });

  it("loads and maps downloaded episodes for an authenticated user", async () => {
    const service = await createService();
    const row = createDownloadedEpisodeRow();

    mockSupabaseHarness.queueAuthUser(row.user_id);
    mockSupabaseHarness.queueQueryResponse("downloaded_episodes", "select", {
      data: [row],
      error: null,
    });

    await service.loadDownloadedEpisodes();

    expect(service.isDownloaded(row.episode_id)).toBe(true);
    expect(service.getDownloadedEpisodes()).toEqual([
      {
        id: row.id,
        userId: row.user_id,
        episodeId: row.episode_id,
        localFileUri: row.local_file_uri,
        fileSizeBytes: row.file_size_bytes,
        downloadedAt: row.downloaded_at,
        lastAccessedAt: row.last_accessed_at,
      },
    ]);

    const [query] = mockSupabaseHarness.getExecutedQueries();
    expect(query?.filters).toContainEqual({
      column: "user_id",
      value: row.user_id,
    });
  });

  it("clears downloads when no user is authenticated", async () => {
    const service = await createService();
    const row = createDownloadedEpisodeRow();

    await seedDownloadedEpisode(service, row);
    expect(service.getDownloadedEpisodes()).toHaveLength(1);

    mockSupabaseHarness.queueAuthUser(null);
    await service.loadDownloadedEpisodes();

    expect(service.getDownloadedEpisodes()).toEqual([]);
  });

  it("loadDownloadedEpisodes surfaces query failures with a clear message", async () => {
    const service = await createService();

    mockSupabaseHarness.queueAuthUser("user-1");
    mockSupabaseHarness.queueQueryResponse("downloaded_episodes", "select", {
      data: null,
      error: { message: "db unavailable" },
    });

    await expect(service.loadDownloadedEpisodes()).rejects.toThrow(
      "Failed to load downloads: db unavailable",
    );
  });

  it("returns empty quota for anonymous users", async () => {
    const service = await createService();

    mockSupabaseHarness.queueAuthUser(null);
    const quota = await service.getStorageQuota();

    expect(quota).toEqual<StorageQuota>({
      usedBytes: 0,
      quotaBytes: 0,
      remainingBytes: 0,
      percentage: 0,
    });
  });

  it("computes storage quota fields from profile values", async () => {
    const service = await createService();
    const quotaRow = createQuotaRow({
      total_downloads_bytes: 250,
      download_quota_bytes: 1000,
    });

    mockSupabaseHarness.queueAuthUser("user-1");
    mockSupabaseHarness.queueQueryResponse("profiles", "select", {
      data: quotaRow,
      error: null,
    });

    const quota = await service.getStorageQuota();

    expect(quota).toEqual<StorageQuota>({
      usedBytes: 250,
      quotaBytes: 1000,
      remainingBytes: 750,
      percentage: 25,
    });

    const [query] = mockSupabaseHarness.getExecutedQueries();
    expect(query?.table).toBe("profiles");
    expect(query?.operation).toBe("select");
    expect(query?.single).toBe(true);
  });

  it("returns zero quota when profile row is missing", async () => {
    const service = await createService();

    mockSupabaseHarness.queueAuthUser("user-1");
    mockSupabaseHarness.queueQueryResponse("profiles", "select", {
      data: null,
      error: null,
    });

    const quota = await service.getStorageQuota();

    expect(quota).toEqual<StorageQuota>({
      usedBytes: 0,
      quotaBytes: 0,
      remainingBytes: 0,
      percentage: 0,
    });
  });

  it("canDownload rejects anonymous users", async () => {
    const service = await createService();

    mockSupabaseHarness.queueAuthUser(null);
    const result = await service.canDownload(100);

    expect(result).toEqual({ allowed: false, reason: "Not authenticated" });
  });

  it("canDownload rejects when entitlement rpc fails", async () => {
    const service = await createService();

    mockSupabaseHarness.queueAuthUser("user-1");
    mockSupabaseHarness.queueRpcResponse({
      data: null,
      error: { message: "denied" },
    });

    const result = await service.canDownload(100);

    expect(result).toEqual({
      allowed: false,
      reason: "Pro subscription required",
    });
  });

  it("canDownload rejects when storage quota is exceeded", async () => {
    const service = await createService();

    mockSupabaseHarness.queueAuthUser("user-1");
    mockSupabaseHarness.queueRpcResponse({ data: true, error: null });
    mockSupabaseHarness.queueAuthUser("user-1");
    mockSupabaseHarness.queueQueryResponse("profiles", "select", {
      data: createQuotaRow({
        total_downloads_bytes: 950,
        download_quota_bytes: 1000,
      }),
      error: null,
    });

    const result = await service.canDownload(100);

    expect(result).toEqual({
      allowed: false,
      reason: "Storage quota exceeded",
    });
  });

  it("canDownload allows when entitlement and quota checks pass", async () => {
    const service = await createService();

    mockSupabaseHarness.queueAuthUser("user-1");
    mockSupabaseHarness.queueRpcResponse({ data: true, error: null });
    mockSupabaseHarness.queueAuthUser("user-1");
    mockSupabaseHarness.queueQueryResponse("profiles", "select", {
      data: createQuotaRow({
        total_downloads_bytes: 100,
        download_quota_bytes: 1000,
      }),
      error: null,
    });

    const result = await service.canDownload(100);

    expect(result).toEqual({ allowed: true });
  });

  it("tracks download state transitions and final bookkeeping on success", async () => {
    const service = await createService();
    const episode = createEpisode({ durationSeconds: 2 });
    const insertedRow = createDownloadedEpisodeRow({
      episode_id: episode.id,
      file_size_bytes: 55,
      local_file_uri: `file://document/downloads/${episode.id}.mp3`,
    });
    const transitions: Array<DownloadProgress["status"] | "none"> = [];

    const unsubscribe = service.subscribe((state) => {
      transitions.push(state.inProgress[episode.id]?.status ?? "none");
    });

    mockSupabaseHarness.queueAuthUser("user-1");
    mockSupabaseHarness.queueRpcResponse({ data: true, error: null });
    mockSupabaseHarness.queueAuthUser("user-1");
    mockSupabaseHarness.queueQueryResponse("profiles", "select", {
      data: createQuotaRow({
        total_downloads_bytes: 0,
        download_quota_bytes: 0,
      }),
      error: null,
    });
    mockSupabaseHarness.queueAuthUser("user-1");
    mockSupabaseHarness.queueQueryResponse("downloaded_episodes", "insert", {
      data: insertedRow,
      error: null,
    });

    await service.downloadEpisode(episode);
    unsubscribe();

    expect(transitions).toContain("downloading");
    expect(transitions).toContain("completed");
    expect(transitions.at(-1)).toBe("none");
    expect(service.getProgress(episode.id)).toBeNull();
    expect(service.isDownloaded(episode.id)).toBe(true);

    const insertQuery = mockSupabaseHarness
      .getExecutedQueries()
      .find(
        (query) =>
          query.table === "downloaded_episodes" && query.operation === "insert",
      );

    expect(insertQuery).toBeDefined();
    expect(isRecord(insertQuery?.payload)).toBe(true);
    if (!isRecord(insertQuery?.payload)) {
      throw new Error("Expected insert payload to be an object");
    }

    expect(insertQuery.payload.user_id).toBe("user-1");
    expect(insertQuery.payload.episode_id).toBe(episode.id);
    expect(insertQuery.payload.local_file_uri).toBe(
      `file://document/downloads/${episode.id}.mp3`,
    );
  });

  it("marks progress as failed and deletes local file when insert fails", async () => {
    const service = await createService();
    const episode = createEpisode({ durationSeconds: 2 });
    const destinationPath = `document/downloads/${episode.id}.mp3`;

    mockSupabaseHarness.queueAuthUser("user-1");
    mockSupabaseHarness.queueRpcResponse({ data: true, error: null });
    mockSupabaseHarness.queueAuthUser("user-1");
    mockSupabaseHarness.queueQueryResponse("profiles", "select", {
      data: createQuotaRow({
        total_downloads_bytes: 0,
        download_quota_bytes: 0,
      }),
      error: null,
    });
    mockSupabaseHarness.queueAuthUser("user-1");
    mockSupabaseHarness.queueQueryResponse("downloaded_episodes", "insert", {
      data: null,
      error: { message: "insert failed" },
    });

    await expect(service.downloadEpisode(episode)).rejects.toThrow(
      "insert failed",
    );

    expect(new File(destinationPath).exists).toBe(false);
    const progress = service.getProgress(episode.id);
    expect(progress?.status).toBe("failed");
    expect(progress?.error).toBe("insert failed");
    expect(service.isDownloaded(episode.id)).toBe(false);
  });

  it("propagates download transport errors as failed progress", async () => {
    const service = await createService();
    const episode = createEpisode();
    const downloadError = new Error("network down");
    const downloadSpy = jest
      .spyOn(File, "downloadFileAsync")
      .mockRejectedValue(downloadError);

    mockSupabaseHarness.queueAuthUser("user-1");
    mockSupabaseHarness.queueRpcResponse({ data: true, error: null });
    mockSupabaseHarness.queueAuthUser("user-1");
    mockSupabaseHarness.queueQueryResponse("profiles", "select", {
      data: createQuotaRow({
        total_downloads_bytes: 0,
        download_quota_bytes: 0,
      }),
      error: null,
    });

    await expect(service.downloadEpisode(episode)).rejects.toThrow(
      "network down",
    );

    const progress = service.getProgress(episode.id);
    expect(progress?.status).toBe("failed");
    expect(progress?.error).toBe("network down");
    expect(service.isDownloaded(episode.id)).toBe(false);
    expect(downloadSpy).toHaveBeenCalledTimes(1);
  });

  it("fails when downloaded file info reports a missing file", async () => {
    const service = await createService();
    const episode = createEpisode({ durationSeconds: 2 });
    const downloadSpy = jest
      .spyOn(File, "downloadFileAsync")
      .mockImplementation(async (_url, destination) => {
        const downloadedFile = destination as File;
        downloadedFile.delete();
        return downloadedFile;
      });

    mockSupabaseHarness.queueAuthUser("user-1");
    mockSupabaseHarness.queueRpcResponse({ data: true, error: null });
    mockSupabaseHarness.queueAuthUser("user-1");
    mockSupabaseHarness.queueQueryResponse("profiles", "select", {
      data: createQuotaRow({
        total_downloads_bytes: 0,
        download_quota_bytes: 0,
      }),
      error: null,
    });

    await expect(service.downloadEpisode(episode)).rejects.toThrow(
      "Downloaded file not found",
    );

    const progress = service.getProgress(episode.id);
    expect(progress?.status).toBe("failed");
    expect(progress?.error).toBe("Downloaded file not found");
    expect(service.isDownloaded(episode.id)).toBe(false);
    expect(downloadSpy).toHaveBeenCalledTimes(1);
    expect(
      mockSupabaseHarness
        .getExecutedQueries()
        .find(
          (query) =>
            query.table === "downloaded_episodes" &&
            query.operation === "insert",
        ),
    ).toBeUndefined();
  });

  it("fails when authentication is lost after the file is downloaded", async () => {
    const service = await createService();
    const episode = createEpisode({ durationSeconds: 2 });

    mockSupabaseHarness.queueAuthUser("user-1");
    mockSupabaseHarness.queueRpcResponse({ data: true, error: null });
    mockSupabaseHarness.queueAuthUser("user-1");
    mockSupabaseHarness.queueQueryResponse("profiles", "select", {
      data: createQuotaRow({
        total_downloads_bytes: 0,
        download_quota_bytes: 0,
      }),
      error: null,
    });
    mockSupabaseHarness.queueAuthUser(null);

    await expect(service.downloadEpisode(episode)).rejects.toThrow(
      "Not authenticated",
    );

    expect(new File(`document/downloads/${episode.id}.mp3`).exists).toBe(false);
    expect(service.getProgress(episode.id)?.status).toBe("failed");
    expect(service.getProgress(episode.id)?.error).toBe("Not authenticated");
    expect(
      mockSupabaseHarness
        .getExecutedQueries()
        .find(
          (query) =>
            query.table === "downloaded_episodes" &&
            query.operation === "insert",
        ),
    ).toBeUndefined();
  });

  it("throws canDownload denial reasons and keeps bookkeeping unchanged", async () => {
    const service = await createService();
    const episode = createEpisode();

    mockSupabaseHarness.queueAuthUser(null);
    await expect(service.downloadEpisode(episode)).rejects.toThrow(
      "Not authenticated",
    );

    expect(service.getProgress(episode.id)).toBeNull();
    expect(service.isDownloaded(episode.id)).toBe(false);
  });

  it("returns early when episode is already downloaded", async () => {
    const service = await createService();
    const episode = createEpisode();
    const row = createDownloadedEpisodeRow({ episode_id: episode.id });

    await seedDownloadedEpisode(service, row);

    const authCallsBefore = mockSupabaseHarness.authGetUser.mock.calls.length;
    await service.downloadEpisode(episode);

    expect(mockSupabaseHarness.authGetUser.mock.calls.length).toBe(
      authCallsBefore,
    );
    expect(service.getDownloadedEpisodes()).toHaveLength(1);
  });

  it("deleteDownload removes local file and state for known downloads", async () => {
    const service = await createService();
    const row = createDownloadedEpisodeRow();
    const localFile = new File(row.local_file_uri);

    await seedDownloadedEpisode(service, row);
    localFile.create({ intermediates: true, overwrite: true });
    localFile.write("audio-content");

    mockSupabaseHarness.queueQueryResponse("downloaded_episodes", "delete", {
      data: null,
      error: null,
    });

    await service.deleteDownload(row.episode_id);

    expect(localFile.exists).toBe(false);
    expect(service.isDownloaded(row.episode_id)).toBe(false);

    const deleteQuery = mockSupabaseHarness
      .getExecutedQueries()
      .find(
        (query) =>
          query.table === "downloaded_episodes" && query.operation === "delete",
      );
    expect(deleteQuery?.filters).toContainEqual({
      column: "id",
      value: row.id,
    });
  });

  it("deleteDownload removes state even when the local file is already absent", async () => {
    const service = await createService();
    const row = createDownloadedEpisodeRow({
      local_file_uri: "file://document/downloads/missing-episode.mp3",
    });

    await seedDownloadedEpisode(service, row);
    expect(new File(row.local_file_uri).exists).toBe(false);

    mockSupabaseHarness.queueQueryResponse("downloaded_episodes", "delete", {
      data: null,
      error: null,
    });

    await service.deleteDownload(row.episode_id);

    expect(service.isDownloaded(row.episode_id)).toBe(false);
    const deleteQuery = mockSupabaseHarness
      .getExecutedQueries()
      .find(
        (query) =>
          query.table === "downloaded_episodes" && query.operation === "delete",
      );
    expect(deleteQuery?.filters).toContainEqual({
      column: "id",
      value: row.id,
    });
  });

  it("deleteDownload surfaces database errors and keeps in-memory mapping", async () => {
    const service = await createService();
    const row = createDownloadedEpisodeRow();
    const localFile = new File(row.local_file_uri);

    await seedDownloadedEpisode(service, row);
    localFile.create({ intermediates: true, overwrite: true });
    localFile.write("audio-content");

    mockSupabaseHarness.queueQueryResponse("downloaded_episodes", "delete", {
      data: null,
      error: new Error("delete failed") as unknown as { message: string },
    });

    await expect(service.deleteDownload(row.episode_id)).rejects.toThrow(
      "delete failed",
    );

    expect(service.isDownloaded(row.episode_id)).toBe(true);
    expect(localFile.exists).toBe(false);
  });

  it("deleteDownload wraps local file deletion errors", async () => {
    const service = await createService();
    const row = createDownloadedEpisodeRow();
    const localFile = new File(row.local_file_uri);

    await seedDownloadedEpisode(service, row);
    localFile.create({ intermediates: true, overwrite: true });
    localFile.write("audio-content");

    jest.spyOn(File.prototype, "delete").mockImplementation(() => {
      throw new Error("unlink denied");
    });

    await expect(service.deleteDownload(row.episode_id)).rejects.toThrow(
      "unlink denied",
    );
    expect(service.isDownloaded(row.episode_id)).toBe(true);
    expect(
      mockSupabaseHarness
        .getExecutedQueries()
        .find(
          (query) =>
            query.table === "downloaded_episodes" &&
            query.operation === "delete",
        ),
    ).toBeUndefined();
  });

  it("deleteDownload wraps non-error throws with a fallback message", async () => {
    const service = await createService();
    const row = createDownloadedEpisodeRow();
    const localFile = new File(row.local_file_uri);

    await seedDownloadedEpisode(service, row);
    localFile.create({ intermediates: true, overwrite: true });
    localFile.write("audio-content");

    jest.spyOn(File.prototype, "delete").mockImplementation(() => {
      throw "non-error-throw";
    });

    await expect(service.deleteDownload(row.episode_id)).rejects.toThrow(
      "Failed to delete download.",
    );
    expect(service.isDownloaded(row.episode_id)).toBe(true);
    expect(
      mockSupabaseHarness
        .getExecutedQueries()
        .find(
          (query) =>
            query.table === "downloaded_episodes" &&
            query.operation === "delete",
        ),
    ).toBeUndefined();
  });

  it("deleteDownload rejects unknown episodes", async () => {
    const service = await createService();

    await expect(service.deleteDownload("missing-episode")).rejects.toThrow(
      "Download not found.",
    );
  });

  it("markAccessed no-ops for unknown episodes", async () => {
    const service = await createService();

    await service.markAccessed("missing-episode");

    expect(
      mockSupabaseHarness
        .getExecutedQueries()
        .find(
          (query) =>
            query.table === "downloaded_episodes" &&
            query.operation === "update",
        ),
    ).toBeUndefined();
  });

  it("markAccessed no-op for unknown episodes does not notify subscribers", async () => {
    const service = await createService();
    const listener = jest.fn((_: DownloadState): void => undefined);
    const unsubscribe = service.subscribe(listener);

    await service.markAccessed("missing-episode");
    unsubscribe();

    expect(listener).not.toHaveBeenCalled();
  });

  it("markAccessed updates timestamp locally when persistence succeeds", async () => {
    const service = await createService();
    const row = createDownloadedEpisodeRow({
      last_accessed_at: "2026-01-02T00:00:00.000Z",
    });

    await seedDownloadedEpisode(service, row);

    mockSupabaseHarness.queueQueryResponse("downloaded_episodes", "update", {
      data: null,
      error: null,
    });

    await service.markAccessed(row.episode_id);

    const episode = service
      .getDownloadedEpisodes()
      .find((item) => item.episodeId === row.episode_id);
    expect(episode).toBeDefined();
    expect(episode?.lastAccessedAt).not.toBe(row.last_accessed_at);
    expect(new Date(episode?.lastAccessedAt ?? "").toString()).not.toBe(
      "Invalid Date",
    );

    const updateQuery = mockSupabaseHarness
      .getExecutedQueries()
      .find(
        (query) =>
          query.table === "downloaded_episodes" && query.operation === "update",
      );
    expect(updateQuery?.filters).toContainEqual({
      column: "id",
      value: row.id,
    });
  });

  it("markAccessed notifies subscribers with updated state when persistence succeeds", async () => {
    const service = await createService();
    const row = createDownloadedEpisodeRow({
      last_accessed_at: "2026-01-02T00:00:00.000Z",
    });
    const snapshots: string[] = [];
    const listener = jest.fn((state: DownloadState): void => {
      snapshots.push(state.downloads[row.episode_id]?.lastAccessedAt ?? "");
    });

    await seedDownloadedEpisode(service, row);
    const unsubscribe = service.subscribe(listener);

    mockSupabaseHarness.queueQueryResponse("downloaded_episodes", "update", {
      data: null,
      error: null,
    });

    await service.markAccessed(row.episode_id);
    unsubscribe();

    expect(listener).toHaveBeenCalled();
    expect(snapshots).toHaveLength(1);
    const [updatedTimestamp] = snapshots;
    expect(updatedTimestamp).toBeDefined();
    if (!updatedTimestamp) {
      throw new Error("Expected updated timestamp in listener snapshot");
    }

    expect(updatedTimestamp).not.toBe(row.last_accessed_at);
    expect(new Date(updatedTimestamp).toString()).not.toBe("Invalid Date");
  });

  it("markAccessed keeps local state unchanged when persistence fails", async () => {
    const service = await createService();
    const row = createDownloadedEpisodeRow({
      last_accessed_at: "2026-01-02T00:00:00.000Z",
    });

    await seedDownloadedEpisode(service, row);

    mockSupabaseHarness.queueQueryResponse("downloaded_episodes", "update", {
      data: null,
      error: { message: "update failed" },
    });

    await service.markAccessed(row.episode_id);

    const episode = service
      .getDownloadedEpisodes()
      .find((item) => item.episodeId === row.episode_id);
    expect(episode?.lastAccessedAt).toBe(row.last_accessed_at);
  });

  it("cleanupOldDownloads deletes least recently accessed episodes until target bytes is met", async () => {
    const service = await createService();
    const oldRow = createDownloadedEpisodeRow({
      id: "download-old",
      episode_id: "episode-old",
      file_size_bytes: 100,
      last_accessed_at: "2026-01-01T00:00:00.000Z",
    });
    const newRow = createDownloadedEpisodeRow({
      id: "download-new",
      episode_id: "episode-new",
      file_size_bytes: 300,
      last_accessed_at: "2026-01-03T00:00:00.000Z",
      local_file_uri: "file://document/downloads/episode-new.mp3",
    });

    mockSupabaseHarness.queueAuthUser("user-1");
    mockSupabaseHarness.queueQueryResponse("downloaded_episodes", "select", {
      data: [oldRow, newRow],
      error: null,
    });
    await service.loadDownloadedEpisodes();

    mockSupabaseHarness.queueQueryResponse("downloaded_episodes", "delete", {
      data: null,
      error: null,
    });
    mockSupabaseHarness.queueQueryResponse("downloaded_episodes", "delete", {
      data: null,
      error: null,
    });

    const freed = await service.cleanupOldDownloads(150);

    expect(freed).toBe(400);
    expect(service.getDownloadedEpisodes()).toEqual([]);

    const deleteQueries = mockSupabaseHarness
      .getExecutedQueries()
      .filter(
        (query) =>
          query.table === "downloaded_episodes" && query.operation === "delete",
      );
    expect(deleteQueries[0]?.filters).toContainEqual({
      column: "id",
      value: oldRow.id,
    });
    expect(deleteQueries[1]?.filters).toContainEqual({
      column: "id",
      value: newRow.id,
    });
  });

  it("cleanupOldDownloads stops once target bytes are satisfied", async () => {
    const service = await createService();
    const rowA = createDownloadedEpisodeRow({
      id: "download-a",
      episode_id: "episode-a",
      file_size_bytes: 90,
      last_accessed_at: "2026-01-01T00:00:00.000Z",
    });
    const rowB = createDownloadedEpisodeRow({
      id: "download-b",
      episode_id: "episode-b",
      file_size_bytes: 250,
      last_accessed_at: "2026-01-02T00:00:00.000Z",
      local_file_uri: "file://document/downloads/episode-b.mp3",
    });

    mockSupabaseHarness.queueAuthUser("user-1");
    mockSupabaseHarness.queueQueryResponse("downloaded_episodes", "select", {
      data: [rowA, rowB],
      error: null,
    });
    await service.loadDownloadedEpisodes();

    mockSupabaseHarness.queueQueryResponse("downloaded_episodes", "delete", {
      data: null,
      error: null,
    });

    const freed = await service.cleanupOldDownloads(50);

    expect(freed).toBe(90);
    expect(service.isDownloaded("episode-a")).toBe(false);
    expect(service.isDownloaded("episode-b")).toBe(true);
  });

  it("cleanupOldDownloads deletes oldest episodes in order and stops at an exact threshold", async () => {
    const service = await createService();
    const oldest = createDownloadedEpisodeRow({
      id: "download-oldest",
      episode_id: "episode-oldest",
      file_size_bytes: 60,
      last_accessed_at: "2026-01-01T00:00:00.000Z",
    });
    const middle = createDownloadedEpisodeRow({
      id: "download-middle",
      episode_id: "episode-middle",
      file_size_bytes: 40,
      last_accessed_at: "2026-01-02T00:00:00.000Z",
      local_file_uri: "file://document/downloads/episode-middle.mp3",
    });
    const newest = createDownloadedEpisodeRow({
      id: "download-newest",
      episode_id: "episode-newest",
      file_size_bytes: 500,
      last_accessed_at: "2026-01-03T00:00:00.000Z",
      local_file_uri: "file://document/downloads/episode-newest.mp3",
    });

    mockSupabaseHarness.queueAuthUser("user-1");
    mockSupabaseHarness.queueQueryResponse("downloaded_episodes", "select", {
      data: [newest, middle, oldest],
      error: null,
    });
    await service.loadDownloadedEpisodes();

    mockSupabaseHarness.queueQueryResponse("downloaded_episodes", "delete", {
      data: null,
      error: null,
    });
    mockSupabaseHarness.queueQueryResponse("downloaded_episodes", "delete", {
      data: null,
      error: null,
    });

    const freed = await service.cleanupOldDownloads(100);

    expect(freed).toBe(100);
    expect(service.isDownloaded(oldest.episode_id)).toBe(false);
    expect(service.isDownloaded(middle.episode_id)).toBe(false);
    expect(service.isDownloaded(newest.episode_id)).toBe(true);

    const deleteQueries = mockSupabaseHarness
      .getExecutedQueries()
      .filter(
        (query) =>
          query.table === "downloaded_episodes" && query.operation === "delete",
      );
    expect(deleteQueries).toHaveLength(2);
    expect(deleteQueries[0]?.filters).toContainEqual({
      column: "id",
      value: oldest.id,
    });
    expect(deleteQueries[1]?.filters).toContainEqual({
      column: "id",
      value: middle.id,
    });
  });

  it("cleanupOldDownloads propagates delete errors after earlier successful deletions", async () => {
    const service = await createService();
    const oldRow = createDownloadedEpisodeRow({
      id: "download-old",
      episode_id: "episode-old",
      file_size_bytes: 100,
      last_accessed_at: "2026-01-01T00:00:00.000Z",
    });
    const newerRow = createDownloadedEpisodeRow({
      id: "download-newer",
      episode_id: "episode-newer",
      file_size_bytes: 200,
      last_accessed_at: "2026-01-02T00:00:00.000Z",
      local_file_uri: "file://document/downloads/episode-newer.mp3",
    });

    mockSupabaseHarness.queueAuthUser("user-1");
    mockSupabaseHarness.queueQueryResponse("downloaded_episodes", "select", {
      data: [oldRow, newerRow],
      error: null,
    });
    await service.loadDownloadedEpisodes();

    mockSupabaseHarness.queueQueryResponse("downloaded_episodes", "delete", {
      data: null,
      error: null,
    });
    mockSupabaseHarness.queueQueryResponse("downloaded_episodes", "delete", {
      data: null,
      error: new Error("delete failed") as unknown as { message: string },
    });

    await expect(service.cleanupOldDownloads(250)).rejects.toThrow("delete failed");

    expect(service.isDownloaded(oldRow.episode_id)).toBe(false);
    expect(service.isDownloaded(newerRow.episode_id)).toBe(true);

    const deleteQueries = mockSupabaseHarness
      .getExecutedQueries()
      .filter(
        (query) =>
          query.table === "downloaded_episodes" && query.operation === "delete",
      );
    expect(deleteQueries).toHaveLength(2);
  });
});
