import { router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MiniPlayer } from "@/src/components/ui/MiniPlayer";
import { TrackRow } from "@/src/components/ui/TrackRow";
import { useLibrary } from "@/src/features/library";
import { isAccountTabAvailable, resolveAccountEntryRoute } from "@/src/features/auth";
import { useColorScheme } from "@/src/hooks/useColorScheme";
import { subredditIconService } from "@/src/services";
import { useAudioStore, useUserStore } from "@/src/store";
import { colors, spacing, type AppPalette } from "@/src/theme";
import type { Episode } from "@/src/types";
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

type LibraryRoute = "/(tabs)/account" | "/(tabs)/settings" | "/player";

const logger = createClientLogger("library-screen");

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

  const { loading, episodes, errorMessage, refresh, removeEpisode } = useLibrary();
  const setCurrentEpisode = useAudioStore((state) => state.setCurrentEpisode);
  const currentEpisode = useAudioStore((state) => state.currentEpisode);
  const isAnonymous = useUserStore((state) => state.isAnonymous);
  const profile = useUserStore((state) => state.profile);
  const accountTabEnabled = useUserStore((state) => state.safetyToggles.accountTabEnabled);
  const [localError, setLocalError] = useState<string | null>(null);
  const accountRouteAvailable = isAccountTabAvailable(accountTabEnabled);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  const emptyTitle = isAnonymous ? "Sign in to use your saved library" : "No saved stories yet";
  const emptySubtitle = isAnonymous
    ? accountRouteAvailable
      ? "Create an account on the Account page to sync saves and playlists."
      : "Create an account in Settings to sync saves and playlists."
    : "Generate a story on Home and tap Save.";
  const accountRoute: LibraryRoute = resolveAccountEntryRoute(accountTabEnabled);

  return (
    <View style={styles.screen}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <View>
          <Text style={styles.headerTitle}>Your Library</Text>
          <Text style={styles.headerSubtitle}>
            {profile ? `${profile.libraryItemCount} saved` : isAnonymous ? "Anonymous session" : "Loading profile"}
          </Text>
        </View>
      </View>

      {loading && episodes.length === 0 ? (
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
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyTitle}>{emptyTitle}</Text>
              <Text style={styles.emptySubtitle}>{emptySubtitle}</Text>
              {isAnonymous ? (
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
          }
          renderItem={({ item }) => (
            <LibraryTrackRow
              episode={item}
              isActive={currentEpisode?.id === item.id}
              onPlay={() => {
                setCurrentEpisode(item);
                navigateWithLogging("/player", "library.track-row.play");
              }}
              onRemove={() => {
                setLocalError(null);
                void removeEpisode(item.id).catch((error) => {
                  setLocalError(error instanceof Error ? error.message : "Unable to remove saved episode.");
                });
              }}
            />
          )}
          keyExtractor={(item) => item.id}
        />
      )}

      {errorMessage || localError ? (
        <View style={styles.errorBar}>
          <Text style={styles.errorText} numberOfLines={2}>
            {localError ?? errorMessage}
          </Text>
        </View>
      ) : null}

      <MiniPlayer bottomInset={insets.bottom} />
    </View>
  );
}

interface LibraryTrackRowProps {
  episode: Episode;
  isActive: boolean;
  onPlay: () => void;
  onRemove: () => void;
}

function LibraryTrackRow({ episode, isActive, onPlay, onRemove }: LibraryTrackRowProps) {
  const [iconUrl, setIconUrl] = useState<string | undefined>(undefined);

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

  return (
    <TrackRow
      title={truncateTitle(episode.title)}
      subtitle={trimSubredditLabel(episode.subreddit)}
      duration={durationLabel(episode.durationSeconds)}
      imageUrl={iconUrl}
      isActive={isActive}
      onPress={onPlay}
      onPressMore={onRemove}
    />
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
      marginTop: spacing.md,
      minHeight: 40,
      justifyContent: "center",
      paddingHorizontal: spacing.lg,
    },
    signInButtonText: {
      color: "#000000",
      fontSize: 13,
      fontWeight: "800",
      textTransform: "uppercase",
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
  });
