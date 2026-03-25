import { supabase } from "@/src/services/supabase";
import type {
  Playlist,
  PlaylistItem,
  PlaylistWithItems,
} from "@/src/types/downloads";

export class PlaylistService {
  async createPlaylist(name: string, description?: string): Promise<Playlist> {
    const { data: user } = await supabase.auth.getUser();
    if (!user.user) {
      throw new Error("Not authenticated");
    }

    const { data, error } = await supabase
      .from("playlists")
      .insert({
        user_id: user.user.id,
        name,
        description: description || null,
      })
      .select()
      .single();

    if (error) throw error;

    return {
      id: data.id,
      userId: data.user_id,
      name: data.name,
      description: data.description,
      isSystem: data.is_system,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    };
  }

  async getPlaylists(): Promise<Playlist[]> {
    const { data: user } = await supabase.auth.getUser();
    if (!user.user) return [];

    const { data, error } = await supabase
      .from("playlists")
      .select("*")
      .eq("user_id", user.user.id)
      .order("created_at", { ascending: false });

    if (error) throw error;

    return (data || []).map((row) => ({
      id: row.id,
      userId: row.user_id,
      name: row.name,
      description: row.description,
      isSystem: row.is_system,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }

  async getPlaylistWithItems(playlistId: string): Promise<PlaylistWithItems> {
    const { data: playlist, error: playlistError } = await supabase
      .from("playlists")
      .select("*")
      .eq("id", playlistId)
      .single();

    if (playlistError) throw playlistError;

    const { data: items, error: itemsError } = await supabase
      .from("playlist_items")
      .select("*")
      .eq("playlist_id", playlistId)
      .order("position");

    if (itemsError) throw itemsError;

    return {
      id: playlist.id,
      userId: playlist.user_id,
      name: playlist.name,
      description: playlist.description,
      isSystem: playlist.is_system,
      createdAt: playlist.created_at,
      updatedAt: playlist.updated_at,
      items: (items || []).map((item) => ({
        playlistId: item.playlist_id,
        episodeId: item.episode_id,
        position: item.position,
        addedAt: item.added_at,
      })),
      episodeCount: items?.length || 0,
    };
  }

  async addToPlaylist(playlistId: string, episodeId: string): Promise<void> {
    const { data: items } = await supabase
      .from("playlist_items")
      .select("position")
      .eq("playlist_id", playlistId)
      .order("position", { ascending: false })
      .limit(1);

    const lastItem = items && items.length > 0 ? items[0] : null;
    const nextPosition = lastItem ? lastItem.position + 1 : 0;

    const { error } = await supabase
      .from("playlist_items")
      .insert({
        playlist_id: playlistId,
        episode_id: episodeId,
        position: nextPosition,
      });

    if (error) throw error;
  }

  async removeFromPlaylist(playlistId: string, episodeId: string): Promise<void> {
    const { error } = await supabase
      .from("playlist_items")
      .delete()
      .eq("playlist_id", playlistId)
      .eq("episode_id", episodeId);

    if (error) throw error;
  }

  async deletePlaylist(playlistId: string): Promise<void> {
    const { error } = await supabase
      .from("playlists")
      .delete()
      .eq("id", playlistId);

    if (error) throw error;
  }

  async updatePlaylist(playlistId: string, updates: { name?: string; description?: string }): Promise<void> {
    const { error } = await supabase
      .from("playlists")
      .update(updates)
      .eq("id", playlistId);

    if (error) throw error;
  }

  async reorderPlaylist(playlistId: string, episodeId: string, newPosition: number): Promise<void> {
    const { error } = await supabase
      .from("playlist_items")
      .update({ position: newPosition })
      .eq("playlist_id", playlistId)
      .eq("episode_id", episodeId);

    if (error) throw error;
  }
}

export const playlistService = new PlaylistService();
