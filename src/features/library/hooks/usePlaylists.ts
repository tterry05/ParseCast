import { useCallback, useMemo, useState } from "react";

import { playlistService } from "@/src/services";
import { useUserStore } from "@/src/store";
import type { PlaylistWithItems } from "@/src/types/downloads";

function toError(error: unknown, fallback: string): Error {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error;
  }

  return new Error(fallback);
}

function sortPlaylists(playlists: PlaylistWithItems[]): PlaylistWithItems[] {
  return [...playlists].sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

export interface PlaylistsState {
  loading: boolean;
  playlists: PlaylistWithItems[];
  errorMessage: string | null;
  refresh: () => Promise<void>;
  createPlaylist: (name: string, description?: string) => Promise<void>;
  updatePlaylist: (playlistId: string, updates: { name?: string; description?: string | null }) => Promise<void>;
  deletePlaylist: (playlistId: string) => Promise<void>;
  addEpisodeToPlaylist: (playlistId: string, episodeId: string) => Promise<void>;
  removeEpisodeFromPlaylist: (playlistId: string, episodeId: string) => Promise<void>;
}

export function usePlaylists(): PlaylistsState {
  const userId = useUserStore((state) => state.userId);
  const isAnonymous = useUserStore((state) => state.isAnonymous);
  const [loading, setLoading] = useState(false);
  const [playlists, setPlaylists] = useState<PlaylistWithItems[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const ensureAuthenticated = useCallback((): string => {
    if (!userId || isAnonymous) {
      throw new Error("Sign in with email to manage playlists.");
    }

    return userId;
  }, [isAnonymous, userId]);

  const loadAllPlaylists = useCallback(async (resolvedUserId: string): Promise<PlaylistWithItems[]> => {
    const userPlaylists = await playlistService.getPlaylists(resolvedUserId);
    if (userPlaylists.length === 0) {
      return [];
    }

    const detailedPlaylists = await Promise.all(
      userPlaylists.map((playlist) => playlistService.getPlaylistWithItems(playlist.id))
    );

    return sortPlaylists(detailedPlaylists);
  }, []);

  const upsertPlaylist = useCallback((playlist: PlaylistWithItems) => {
    setPlaylists((current) => {
      const next = [...current];
      const existingIndex = next.findIndex((candidate) => candidate.id === playlist.id);
      if (existingIndex >= 0) {
        next[existingIndex] = playlist;
      } else {
        next.push(playlist);
      }
      return sortPlaylists(next);
    });
  }, []);

  const refresh = useCallback(async () => {
    if (!userId || isAnonymous) {
      setPlaylists([]);
      setErrorMessage(null);
      return;
    }

    setLoading(true);
    setErrorMessage(null);
    try {
      const nextPlaylists = await loadAllPlaylists(userId);
      setPlaylists(nextPlaylists);
    } catch (error) {
      setErrorMessage(toError(error, "Failed to load playlists.").message);
    } finally {
      setLoading(false);
    }
  }, [isAnonymous, loadAllPlaylists, userId]);

  const createPlaylist = useCallback(
    async (name: string, description?: string) => {
      const resolvedUserId = ensureAuthenticated();
      setLoading(true);
      setErrorMessage(null);
      try {
        const createdPlaylist = await playlistService.createPlaylist({
          userId: resolvedUserId,
          name,
          ...(typeof description === "undefined" ? {} : { description }),
        });
        const detailedPlaylist = await playlistService.getPlaylistWithItems(createdPlaylist.id);
        upsertPlaylist(detailedPlaylist);
      } catch (error) {
        const resolvedError = toError(error, "Failed to create playlist.");
        setErrorMessage(resolvedError.message);
        throw resolvedError;
      } finally {
        setLoading(false);
      }
    },
    [ensureAuthenticated, upsertPlaylist]
  );

  const updatePlaylist = useCallback(
    async (playlistId: string, updates: { name?: string; description?: string | null }) => {
      ensureAuthenticated();
      setLoading(true);
      setErrorMessage(null);
      try {
        await playlistService.updatePlaylist(playlistId, updates);
        const refreshedPlaylist = await playlistService.getPlaylistWithItems(playlistId);
        upsertPlaylist(refreshedPlaylist);
      } catch (error) {
        const resolvedError = toError(error, "Failed to update playlist.");
        setErrorMessage(resolvedError.message);
        throw resolvedError;
      } finally {
        setLoading(false);
      }
    },
    [ensureAuthenticated, upsertPlaylist]
  );

  const deletePlaylist = useCallback(
    async (playlistId: string) => {
      ensureAuthenticated();
      setLoading(true);
      setErrorMessage(null);
      try {
        await playlistService.deletePlaylist(playlistId);
        setPlaylists((current) => current.filter((playlist) => playlist.id !== playlistId));
      } catch (error) {
        const resolvedError = toError(error, "Failed to delete playlist.");
        setErrorMessage(resolvedError.message);
        throw resolvedError;
      } finally {
        setLoading(false);
      }
    },
    [ensureAuthenticated]
  );

  const addEpisodeToPlaylist = useCallback(
    async (playlistId: string, episodeId: string) => {
      ensureAuthenticated();
      setLoading(true);
      setErrorMessage(null);
      try {
        await playlistService.addToPlaylist(playlistId, episodeId);
        const refreshedPlaylist = await playlistService.getPlaylistWithItems(playlistId);
        upsertPlaylist(refreshedPlaylist);
      } catch (error) {
        const resolvedError = toError(error, "Failed to add episode to playlist.");
        setErrorMessage(resolvedError.message);
        throw resolvedError;
      } finally {
        setLoading(false);
      }
    },
    [ensureAuthenticated, upsertPlaylist]
  );

  const removeEpisodeFromPlaylist = useCallback(
    async (playlistId: string, episodeId: string) => {
      ensureAuthenticated();
      setLoading(true);
      setErrorMessage(null);
      try {
        await playlistService.removeFromPlaylist(playlistId, episodeId);
        const refreshedPlaylist = await playlistService.getPlaylistWithItems(playlistId);
        upsertPlaylist(refreshedPlaylist);
      } catch (error) {
        const resolvedError = toError(error, "Failed to remove episode from playlist.");
        setErrorMessage(resolvedError.message);
        throw resolvedError;
      } finally {
        setLoading(false);
      }
    },
    [ensureAuthenticated, upsertPlaylist]
  );

  return useMemo(
    () => ({
      loading,
      playlists,
      errorMessage,
      refresh,
      createPlaylist,
      updatePlaylist,
      deletePlaylist,
      addEpisodeToPlaylist,
      removeEpisodeFromPlaylist,
    }),
    [
      addEpisodeToPlaylist,
      createPlaylist,
      deletePlaylist,
      errorMessage,
      loading,
      playlists,
      refresh,
      removeEpisodeFromPlaylist,
      updatePlaylist,
    ]
  );
}
