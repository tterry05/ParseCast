import type { SupabaseHarness } from "@/test/mocks/supabase-harness";
import { PlaylistService } from "@/src/services/downloads/playlist.service";
import type { Playlist, PlaylistWithItems } from "@/src/types/downloads";

interface SupabaseMockModule {
  __harness: SupabaseHarness;
}

interface PlaylistRow {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  is_system: boolean;
  created_at: string;
  updated_at: string;
}

interface PlaylistItemRow {
  playlist_id: string;
  episode_id: string;
  position: number;
  added_at: string;
}

jest.mock("@/src/services/supabase", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { createSupabaseHarness } = require(
    "@/test/mocks/supabase-harness"
  ) as typeof import("@/test/mocks/supabase-harness");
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
  "@/src/services/supabase"
) as SupabaseMockModule;

function createPlaylistRow(overrides: Partial<PlaylistRow> = {}): PlaylistRow {
  return {
    id: "playlist-1",
    user_id: "user-1",
    name: "Favorites",
    description: "Best episodes",
    is_system: false,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-02T00:00:00.000Z",
    ...overrides,
  };
}

function createPlaylistItemRow(overrides: Partial<PlaylistItemRow> = {}): PlaylistItemRow {
  return {
    playlist_id: "playlist-1",
    episode_id: "episode-1",
    position: 0,
    added_at: "2026-01-03T00:00:00.000Z",
    ...overrides,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

describe("playlist.service", () => {
  let service: PlaylistService;

  beforeEach(() => {
    mockSupabaseHarness.reset();
    service = new PlaylistService();
  });

  it("createPlaylist requires authentication", async () => {
    mockSupabaseHarness.queueAuthUser(null);

    await expect(service.createPlaylist("Name")).rejects.toThrow("Not authenticated");
  });

  it("createPlaylist inserts and maps playlist row", async () => {
    const row = createPlaylistRow({ description: null });

    mockSupabaseHarness.queueAuthUser(row.user_id);
    mockSupabaseHarness.queueQueryResponse("playlists", "insert", {
      data: row,
      error: null,
    });

    const result = await service.createPlaylist(row.name);

    expect(result).toEqual<Playlist>({
      id: row.id,
      userId: row.user_id,
      name: row.name,
      description: row.description,
      isSystem: row.is_system,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    });

    const [query] = mockSupabaseHarness.getExecutedQueries();
    expect(query?.table).toBe("playlists");
    expect(query?.operation).toBe("insert");
    expect(query?.single).toBe(true);
    expect(isRecord(query?.payload)).toBe(true);
    if (!isRecord(query?.payload)) {
      throw new Error("Expected payload to be object");
    }
    expect(query.payload.user_id).toBe(row.user_id);
    expect(query.payload.name).toBe(row.name);
    expect(query.payload.description).toBeNull();
  });

  it("getPlaylists returns empty list for anonymous user", async () => {
    mockSupabaseHarness.queueAuthUser(null);

    const result = await service.getPlaylists();

    expect(result).toEqual([]);
  });

  it("getPlaylists maps rows and requests descending created_at order", async () => {
    const rowA = createPlaylistRow({ id: "playlist-a", name: "A" });
    const rowB = createPlaylistRow({ id: "playlist-b", name: "B" });

    mockSupabaseHarness.queueAuthUser("user-1");
    mockSupabaseHarness.queueQueryResponse("playlists", "select", {
      data: [rowA, rowB],
      error: null,
    });

    const result = await service.getPlaylists();

    expect(result).toEqual<Playlist[]>([
      {
        id: rowA.id,
        userId: rowA.user_id,
        name: rowA.name,
        description: rowA.description,
        isSystem: rowA.is_system,
        createdAt: rowA.created_at,
        updatedAt: rowA.updated_at,
      },
      {
        id: rowB.id,
        userId: rowB.user_id,
        name: rowB.name,
        description: rowB.description,
        isSystem: rowB.is_system,
        createdAt: rowB.created_at,
        updatedAt: rowB.updated_at,
      },
    ]);

    const [query] = mockSupabaseHarness.getExecutedQueries();
    expect(query?.orders).toContainEqual({ column: "created_at", ascending: false });
  });

  it("getPlaylistWithItems maps playlist and item rows", async () => {
    const playlistRow = createPlaylistRow();
    const itemA = createPlaylistItemRow({ episode_id: "episode-1", position: 0 });
    const itemB = createPlaylistItemRow({ episode_id: "episode-2", position: 1 });

    mockSupabaseHarness.queueQueryResponse("playlists", "select", {
      data: playlistRow,
      error: null,
    });
    mockSupabaseHarness.queueQueryResponse("playlist_items", "select", {
      data: [itemA, itemB],
      error: null,
    });

    const result = await service.getPlaylistWithItems(playlistRow.id);

    expect(result).toEqual<PlaylistWithItems>({
      id: playlistRow.id,
      userId: playlistRow.user_id,
      name: playlistRow.name,
      description: playlistRow.description,
      isSystem: playlistRow.is_system,
      createdAt: playlistRow.created_at,
      updatedAt: playlistRow.updated_at,
      items: [
        {
          playlistId: itemA.playlist_id,
          episodeId: itemA.episode_id,
          position: itemA.position,
          addedAt: itemA.added_at,
        },
        {
          playlistId: itemB.playlist_id,
          episodeId: itemB.episode_id,
          position: itemB.position,
          addedAt: itemB.added_at,
        },
      ],
      episodeCount: 2,
    });

    const [, itemsQuery] = mockSupabaseHarness.getExecutedQueries();
    expect(itemsQuery?.orders).toContainEqual({ column: "position", ascending: true });
  });

  it("addToPlaylist appends after the highest existing position", async () => {
    const playlistId = "playlist-1";
    const episodeId = "episode-next";

    mockSupabaseHarness.queueQueryResponse("playlist_items", "select", {
      data: [{ position: 4 }],
      error: null,
    });
    mockSupabaseHarness.queueQueryResponse("playlist_items", "insert", {
      data: null,
      error: null,
    });

    await service.addToPlaylist(playlistId, episodeId);

    const [, insertQuery] = mockSupabaseHarness.getExecutedQueries();
    expect(isRecord(insertQuery?.payload)).toBe(true);
    if (!isRecord(insertQuery?.payload)) {
      throw new Error("Expected payload to be object");
    }
    expect(insertQuery.payload).toEqual({
      playlist_id: playlistId,
      episode_id: episodeId,
      position: 5,
    });
  });

  it("addToPlaylist starts at position zero when playlist is empty", async () => {
    mockSupabaseHarness.queueQueryResponse("playlist_items", "select", {
      data: [],
      error: null,
    });
    mockSupabaseHarness.queueQueryResponse("playlist_items", "insert", {
      data: null,
      error: null,
    });

    await service.addToPlaylist("playlist-1", "episode-1");

    const [, insertQuery] = mockSupabaseHarness.getExecutedQueries();
    expect(isRecord(insertQuery?.payload)).toBe(true);
    if (!isRecord(insertQuery?.payload)) {
      throw new Error("Expected payload to be object");
    }
    expect(insertQuery.payload.position).toBe(0);
  });

  it("removeFromPlaylist applies both playlist and episode filters", async () => {
    mockSupabaseHarness.queueQueryResponse("playlist_items", "delete", {
      data: null,
      error: null,
    });

    await service.removeFromPlaylist("playlist-1", "episode-1");

    const [query] = mockSupabaseHarness.getExecutedQueries();
    expect(query?.filters).toContainEqual({ column: "playlist_id", value: "playlist-1" });
    expect(query?.filters).toContainEqual({ column: "episode_id", value: "episode-1" });
  });

  it("deletePlaylist targets playlist id", async () => {
    mockSupabaseHarness.queueQueryResponse("playlists", "delete", {
      data: null,
      error: null,
    });

    await service.deletePlaylist("playlist-42");

    const [query] = mockSupabaseHarness.getExecutedQueries();
    expect(query?.filters).toContainEqual({ column: "id", value: "playlist-42" });
  });

  it("updatePlaylist forwards partial updates", async () => {
    mockSupabaseHarness.queueQueryResponse("playlists", "update", {
      data: null,
      error: null,
    });

    await service.updatePlaylist("playlist-7", { name: "Renamed" });

    const [query] = mockSupabaseHarness.getExecutedQueries();
    expect(query?.operation).toBe("update");
    expect(query?.payload).toEqual({ name: "Renamed" });
    expect(query?.filters).toContainEqual({ column: "id", value: "playlist-7" });
  });

  it("reorderPlaylist updates targeted item position", async () => {
    mockSupabaseHarness.queueQueryResponse("playlist_items", "update", {
      data: null,
      error: null,
    });

    await service.reorderPlaylist("playlist-8", "episode-9", 3);

    const [query] = mockSupabaseHarness.getExecutedQueries();
    expect(query?.payload).toEqual({ position: 3 });
    expect(query?.filters).toContainEqual({ column: "playlist_id", value: "playlist-8" });
    expect(query?.filters).toContainEqual({ column: "episode_id", value: "episode-9" });
  });

  it("propagates playlist fetch errors", async () => {
    mockSupabaseHarness.queueQueryResponse("playlists", "select", {
      data: null,
      error: { message: "playlist fetch failed" },
    });

    await expect(service.getPlaylistWithItems("playlist-1")).rejects.toEqual({
      message: "playlist fetch failed",
    });
  });

  it("propagates playlist item fetch errors", async () => {
    const playlistRow = createPlaylistRow();

    mockSupabaseHarness.queueQueryResponse("playlists", "select", {
      data: playlistRow,
      error: null,
    });
    mockSupabaseHarness.queueQueryResponse("playlist_items", "select", {
      data: null,
      error: { message: "items fetch failed" },
    });

    await expect(service.getPlaylistWithItems(playlistRow.id)).rejects.toEqual({
      message: "items fetch failed",
    });
  });

  it("propagates insert errors when adding to playlist", async () => {
    mockSupabaseHarness.queueQueryResponse("playlist_items", "select", {
      data: [{ position: 1 }],
      error: null,
    });
    mockSupabaseHarness.queueQueryResponse("playlist_items", "insert", {
      data: null,
      error: { message: "insert failed" },
    });

    await expect(service.addToPlaylist("playlist-1", "episode-1")).rejects.toEqual({
      message: "insert failed",
    });
  });

  it("propagates supabase errors from mutate operations", async () => {
    mockSupabaseHarness.queueQueryResponse("playlist_items", "delete", {
      data: null,
      error: { message: "remove failed" },
    });
    await expect(service.removeFromPlaylist("playlist-1", "episode-1")).rejects.toEqual({
      message: "remove failed",
    });

    mockSupabaseHarness.queueQueryResponse("playlists", "delete", {
      data: null,
      error: { message: "delete failed" },
    });
    await expect(service.deletePlaylist("playlist-1")).rejects.toEqual({
      message: "delete failed",
    });

    mockSupabaseHarness.queueQueryResponse("playlists", "update", {
      data: null,
      error: { message: "update failed" },
    });
    await expect(service.updatePlaylist("playlist-1", { name: "Renamed" })).rejects.toEqual({
      message: "update failed",
    });

    mockSupabaseHarness.queueQueryResponse("playlist_items", "update", {
      data: null,
      error: { message: "reorder failed" },
    });
    await expect(service.reorderPlaylist("playlist-1", "episode-1", 2)).rejects.toEqual({
      message: "reorder failed",
    });
  });
});
