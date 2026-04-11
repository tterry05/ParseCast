import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { TrackRow } from "@/src/components/ui/TrackRow";
import { isAccountTabAvailable, resolveAccountEntryRoute } from "@/src/features/auth";
import { useDownloads } from "@/src/features/downloads";
import { useLibrary, usePlaylists } from "@/src/features/library";
import { useAppDialog } from "@/src/hooks/useAppDialog";
import { useColorScheme } from "@/src/hooks/useColorScheme";
import { subredditIconService } from "@/src/services";
import { useAudioStore, useUserStore } from "@/src/store";
import { colors, spacing, type AppPalette } from "@/src/theme";
import type { Episode, GenerationJobListItem } from "@/src/types";
import type { DownloadedEpisode, PlaylistWithItems } from "@/src/types/downloads";
import type { MonetizationState } from "@/src/types/monetization";
import type { UserProfile } from "@/src/types/profile";
import { createClientLogger } from "@/src/utils/client-logger";

function truncateTitle(title: string): string {
  return title.length > 56 ? `${title.slice(0, 55).trimEnd()}…` : title;
}

function durationLabel(seconds: number | null): string {
  if (!seconds || seconds <= 0) {
    return "0m";
  }
  return `${Math.max(1, Math.round(seconds / 60))}m`;
}

function trimSubredditLabel(subreddit: string): string {
  if (!subreddit) {
    return "r/unknown";
  }
  return subreddit.startsWith("r/") ? subreddit : `r/${subreddit}`;
}

function generationModeLabel(generationMode: Episode["generationMode"]): string {
  return generationMode === "podcast" ? "Podcast" : "Narration";
}

function pendingStatusLabel(status: GenerationJobListItem["status"]): string {
  if (status === "in_progress") {
    return "In progress";
  }

  return "Pending";
}

function pendingSourceLabel(canonicalUrl: string): string {
  try {
    const parsed = new URL(canonicalUrl);
    const subredditMatch = parsed.pathname.match(/\/r\/([^/]+)/i);
    if (subredditMatch?.[1]) {
      return `r/${subredditMatch[1]}`;
    }

    return parsed.hostname.replace(/^www\./i, "");
  } catch {
    return "Reddit";
  }
}

function hasPlaylistEntitlement(
  profile: UserProfile | null,
  monetization: MonetizationState | null | undefined,
  isAnonymous: boolean
): boolean {
  if (isAnonymous) {
    return false;
  }

  return Boolean(
    profile?.planTier === "pro" ||
      profile?.role === "admin" ||
      profile?.role === "owner" ||
      monetization?.planTier === "pro" ||
      monetization?.entitlements?.proAccess === "active"
  );
}

type LibraryRoute = "/(tabs)/account" | "/(tabs)/settings" | "/player" | "/(modals)/paywall";
type LibraryTab = "episodes" | "downloads" | "playlists";

const PAYWALL_ROUTE: LibraryRoute = "/(modals)/paywall";
const logger = createClientLogger("library-screen");
const LIBRARY_ROW_HIT_SLOP = 8;
const LIBRARY_PLAY_BUTTON_HIT_SLOP = 12;
const LIBRARY_PLAY_BUTTON_SIZE = 48;
const LIBRARY_PLAY_ICON_SIZE = 24;
const PLAYLIST_ROW_HIT_SLOP = 8;
const PLAYLIST_PLAY_BUTTON_HIT_SLOP = 10;
const PLAYLIST_PLAY_BUTTON_SIZE = 40;
const PLAYLIST_PLAY_ICON_SIZE = 20;
const LIBRARY_QUEUE_AUTO_REFRESH_MS = 10_000;

function navigateWithLogging(route: LibraryRoute, source: string): void {
  logger.debug("navigation.tap", {
    source,
    targetRoute: route,
  });
  router.push(route);
}

