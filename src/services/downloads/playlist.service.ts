import { mapEpisodeRow } from "@/src/services/audio.service";
import { supabase } from "@/src/services/supabase";
import type { Playlist, PlaylistItem, PlaylistUpdate, PlaylistWithItems } from "@/src/types/downloads";
import type { EpisodeRow } from "@/src/types/supabase";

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
  episodes?: unknown;
}

interface PlaylistMutationRow {
  name?: string;
  description?: string | null;
  updated_at?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object";
}

function parsePlaylistRow(value: unknown): PlaylistRow | null {
  if (!isRecord(value)) {
    return null;
  }

  const descriptionCandidate = value.description;
  if (descriptionCandidate !== null && typeof descriptionCandidate !== "string") {
    return null;
  }

  if (
    typeof value.id !== "string" ||
    typeof value.user_id !== "string" ||
    typeof value.name !== "string" ||
    typeof value.is_system !== "boolean" ||
    typeof value.created_at !== "string" ||
    typeof value.updated_at !== "string"
  ) {
    return null;
  }

  return {
    id: value.id,
    user_id: value.user_id,
    name: value.name,
    description: descriptionCandidate,
    is_system: value.is_system,
    created_at: value.created_at,
    updated_at: value.updated_at,
  };
}

function parsePlaylistItemRow(value: unknown): PlaylistItemRow | null {
  if (!isRecord(value)) {
    return null;
  }

  if (
    typeof value.playlist_id !== "string" ||
    typeof value.episode_id !== "string" ||
    typeof value.position !== "number" ||
    typeof value.added_at !== "string"
  ) {
    return null;
  }

  return {
    playlist_id: value.playlist_id,
    episode_id: value.episode_id,
    position: value.position,
    added_at: value.added_at,
    ...("episodes" in value ? { episodes: value.episodes } : {}),
  };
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

function mapPlaylistRow(row: PlaylistRow): Playlist {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    description: row.description,
    isSystem: row.is_system,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapPlaylistItemRow(row: PlaylistItemRow): PlaylistItem {
  const nestedEpisode = Array.isArray(row.episodes) ? row.episodes[0] : row.episodes;
  const episode = isEpisodeRow(nestedEpisode) ? mapEpisodeRow(nestedEpisode) : null;

  return {
    playlistId: row.playlist_id,
    episodeId: row.episode_id,
    position: row.position,
    addedAt: row.added_at,
    ...(episode ? { episode } : {}),
  };
}

function normalizeDescription(description: string | null | undefined): string | null {
  if (typeof description !== "string") {
    return null;
  }

  const trimmed = description.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parsePositionFromRows(rows: unknown[] | null): number {
  if (!rows || rows.length === 0) {
    return 0;
  }

  const firstRow = rows[0];
  if (!isRecord(firstRow) || typeof firstRow.position !== "number" || !Number.isFinite(firstRow.position)) {
    return 0;
  }

  return Math.max(0, Math.floor(firstRow.position) + 1);
}

export class PlaylistService {
  async createPlaylist(params: { userId: string; name: string; description?: string | null }): Promise<Playlist> {
    const trimmedName = params.name.trim();
    if (trimmedName.length === 0) {
      throw new Error("Playlist name is required.");
    }

    const { data, error } = await supabase
      .from("playlists")
      .insert({
        user_id: params.userId,
        name: trimmedName,
        description: normalizeDescription(params.description),
        is_system: false,
      })
      .select("*")
      .single();

    if (error) {
      throw new Error(error.message);
    }

    const parsedPlaylist = parsePlaylistRow(data);
    if (!parsedPlaylist) {
      throw new Error("Failed to parse created playlist.");
    }

    return mapPlaylistRow(parsedPlaylist);
  }

  async getPlaylists(userId: string): Promise<Playlist[]> {
    const { data, error } = await supabase
      .from("playlists")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });

    if (error) {
      throw new Error(error.message);
    }

    const playlists: Playlist[] = [];
    for (const row of data ?? []) {
      const parsedPlaylist = parsePlaylistRow(row);
      if (!parsedPlaylist) {
        throw new Error("Failed to parse playlist list.");
      }
      playlists.push(mapPlaylistRow(parsedPlaylist));
    }

    return playlists;
  }

  async getPlaylistWithItems(playlistId: string): Promise<PlaylistWithItems> {
    const { data: playlistData, error: playlistError } = await supabase
      .from("playlists")
      .select("*")
      .eq("id", playlistId)
      .single();

    if (playlistError) {
      throw new Error(playlistError.message);
    }

    const parsedPlaylist = parsePlaylistRow(playlistData);
    if (!parsedPlaylist) {
      throw new Error("Failed to parse playlist details.");
    }

    const { data: itemRows, error: itemsError } = await supabase
      .from("playlist_items")
      .select("playlist_id, episode_id, position, added_at, episodes(*)")
      .eq("playlist_id", playlistId)
      .order("position");

    if (itemsError) {
      throw new Error(itemsError.message);
    }

    const items: PlaylistItem[] = [];
    for (const row of itemRows ?? []) {
      const parsedItem = parsePlaylistItemRow(row);
      if (!parsedItem) {
        throw new Error("Failed to parse playlist item.");
      }
      items.push(mapPlaylistItemRow(parsedItem));
    }

    return {
      ...mapPlaylistRow(parsedPlaylist),
      items,
      episodeCount: items.length,
    };
  }

  async addToPlaylist(playlistId: string, episodeId: string): Promise<void> {
    const { data: existingRows, error: existingError } = await supabase
      .from("playlist_items")
      .select("position")
      .eq("playlist_id", playlistId)
      .eq("episode_id", episodeId)
      .limit(1);

    if (existingError) {
      throw new Error(existingError.message);
    }

    if ((existingRows ?? []).length > 0) {
      return;
    }

    const { data: orderedRows, error: orderedRowsError } = await supabase
      .from("playlist_items")
      .select("position")
      .eq("playlist_id", playlistId)
      .order("position", { ascending: false })
      .limit(1);

    if (orderedRowsError) {
      throw new Error(orderedRowsError.message);
    }

    const nextPosition = parsePositionFromRows(orderedRows ?? null);
    const { error } = await supabase.from("playlist_items").insert({
      playlist_id: playlistId,
      episode_id: episodeId,
      position: nextPosition,
    });

    if (error) {
      throw new Error(error.message);
    }
  }

  async removeFromPlaylist(playlistId: string, episodeId: string): Promise<void> {
    const { error } = await supabase
      .from("playlist_items")
      .delete()
      .eq("playlist_id", playlistId)
      .eq("episode_id", episodeId);

    if (error) {
      throw new Error(error.message);
    }
  }

  async deletePlaylist(playlistId: string): Promise<void> {
    const { error } = await supabase.from("playlists").delete().eq("id", playlistId);

    if (error) {
      throw new Error(error.message);
    }
  }

  async updatePlaylist(playlistId: string, updates: PlaylistUpdate): Promise<void> {
    const payload: PlaylistMutationRow = {
      updated_at: new Date().toISOString(),
    };

    if (typeof updates.name === "string") {
      const trimmedName = updates.name.trim();
      if (trimmedName.length === 0) {
        throw new Error("Playlist name is required.");
      }
      payload.name = trimmedName;
    }

    if (typeof updates.description !== "undefined") {
      payload.description = normalizeDescription(updates.description);
    }

    const { error } = await supabase.from("playlists").update(payload).eq("id", playlistId);

    if (error) {
      throw new Error(error.message);
    }
  }

  async reorderPlaylist(playlistId: string, episodeId: string, newPosition: number): Promise<void> {
    if (!Number.isFinite(newPosition) || newPosition < 0) {
      throw new Error("Playlist position must be a non-negative number.");
    }

    const normalizedPosition = Math.floor(newPosition);
    const { error } = await supabase
      .from("playlist_items")
      .update({ position: normalizedPosition })
      .eq("playlist_id", playlistId)
      .eq("episode_id", episodeId);

    if (error) {
      throw new Error(error.message);
    }
  }
}

export const playlistService = new PlaylistService();