export default function LibraryScreen() {
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme();
  const palette = colorScheme === "dark" ? colors.dark : colors.light;
  const styles = useMemo(() => createStyles(palette), [palette]);
  const dialog = useAppDialog();

  const {
    loading: episodesLoading,
    episodes,
    pendingGenerations,
    errorMessage: episodesErrorMessage,
    refresh: refreshEpisodes,
    removeEpisode,
  } = useLibrary();
  const {
    loading: playlistsLoading,
    playlists,
    errorMessage: playlistsErrorMessage,
    refresh: refreshPlaylists,
    createPlaylist,
    updatePlaylist,
    deletePlaylist,
    addEpisodeToPlaylist,
    removeEpisodeFromPlaylist,
  } = usePlaylists();
  const {
    downloads,
    loading: downloadsLoading,
    errorMessage: downloadsErrorMessage,
    refresh: refreshDownloads,
    removeDownload: removeOfflineDownload,
    resolvePlaybackEpisode,
  } = useDownloads();
  const setCurrentEpisode = useAudioStore((state) => state.setCurrentEpisode);
  const currentEpisode = useAudioStore((state) => state.currentEpisode);
  const isAnonymous = useUserStore((state) => state.isAnonymous);
  const readOnlyModeEnabled = useUserStore((state) => state.safetyToggles.readOnlyModeEnabled);
  const profile = useUserStore((state) => state.profile);
  const monetization = useUserStore((state) => state.monetization);
  const accountTabEnabled = useUserStore((state) => state.safetyToggles.accountTabEnabled);
  const routeParams = useLocalSearchParams<{ cacheHitSync?: string | string[]; generationQueuedSync?: string | string[] }>();
  const [activeTab, setActiveTab] = useState<LibraryTab>("episodes");
  const [localError, setLocalError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [playlistNameInput, setPlaylistNameInput] = useState("");
  const [playlistDescriptionInput, setPlaylistDescriptionInput] = useState("");
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [editingPlaylistId, setEditingPlaylistId] = useState<string | null>(null);
  const [editingPlaylistName, setEditingPlaylistName] = useState("");
  const [editingPlaylistDescription, setEditingPlaylistDescription] = useState("");
  const lastHandledCacheHitSyncTokenRef = useRef<string | null>(null);
  const lastHandledQueuedSyncTokenRef = useRef<string | null>(null);
  const previousPendingIdsRef = useRef<Set<string> | null>(null);
  const previousEpisodeIdsRef = useRef<Set<string> | null>(null);
  const accountRouteAvailable = isAccountTabAvailable(accountTabEnabled);
  const accountRoute: LibraryRoute = resolveAccountEntryRoute(accountTabEnabled);
  const hasPlaylistAccess = hasPlaylistEntitlement(profile, monetization, isAnonymous);
  const hasDownloadAccess = hasPlaylistAccess;

  const episodeLookup = useMemo(() => {
    const lookup = new Map<string, Episode>();
    for (const episode of episodes) {
      lookup.set(episode.id, episode);
    }
    for (const download of downloads) {
      lookup.set(download.episode.id, download.episode);
    }
    for (const playlist of playlists) {
      for (const playlistItem of playlist.items) {
        if (playlistItem.episode) {
          lookup.set(playlistItem.episode.id, playlistItem.episode);
        }
      }
    }
    return lookup;
  }, [downloads, episodes, playlists]);

  useFocusEffect(
    useCallback(() => {
      void refreshEpisodes();
      void refreshPlaylists();
      void refreshDownloads();
    }, [refreshDownloads, refreshEpisodes, refreshPlaylists])
  );

  const cacheHitSyncToken = useMemo(() => {
    const rawValue = routeParams.cacheHitSync;
    if (Array.isArray(rawValue)) {
      return rawValue[0] ?? null;
    }
    return rawValue ?? null;
  }, [routeParams.cacheHitSync]);

  const queuedSyncToken = useMemo(() => {
    const rawValue = routeParams.generationQueuedSync;
    if (Array.isArray(rawValue)) {
      return rawValue[0] ?? null;
    }
    return rawValue ?? null;
  }, [routeParams.generationQueuedSync]);

  useEffect(() => {
    if (!cacheHitSyncToken || lastHandledCacheHitSyncTokenRef.current === cacheHitSyncToken) {
      return;
    }

    lastHandledCacheHitSyncTokenRef.current = cacheHitSyncToken;
    setStatusMessage("Cache-hit episode synced to your library.");
    void refreshEpisodes();
  }, [cacheHitSyncToken, refreshEpisodes]);

  useEffect(() => {
    if (!queuedSyncToken || lastHandledQueuedSyncTokenRef.current === queuedSyncToken) {
      return;
    }

    lastHandledQueuedSyncTokenRef.current = queuedSyncToken;
    setStatusMessage("Generation queued. We'll let you know when it's ready.");
    void refreshEpisodes();
  }, [queuedSyncToken, refreshEpisodes]);

  useEffect(() => {
    const currentPendingIds = new Set(pendingGenerations.map((job) => job.id));
    const currentEpisodeIds = new Set(episodes.map((episode) => episode.id));

    if (previousPendingIdsRef.current && previousEpisodeIdsRef.current) {
      const hadPendingJobs = previousPendingIdsRef.current.size > 0;
      const pendingReduced = Array.from(previousPendingIdsRef.current).some((jobId) => !currentPendingIds.has(jobId));
      const hasNewEpisode = Array.from(currentEpisodeIds).some((episodeId) => !previousEpisodeIdsRef.current?.has(episodeId));

      if (hadPendingJobs && pendingReduced && hasNewEpisode) {
        setStatusMessage("Your episode is ready in the library.");
      }
    }

    previousPendingIdsRef.current = currentPendingIds;
    previousEpisodeIdsRef.current = currentEpisodeIds;
  }, [episodes, pendingGenerations]);

  const hasPendingGenerations = pendingGenerations.length > 0;

  useEffect(() => {
    if (activeTab !== "episodes" || isAnonymous || !hasPendingGenerations) {
      return;
    }

    const interval = setInterval(() => {
      void refreshEpisodes();
    }, LIBRARY_QUEUE_AUTO_REFRESH_MS);

    return () => {
      clearInterval(interval);
    };
  }, [activeTab, hasPendingGenerations, isAnonymous, refreshEpisodes]);

  const emptyTitle = isAnonymous ? "Sign in to use your saved library" : "No saved stories yet";
  const emptySubtitle = isAnonymous
    ? accountRouteAvailable
      ? "Create an account on the Account page to sync your saved stories."
      : "Create an account in Settings to sync your saved stories."
    : "Generate a story on Home and tap Save.";
  const activeErrorMessage = localError ?? episodesErrorMessage ?? playlistsErrorMessage ?? downloadsErrorMessage;

  const openPremiumUpgradePrompt = useCallback(
    (source: string) => {
      dialog.showConfirm({
        title: "Premium required",
        message: "Playlists are a Premium feature. Upgrade to continue.",
        confirmLabel: "Upgrade",
        cancelLabel: "Not now",
        onConfirm: () => {
          navigateWithLogging(PAYWALL_ROUTE, source);
        },
      });
    },
    [dialog]
  );

  const confirmRemoveEpisode = useCallback(
    (episode: Episode) => {
      dialog.showConfirm({
        title: "Delete saved episode?",
        message: "This removes the story from your library.",
        confirmLabel: "Delete",
        cancelLabel: "Cancel",
        destructive: true,
        onConfirm: () => {
          setLocalError(null);
          setStatusMessage(null);
          void removeEpisode(episode.id).catch((error: unknown) => {
            setLocalError(error instanceof Error ? error.message : "Unable to delete saved episode.");
          });
        },
      });
    },
    [dialog, removeEpisode]
  );

  const confirmRemoveDownload = useCallback(
    (download: DownloadedEpisode) => {
      dialog.showConfirm({
        title: "Remove download?",
        message: "This removes the offline file from this device.",
        confirmLabel: "Remove",
        cancelLabel: "Cancel",
        destructive: true,
        onConfirm: () => {
          setLocalError(null);
          setStatusMessage(null);
          void removeOfflineDownload(download.episodeId)
            .then((removed) => {
              if (removed) {
                setStatusMessage("Offline download removed.");
              }
            })
            .catch((error: unknown) => {
              setLocalError(error instanceof Error ? error.message : "Unable to remove downloaded episode.");
            });
        },
      });
    },
    [dialog, removeOfflineDownload]
  );

  const handleCreatePlaylist = useCallback(() => {
    if (!hasPlaylistAccess) {
      openPremiumUpgradePrompt("library.playlists.create");
      return;
    }

    const trimmedName = playlistNameInput.trim();
    if (trimmedName.length === 0) {
      setLocalError("Playlist name is required.");
      return;
    }

    setLocalError(null);
    setStatusMessage(null);
    void createPlaylist(trimmedName, playlistDescriptionInput)
      .then(() => {
        setPlaylistNameInput("");
        setPlaylistDescriptionInput("");
        setStatusMessage("Playlist created.");
      })
      .catch((error: unknown) => {
        setLocalError(error instanceof Error ? error.message : "Unable to create playlist.");
      });
  }, [createPlaylist, hasPlaylistAccess, openPremiumUpgradePrompt, playlistDescriptionInput, playlistNameInput]);

  const handleDeletePlaylist = useCallback(
    (playlist: PlaylistWithItems) => {
      dialog.showConfirm({
        title: "Delete playlist?",
        message: `Delete "${playlist.name}" and all playlist items?`,
        confirmLabel: "Delete",
        cancelLabel: "Cancel",
        destructive: true,
        onConfirm: () => {
          setLocalError(null);
          setStatusMessage(null);
          void deletePlaylist(playlist.id)
            .then(() => {
              if (selectedPlaylistId === playlist.id) {
                setSelectedPlaylistId(null);
              }
              if (editingPlaylistId === playlist.id) {
                setEditingPlaylistId(null);
              }
              setStatusMessage("Playlist deleted.");
            })
            .catch((error: unknown) => {
              setLocalError(error instanceof Error ? error.message : "Unable to delete playlist.");
            });
        },
      });
    },
    [deletePlaylist, dialog, editingPlaylistId, selectedPlaylistId]
  );

  const handleSavePlaylistEdit = useCallback(() => {
    if (!editingPlaylistId) {
      return;
    }

    const trimmedName = editingPlaylistName.trim();
    if (trimmedName.length === 0) {
      setLocalError("Playlist name is required.");
      return;
    }

    setLocalError(null);
    setStatusMessage(null);
    void updatePlaylist(editingPlaylistId, {
      name: trimmedName,
      description: editingPlaylistDescription,
    })
      .then(() => {
        setEditingPlaylistId(null);
        setEditingPlaylistName("");
        setEditingPlaylistDescription("");
        setStatusMessage("Playlist updated.");
      })
      .catch((error: unknown) => {
        setLocalError(error instanceof Error ? error.message : "Unable to update playlist.");
      });
  }, [editingPlaylistDescription, editingPlaylistId, editingPlaylistName, updatePlaylist]);

  const handleRemoveFromPlaylist = useCallback(
    (playlistId: string, episodeId: string) => {
      setLocalError(null);
      setStatusMessage(null);
      void removeEpisodeFromPlaylist(playlistId, episodeId)
        .then(() => {
          setStatusMessage("Episode removed from playlist.");
        })
        .catch((error: unknown) => {
          setLocalError(error instanceof Error ? error.message : "Unable to remove episode from playlist.");
        });
    },
    [removeEpisodeFromPlaylist]
  );

  const handleAddEpisodeToPlaylist = useCallback(
    (episode: Episode) => {
      if (!hasPlaylistAccess) {
        openPremiumUpgradePrompt("library.episode.add-to-playlist");
        return;
      }

      if (playlists.length === 0) {
        setActiveTab("playlists");
        setLocalError("Create a playlist first.");
        return;
      }

      const playlistActions = playlists.map((playlist) => ({
        label: playlist.name,
        variant: "secondary" as const,
        onPress: () => {
          setLocalError(null);
          setStatusMessage(null);
          void addEpisodeToPlaylist(playlist.id, episode.id)
            .then(() => {
              setStatusMessage(`Added to "${playlist.name}".`);
            })
            .catch((error: unknown) => {
              setLocalError(error instanceof Error ? error.message : "Unable to add episode to playlist.");
            });
        },
      }));

      dialog.showDialog({
        title: "Add to Playlist",
        message: `Choose a playlist for "${truncateTitle(episode.title)}".`,
        actions: [
          {
            label: "Cancel",
            variant: "cancel",
          },
          ...playlistActions,
        ],
      });
    },
    [addEpisodeToPlaylist, dialog, hasPlaylistAccess, openPremiumUpgradePrompt, playlists]
  );

  const handleEpisodeActions = useCallback(
    (episode: Episode) => {
      dialog.showDialog({
        title: episode.title,
        message: "Choose an action.",
        actions: [
          {
            label: "Cancel",
            variant: "cancel",
          },
          {
            label: "Add to Playlist",
            variant: "secondary",
            onPress: () => {
              handleAddEpisodeToPlaylist(episode);
            },
          },
          {
            label: "Remove from Library",
            variant: "destructive",
            onPress: () => {
              confirmRemoveEpisode(episode);
            },
          },
        ],
      });
    },
    [confirmRemoveEpisode, dialog, handleAddEpisodeToPlaylist]
  );

  const handleDownloadActions = useCallback(
    (download: DownloadedEpisode) => {
      dialog.showDialog({
        title: download.episode.title,
        message: "Choose an action.",
        actions: [
          {
            label: "Cancel",
            variant: "cancel",
          },
          {
            label: "Remove Download",
            variant: "destructive",
            onPress: () => {
              confirmRemoveDownload(download);
            },
          },
        ],
      });
    },
    [confirmRemoveDownload, dialog]
  );

  const selectedPlaylist = useMemo(
    () => playlists.find((playlist) => playlist.id === selectedPlaylistId) ?? null,
    [playlists, selectedPlaylistId]
  );
  const headerSubtitle = isAnonymous
    ? "Anonymous session"
    : episodesLoading && episodes.length === 0
      ? "Loading library"
      : `${episodes.length} saved`;

  return (
    <View style={styles.screen}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <View>
          <Text style={styles.headerTitle}>Your Library</Text>
          <Text style={styles.headerSubtitle}>{headerSubtitle}</Text>
        </View>
      </View>

      <View style={styles.tabRow}>
        <Pressable
          style={[styles.tabButton, activeTab === "episodes" ? styles.tabButtonActive : null]}
          onPress={() => {
            setActiveTab("episodes");
            setStatusMessage(null);
          }}
        >
          <Text style={[styles.tabButtonText, activeTab === "episodes" ? styles.tabButtonTextActive : null]}>
            Episodes
          </Text>
        </Pressable>
        <Pressable
          style={[styles.tabButton, activeTab === "downloads" ? styles.tabButtonActive : null]}
          onPress={() => {
            setActiveTab("downloads");
            setStatusMessage(null);
          }}
        >
          <Text style={[styles.tabButtonText, activeTab === "downloads" ? styles.tabButtonTextActive : null]}>
            Downloads
          </Text>
        </Pressable>
        <Pressable
          style={[styles.tabButton, activeTab === "playlists" ? styles.tabButtonActive : null]}
          onPress={() => {
            setActiveTab("playlists");
            setStatusMessage(null);
          }}
        >
          <Text style={[styles.tabButtonText, activeTab === "playlists" ? styles.tabButtonTextActive : null]}>
            Playlists
          </Text>
        </Pressable>
      </View>

      {activeTab === "episodes" ? (
        episodesLoading && episodes.length === 0 && !hasPendingGenerations ? (
          <View style={styles.centerContainer}>
            <ActivityIndicator size="large" color={palette.accent} />
          </View>
        ) : (
          <FlatList
            data={episodes}
            contentContainerStyle={{
              paddingBottom: insets.bottom + 146,
              paddingTop: spacing.xs,
            }}
            ListHeaderComponent={
              hasPendingGenerations ? (
                <PendingGenerationQueue jobs={pendingGenerations} styles={styles} />
              ) : null
            }
            ListEmptyComponent={
              hasPendingGenerations ? null : (
                <View style={styles.emptyContainer}>
                  <Text style={styles.emptyTitle}>{emptyTitle}</Text>
                  <Text style={styles.emptySubtitle}>{emptySubtitle}</Text>
                  {isAnonymous && !readOnlyModeEnabled ? (
                    <Pressable
                      style={styles.signInButton}
                      onPress={() => {
                        navigateWithLogging(accountRoute, "library.empty-account-cta");
                      }}
                    >
                      <Text style={styles.signInButtonText}>{accountRouteAvailable ? "Open Account" : "Open Settings"}</Text>
                    </Pressable>
                  ) : null}
                </View>
              )
            }
            renderItem={({ item }) => (
              <LibraryTrackRow
                episode={item}
                isActive={currentEpisode?.id === item.id}
                onPlay={() => {
                  setCurrentEpisode(resolvePlaybackEpisode(item));
                  navigateWithLogging("/player", "library.track-row.play");
                }}
                onLongPressRemove={() => {
                  confirmRemoveEpisode(item);
                }}
                onOpenActions={() => {
                  handleEpisodeActions(item);
                }}
              />
            )}
            keyExtractor={(item) => item.id}
          />
        )
      ) : activeTab === "downloads" ? (
        isAnonymous ? (
          <View style={styles.playlistsBlockedContainer}>
            <Text style={styles.emptyTitle}>Sign in to use downloads</Text>
            <Text style={styles.emptySubtitle}>Create an account to access offline episodes across devices.</Text>
            <Pressable
              style={styles.signInButton}
              onPress={() => {
                navigateWithLogging(accountRoute, "library.downloads.auth-cta");
              }}
            >
              <Text style={styles.signInButtonText}>{accountRouteAvailable ? "Open Account" : "Open Settings"}</Text>
            </Pressable>
          </View>
        ) : !hasDownloadAccess ? (
          <View style={styles.playlistsBlockedContainer}>
            <Text style={styles.emptyTitle}>Premium downloads</Text>
            <Text style={styles.emptySubtitle}>Upgrade to Premium to save episodes for offline playback.</Text>
            <Pressable
              style={styles.signInButton}
              onPress={() => {
                navigateWithLogging(PAYWALL_ROUTE, "library.downloads.upgrade-cta");
              }}
            >
              <Text style={styles.signInButtonText}>Upgrade</Text>
            </Pressable>
          </View>
        ) : downloadsLoading && downloads.length === 0 ? (
          <View style={styles.centerContainer}>
            <ActivityIndicator size="large" color={palette.accent} />
          </View>
        ) : (
          <FlatList
            data={downloads}
            contentContainerStyle={{
              paddingBottom: insets.bottom + 146,
              paddingTop: spacing.xs,
            }}
            ListEmptyComponent={
              <View style={styles.emptyContainer}>
                <Text style={styles.emptyTitle}>No offline downloads yet</Text>
                <Text style={styles.emptySubtitle}>Download episodes from Home to listen without a connection.</Text>
              </View>
            }
            renderItem={({ item }) => (
              <LibraryTrackRow
                episode={item.episode}
                isActive={currentEpisode?.id === item.episode.id}
                onPlay={() => {
                  setCurrentEpisode(resolvePlaybackEpisode(item.episode));
                  navigateWithLogging("/player", "library.download.play");
                }}
                onLongPressRemove={() => {
                  confirmRemoveDownload(item);
                }}
                onOpenActions={() => {
                  handleDownloadActions(item);
                }}
              />
            )}
            keyExtractor={(item) => item.id}
          />
        )
      ) : isAnonymous ? (
        <View style={styles.playlistsBlockedContainer}>
          <Text style={styles.emptyTitle}>Sign in to use playlists</Text>
          <Text style={styles.emptySubtitle}>
            Create an account to organize your saved stories into playlists.
          </Text>
          <Pressable
            style={styles.signInButton}
            onPress={() => {
              navigateWithLogging(accountRoute, "library.playlists.auth-cta");
            }}
          >
            <Text style={styles.signInButtonText}>{accountRouteAvailable ? "Open Account" : "Open Settings"}</Text>
          </Pressable>
        </View>
      ) : !hasPlaylistAccess ? (
        <View style={styles.playlistsBlockedContainer}>
          <Text style={styles.emptyTitle}>Premium playlists</Text>
          <Text style={styles.emptySubtitle}>Upgrade to Premium to create playlists and organize episodes.</Text>
          <Pressable
            style={styles.signInButton}
            onPress={() => {
              navigateWithLogging(PAYWALL_ROUTE, "library.playlists.upgrade-cta");
            }}
          >
            <Text style={styles.signInButtonText}>Upgrade</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={playlists}
          contentContainerStyle={{
            paddingBottom: insets.bottom + 146,
            paddingHorizontal: spacing.md,
            paddingTop: spacing.md,
          }}
          ListHeaderComponent={
            <View style={styles.playlistComposer}>
              <Text style={styles.sectionTitle}>Create Playlist</Text>
              <TextInput
                style={styles.playlistInput}
                placeholder="Playlist name"
                placeholderTextColor={palette.textMuted}
                value={playlistNameInput}
                onChangeText={setPlaylistNameInput}
                maxLength={100}
              />
              <TextInput
                style={[styles.playlistInput, styles.playlistDescriptionInput]}
                placeholder="Description (optional)"
                placeholderTextColor={palette.textMuted}
                value={playlistDescriptionInput}
                onChangeText={setPlaylistDescriptionInput}
                maxLength={500}
                multiline
              />
              <Pressable
                style={[
                  styles.primaryActionButton,
                  playlistsLoading ? styles.primaryActionButtonDisabled : null,
                ]}
                onPress={handleCreatePlaylist}
                disabled={playlistsLoading}
              >
                <Text style={styles.primaryActionButtonText}>
                  {playlistsLoading ? "Saving…" : "Create Playlist"}
                </Text>
              </Pressable>
            </View>
          }
          ListEmptyComponent={
            playlistsLoading ? (
              <View style={styles.centerContainer}>
                <ActivityIndicator size="small" color={palette.accent} />
              </View>
            ) : (
              <View style={styles.playlistEmptyCard}>
                <Text style={styles.emptySubtitle}>No playlists yet. Create one to get started.</Text>
              </View>
            )
          }
          renderItem={({ item }) => {
            const isSelected = item.id === selectedPlaylistId;
            const isEditing = item.id === editingPlaylistId;
            return (
              <View style={styles.playlistCard}>
                <Pressable
                  style={styles.playlistHeaderRow}
                  onPress={() => {
                    setSelectedPlaylistId((current) => (current === item.id ? null : item.id));
                  }}
                >
                  <View style={styles.playlistTextColumn}>
                    <Text style={styles.playlistTitle}>{item.name}</Text>
                    {item.description ? <Text style={styles.playlistDescription}>{item.description}</Text> : null}
                  </View>
                  <Text style={styles.playlistCount}>{item.episodeCount} items</Text>
                </Pressable>

                <View style={styles.playlistActionRow}>
                  <Pressable
                    style={styles.secondaryActionButton}
                    onPress={() => {
                      setEditingPlaylistId(item.id);
                      setEditingPlaylistName(item.name);
                      setEditingPlaylistDescription(item.description ?? "");
                    }}
                  >
                    <Text style={styles.secondaryActionText}>Edit</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.secondaryActionButton, styles.destructiveActionButton]}
                    onPress={() => {
                      handleDeletePlaylist(item);
                    }}
                  >
                    <Text style={styles.destructiveActionText}>Delete</Text>
                  </Pressable>
                </View>

                {isEditing ? (
                  <View style={styles.playlistEditContainer}>
                    <TextInput
                      style={styles.playlistInput}
                      placeholder="Playlist name"
                      placeholderTextColor={palette.textMuted}
                      value={editingPlaylistName}
                      onChangeText={setEditingPlaylistName}
                      maxLength={100}
                    />
                    <TextInput
                      style={[styles.playlistInput, styles.playlistDescriptionInput]}
                      placeholder="Description (optional)"
                      placeholderTextColor={palette.textMuted}
                      value={editingPlaylistDescription}
                      onChangeText={setEditingPlaylistDescription}
                      maxLength={500}
                      multiline
                    />
                    <View style={styles.playlistActionRow}>
                      <Pressable style={styles.secondaryActionButton} onPress={handleSavePlaylistEdit}>
                        <Text style={styles.secondaryActionText}>Save</Text>
                      </Pressable>
                      <Pressable
                        style={styles.secondaryActionButton}
                        onPress={() => {
                          setEditingPlaylistId(null);
                          setEditingPlaylistName("");
                          setEditingPlaylistDescription("");
                        }}
                      >
                        <Text style={styles.secondaryActionText}>Cancel</Text>
                      </Pressable>
                    </View>
                  </View>
                ) : null}

                {isSelected ? (
                  <View style={styles.playlistItemsContainer}>
                    {item.items.length === 0 ? (
                      <Text style={styles.playlistItemSubtitle}>No episodes in this playlist yet.</Text>
                    ) : (
                      item.items.map((playlistItem) => {
                        const mappedEpisode = episodeLookup.get(playlistItem.episodeId) ?? playlistItem.episode;
                        return (
                          <PlaylistTrackRow
                            key={`${item.id}:${playlistItem.episodeId}`}
                            episode={mappedEpisode}
                            fallbackTitle={playlistItem.episode?.title ?? playlistItem.episodeId}
                            isActive={currentEpisode?.id === (mappedEpisode?.id ?? playlistItem.episodeId)}
                            onPlay={() => {
                              if (!mappedEpisode) {
                                return;
                              }
                              setCurrentEpisode(resolvePlaybackEpisode(mappedEpisode));
                              navigateWithLogging("/player", "library.playlist.item.play");
                            }}
                            onRemove={() => {
                              handleRemoveFromPlaylist(item.id, playlistItem.episodeId);
                            }}
                          />
                        );
                      })
                    )}
                  </View>
                ) : null}
              </View>
            );
          }}
          keyExtractor={(playlist) => playlist.id}
        />
      )}

      {statusMessage ? (
        <View style={styles.statusBar}>
          <Text style={styles.statusText} numberOfLines={2}>
            {statusMessage}
          </Text>
        </View>
      ) : null}

      {activeErrorMessage ? (
        <View style={styles.errorBar}>
          <Text style={styles.errorText} numberOfLines={2}>
            {activeErrorMessage}
          </Text>
        </View>
      ) : null}

      {selectedPlaylist && activeTab === "playlists" ? (
        <View style={styles.selectionFooter}>
          <Text style={styles.selectionFooterText}>Viewing: {selectedPlaylist.name}</Text>
        </View>
      ) : null}
      {dialog.dialogNode}
    </View>
  );
}

interface LibraryTrackRowProps {
  episode: Episode;
  isActive: boolean;
  onPlay: () => void;
  onLongPressRemove: () => void;
  onOpenActions: () => void;
}

function LibraryTrackRow({ episode, isActive, onPlay, onLongPressRemove, onOpenActions }: LibraryTrackRowProps) {
  const [iconUrl, setIconUrl] = useState<string | undefined>(undefined);
  const consumedLongPressRef = useRef(false);

  useFocusEffect(
    useCallback(() => {
      let isMounted = true;
      void subredditIconService.getIconUrl(episode.subreddit).then((url) => {
        if (isMounted) {
          setIconUrl(url);
        }
      });

      return () => {
        isMounted = false;
      };
    }, [episode.subreddit])
  );

  const handlePlayPress = useCallback(() => {
    if (consumedLongPressRef.current) {
      consumedLongPressRef.current = false;
      return;
    }
    onPlay();
  }, [onPlay]);

  const handleLongPress = useCallback(() => {
    consumedLongPressRef.current = true;
    onLongPressRemove();
  }, [onLongPressRemove]);

  return (
    <TrackRow
      title={truncateTitle(episode.title)}
      subtitle={trimSubredditLabel(episode.subreddit)}
      duration={durationLabel(episode.durationSeconds)}
      imageUrl={iconUrl}
      isActive={isActive}
      onPress={handlePlayPress}
      onLongPress={handleLongPress}
      onPressMore={onOpenActions}
      rowHitSlop={LIBRARY_ROW_HIT_SLOP}
      playButtonHitSlop={LIBRARY_PLAY_BUTTON_HIT_SLOP}
      playButtonSize={LIBRARY_PLAY_BUTTON_SIZE}
      playIconSize={LIBRARY_PLAY_ICON_SIZE}
    />
  );
}

interface PlaylistTrackRowProps {
  episode: Episode | undefined;
  fallbackTitle: string;
  isActive: boolean;
  onPlay: () => void;
  onRemove: () => void;
}

function PlaylistTrackRow({ episode, fallbackTitle, isActive, onPlay, onRemove }: PlaylistTrackRowProps) {
  const [iconUrl, setIconUrl] = useState<string | undefined>(undefined);
  const consumedLongPressRef = useRef(false);

  useFocusEffect(
    useCallback(() => {
      let isMounted = true;
      if (!episode) {
        setIconUrl(undefined);
        return () => {
          isMounted = false;
        };
      }

      void subredditIconService.getIconUrl(episode.subreddit).then((url) => {
        if (isMounted) {
          setIconUrl(url);
        }
      });

      return () => {
        isMounted = false;
      };
    }, [episode])
  );

  const handlePlayPress = useCallback(() => {
    if (consumedLongPressRef.current) {
      consumedLongPressRef.current = false;
      return;
    }
    onPlay();
  }, [onPlay]);

  const handleLongPress = useCallback(() => {
    consumedLongPressRef.current = true;
    onRemove();
  }, [onRemove]);

  const title = episode ? truncateTitle(episode.title) : fallbackTitle;
  const subtitle =
    episode ? `${generationModeLabel(episode.generationMode)} • ${trimSubredditLabel(episode.subreddit)}` : "Episode details unavailable";
  const duration = episode ? durationLabel(episode.durationSeconds) : undefined;

  return (
    <TrackRow
      compact
      title={title}
      subtitle={subtitle}
      imageUrl={iconUrl}
      isActive={isActive}
      onPress={handlePlayPress}
      onLongPress={handleLongPress}
      onPressMore={onRemove}
      rowHitSlop={PLAYLIST_ROW_HIT_SLOP}
      playButtonHitSlop={PLAYLIST_PLAY_BUTTON_HIT_SLOP}
      playButtonSize={PLAYLIST_PLAY_BUTTON_SIZE}
      playIconSize={PLAYLIST_PLAY_ICON_SIZE}
      {...(duration ? { duration } : {})}
    />
  );
}

interface PendingGenerationQueueProps {
  jobs: GenerationJobListItem[];
  styles: ReturnType<typeof createStyles>;
}

function PendingGenerationQueue({ jobs, styles }: PendingGenerationQueueProps) {
  if (!jobs || jobs.length === 0) return null;
  return (
    <View style={styles.pendingQueueContainer}>
      <Text style={styles.pendingQueueTitle}>Generation queue</Text>
      <Text style={styles.pendingQueueHint}>Auto-refreshing every 10s while generation completes.</Text>
      {jobs.map((job) => (
        <View key={job.id} style={styles.pendingQueueItem}>
          <View style={styles.pendingQueueItemHeader}>
            <Text style={styles.pendingQueueStatus}>{pendingStatusLabel(job.status)}</Text>
            <Text style={styles.pendingQueueMode}>{job.generationMode === "podcast" ? "Podcast" : "Narration"}</Text>
          </View>
          <Text style={styles.pendingQueueSource} numberOfLines={1}>
            {pendingSourceLabel(job.canonicalUrl)}
          </Text>
          <Text style={styles.pendingQueueUrl} numberOfLines={2}>
            {job.canonicalUrl}
          </Text>
        </View>
      ))}
    </View>
  );
}

const createStyles = (palette: AppPalette) =>
  StyleSheet.create({
    screen: {
      backgroundColor: palette.background,
      flex: 1,
    },
    header: {
      borderBottomColor: palette.border,
      borderBottomWidth: 1,
      paddingBottom: spacing.md,
      paddingHorizontal: spacing.md,
    },
    headerTitle: {
      color: palette.textPrimary,
      fontSize: 31,
      fontWeight: "800",
      letterSpacing: -0.4,
    },
    headerSubtitle: {
      color: palette.textSecondary,
      fontSize: 13,
      marginTop: spacing.xxs,
    },
    tabRow: {
      borderBottomColor: palette.border,
      borderBottomWidth: 1,
      flexDirection: "row",
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
    },
    tabButton: {
      borderRadius: 999,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
    },
    tabButtonActive: {
      backgroundColor: palette.surfaceElevated,
    },
    tabButtonText: {
      color: palette.textSecondary,
      fontSize: 13,
      fontWeight: "700",
      textTransform: "uppercase",
    },
    tabButtonTextActive: {
      color: palette.textPrimary,
    },
    pendingQueueContainer: {
      gap: spacing.xs,
      paddingHorizontal: spacing.md,
      paddingTop: spacing.xs,
    },
    pendingQueueTitle: {
      color: palette.textSecondary,
      fontSize: 12,
      fontWeight: "700",
      letterSpacing: 0.4,
      textTransform: "uppercase",
    },
    pendingQueueHint: {
      color: palette.textMuted,
      fontSize: 12,
    },
    pendingQueueItem: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: 12,
      borderWidth: 1,
      gap: spacing.xxs,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.sm,
    },
    pendingQueueItemHeader: {
      alignItems: "center",
      flexDirection: "row",
      justifyContent: "space-between",
    },
    pendingQueueStatus: {
      color: palette.accent,
      fontSize: 12,
      fontWeight: "700",
      textTransform: "uppercase",
    },
    pendingQueueMode: {
      color: palette.textMuted,
      fontSize: 12,
      fontWeight: "600",
      textTransform: "uppercase",
    },
    pendingQueueSource: {
      color: palette.textPrimary,
      fontSize: 14,
      fontWeight: "700",
    },
    pendingQueueUrl: {
      color: palette.textSecondary,
      fontSize: 12,
      lineHeight: 18,
    },
    centerContainer: {
      alignItems: "center",
      flex: 1,
      justifyContent: "center",
    },
    emptyContainer: {
      alignItems: "center",
      marginTop: spacing.xxxl * 2,
      paddingHorizontal: spacing.xl,
    },
    emptyTitle: {
      color: palette.textPrimary,
      fontSize: 19,
      fontWeight: "700",
      marginBottom: spacing.xs,
      textAlign: "center",
    },
    emptySubtitle: {
      color: palette.textSecondary,
      fontSize: 14,
      lineHeight: 20,
      textAlign: "center",
    },
    signInButton: {
      alignItems: "center",
      backgroundColor: palette.accent,
      borderRadius: 999,
      justifyContent: "center",
      marginTop: spacing.md,
      minHeight: 40,
      paddingHorizontal: spacing.lg,
    },
    signInButtonText: {
      color: "#000000",
      fontSize: 13,
      fontWeight: "800",
      textTransform: "uppercase",
    },
    playlistsBlockedContainer: {
      alignItems: "center",
      paddingHorizontal: spacing.xl,
      paddingTop: spacing.xxxl,
    },
    playlistComposer: {
      backgroundColor: palette.surfaceElevated,
      borderColor: palette.border,
      borderRadius: 14,
      borderWidth: 1,
      gap: spacing.xs,
      marginBottom: spacing.md,
      padding: spacing.md,
    },
    sectionTitle: {
      color: palette.textPrimary,
      fontSize: 14,
      fontWeight: "700",
      marginBottom: spacing.xxs,
      textTransform: "uppercase",
    },
    playlistInput: {
      backgroundColor: palette.background,
      borderColor: palette.border,
      borderRadius: 10,
      borderWidth: 1,
      color: palette.textPrimary,
      fontSize: 14,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
    },
    playlistDescriptionInput: {
      minHeight: 74,
      textAlignVertical: "top",
    },
    primaryActionButton: {
      alignItems: "center",
      backgroundColor: palette.accent,
      borderRadius: 999,
      justifyContent: "center",
      minHeight: 38,
      paddingHorizontal: spacing.md,
    },
    primaryActionButtonDisabled: {
      opacity: 0.6,
    },
    primaryActionButtonText: {
      color: "#000000",
      fontSize: 13,
      fontWeight: "800",
      textTransform: "uppercase",
    },
    playlistEmptyCard: {
      borderColor: palette.border,
      borderRadius: 12,
      borderWidth: 1,
      marginBottom: spacing.md,
      padding: spacing.md,
    },
    playlistCard: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: 12,
      borderWidth: 1,
      marginBottom: spacing.sm,
      padding: spacing.md,
    },
    playlistHeaderRow: {
      alignItems: "center",
      flexDirection: "row",
      justifyContent: "space-between",
    },
    playlistTextColumn: {
      flex: 1,
      marginRight: spacing.md,
    },
    playlistTitle: {
      color: palette.textPrimary,
      fontSize: 16,
      fontWeight: "700",
    },
    playlistDescription: {
      color: palette.textSecondary,
      fontSize: 13,
      marginTop: spacing.xxs,
    },
    playlistCount: {
      color: palette.textMuted,
      fontSize: 12,
      fontWeight: "600",
    },
    playlistActionRow: {
      flexDirection: "row",
      gap: spacing.xs,
      marginTop: spacing.sm,
    },
    secondaryActionButton: {
      borderColor: palette.border,
      borderRadius: 999,
      borderWidth: 1,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xxs,
    },
    destructiveActionButton: {
      borderColor: palette.danger,
    },
    secondaryActionText: {
      color: palette.textPrimary,
      fontSize: 12,
      fontWeight: "700",
      textTransform: "uppercase",
    },
    destructiveActionText: {
      color: palette.danger,
      fontSize: 12,
      fontWeight: "700",
      textTransform: "uppercase",
    },
    playlistEditContainer: {
      gap: spacing.xs,
      marginTop: spacing.sm,
    },
    playlistItemsContainer: {
      borderTopColor: palette.border,
      borderTopWidth: 1,
      marginTop: spacing.sm,
      paddingTop: spacing.sm,
    },
    playlistItemRow: {
      alignItems: "center",
      flexDirection: "row",
      justifyContent: "space-between",
      marginBottom: spacing.xs,
    },
    playlistItemTextColumn: {
      flex: 1,
      marginRight: spacing.sm,
    },
    playlistItemTitle: {
      color: palette.textPrimary,
      fontSize: 13,
      fontWeight: "600",
    },
    playlistItemSubtitle: {
      color: palette.textSecondary,
      fontSize: 12,
      marginTop: spacing.xxs,
    },
    playlistItemRemoveButton: {
      borderColor: palette.border,
      borderRadius: 999,
      borderWidth: 1,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xxs,
    },
    playlistItemRemoveText: {
      color: palette.textPrimary,
      fontSize: 11,
      fontWeight: "700",
      textTransform: "uppercase",
    },
    statusBar: {
      backgroundColor: "rgba(0,128,0,0.08)",
      borderTopColor: palette.success,
      borderTopWidth: 1,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
    },
    statusText: {
      color: palette.success,
      fontSize: 12,
      fontWeight: "600",
    },
    errorBar: {
      backgroundColor: "rgba(255,0,0,0.08)",
      borderTopColor: palette.danger,
      borderTopWidth: 1,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
    },
    errorText: {
      color: palette.danger,
      fontSize: 12,
      fontWeight: "600",
    },
    selectionFooter: {
      borderTopColor: palette.border,
      borderTopWidth: 1,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
    },
    selectionFooterText: {
      color: palette.textMuted,
      fontSize: 11,
      fontWeight: "600",
      textTransform: "uppercase",
    },
  });
