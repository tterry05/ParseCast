import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Image } from "expo-image";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, Animated } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";

import { resolveAccountEntryRoute } from "@/src/features/auth";
import { useDownloads } from "@/src/features/downloads";
import { usePlaylists } from "@/src/features/library";
import { usePlayer } from "@/src/features/player";
import { useColorScheme } from "@/src/hooks/useColorScheme";
import { SafeSymbolIcon } from "@/src/components/ui/SafeSymbolIcon";
import { VoiceSelector } from "@/src/components/ui/VoiceSelector";
import { subredditIconService } from "@/src/services";
import { useAudioStore, useUserStore } from "@/src/store";
import { colors, createAppUiStyles, spacing, type AppPalette } from "@/src/theme";

const BACK_BUTTON_HIT_SLOP = 12;
const PLAY_BUTTON_HIT_SLOP = 14;
const PLAYER_FALLBACK_ROUTE = "/(tabs)";
const PLAYER_PAYWALL_ROUTE = "/(modals)/paywall";

function toSubredditLabel(subreddit: string | undefined): string {
  if (!subreddit) {
    return "r/unknown";
  }
  return subreddit.startsWith("r/") ? subreddit : `r/${subreddit}`;
}

function truncateEpisodeTitle(title: string): string {
  return title.length > 56 ? `${title.slice(0, 55).trimEnd()}…` : title;
}

const speedOptions = [0.5, 1.0, 1.25, 1.5, 2.0];

export default function PlayerScreen() {
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme();
  const palette = colorScheme === "dark" ? colors.dark : colors.light;
  const ui = useMemo(() => createAppUiStyles(palette), [palette]);
  const styles = useMemo(() => createStyles(palette, screenWidth), [palette, screenWidth]);

  const translateY = useRef(new Animated.Value(screenHeight)).current;

  useEffect(() => {
    translateY.setValue(screenHeight);
    Animated.timing(translateY, { toValue: 0, duration: 300, useNativeDriver: true }).start();
  }, [screenHeight, translateY]);
  
  const episode = useAudioStore((state) => state.currentEpisode);
  const progress = useAudioStore((state) => state.progress);
  const audioError = useAudioStore((state) => state.errorMessage);
  const playbackStatus = useAudioStore((state) => state.status);
  const monetization = useUserStore((state) => state.monetization);
  const profile = useUserStore((state) => state.profile);
  const isAnonymous = useUserStore((state) => state.isAnonymous);
  const accountTabEnabled = useUserStore((state) => state.safetyToggles.accountTabEnabled);
  const accountEntryRoute = resolveAccountEntryRoute(accountTabEnabled);
  const hasPlaylistAccess =
    !isAnonymous && (monetization.planTier === "pro" || monetization.entitlements.proAccess === "active");
  const hasDownloadAccess = Boolean(
    profile?.isPremium || profile?.planTier === "pro" || profile?.role === "admin" || profile?.role === "owner"
  );
  const { loading: playlistsLoading, playlists, refresh: refreshPlaylists, addEpisodeToPlaylist } = usePlaylists();
  const { refresh: refreshDownloads, isDownloaded, downloadEpisode, progressByEpisodeId } = useDownloads();
  
  const { 
    isReady, 
    isPlaying, 
    loading, 
    playbackMessage, 
    playbackSpeed,
    togglePlayback, 
    seekBy,
    setPlaybackSpeed,
    skipNext,
    skipPrevious,
    handlePlayerExit,
  } = usePlayer();
  
  const [iconUrl, setIconUrl] = useState<string | null>(null);

  const duration = progress.durationMillis > 0 ? Math.round(progress.durationMillis / 1000) : episode?.durationSeconds ?? 0;
  const position = Math.round(progress.positionMillis / 1000);
  const progressRatio = duration > 0 ? Math.min(1, position / duration) : 0;
  const isPlaybackLoading = loading || playbackStatus === "loading";
  const playbackButtonAccessibilityLabel = isPlaybackLoading
    ? "Audio is loading"
    : isPlaying
      ? "Pause playback"
      : playbackStatus === "error"
        ? "Retry playback"
        : "Play playback";
  const activeDownloadProgress = episode ? progressByEpisodeId[episode.id] : undefined;
  const isDownloadInProgress =
    activeDownloadProgress !== undefined &&
    activeDownloadProgress.status !== "completed" &&
    activeDownloadProgress.status !== "failed";
  const isEpisodeDownloaded = episode ? isDownloaded(episode.id) : false;
  const downloadProgressPercent =
    activeDownloadProgress && Number.isFinite(activeDownloadProgress.progress)
      ? Math.min(100, Math.max(0, Math.round(activeDownloadProgress.progress * 100)))
      : 0;
  const downloadButtonLabel = isDownloadInProgress
    ? activeDownloadProgress?.status === "checking"
      ? "Checking…"
      : activeDownloadProgress?.status === "saving"
        ? "Saving…"
        : `Downloading ${downloadProgressPercent}%`
    : isEpisodeDownloaded
      ? "Downloaded"
      : "Download";
  const shouldRenderActions = Boolean(episode) && !isAnonymous;

  useEffect(() => {
    let isMounted = true;

    const loadIcon = async () => {
      let nextIconUrl: string | null = null;
      if (episode) {
        try {
          nextIconUrl = await subredditIconService.getIconUrl(episode.subreddit);
          console.debug("[PlayerScreen] Loaded subreddit artwork for now playing", {
            subreddit: episode.subreddit,
            hasCustomArtwork: Boolean(nextIconUrl),
          });
        } catch (error) {
          console.warn("[PlayerScreen] Failed to load subreddit artwork for now playing", error);
        }
      }
      
      if (isMounted) {
        setIconUrl(nextIconUrl);
      }
    };

    void loadIcon();

    return () => {
      isMounted = false;
    };
  }, [episode]);

  useEffect(() => {
    if (isAnonymous) {
      return;
    }

    void refreshPlaylists();
    void refreshDownloads();
  }, [isAnonymous, refreshDownloads, refreshPlaylists]);

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s < 10 ? "0" : ""}${s}`;
  };

  const handleCycleSpeed = () => {
    const currentIndex = speedOptions.indexOf(playbackSpeed);
    const nextIndex = (currentIndex + 1) % speedOptions.length;
    const nextSpeed = speedOptions[nextIndex] ?? speedOptions[0];
    if (nextSpeed !== undefined) {
      setPlaybackSpeed(nextSpeed);
    }
  };

  const handleDismissPlayer = async () => {
    try {
      await handlePlayerExit();
    } catch (error: unknown) {
      console.warn("[PlayerScreen] Failed to finalize playback before dismissing", error);
    }

    const canGoBack = router.canGoBack();
    console.debug("[PlayerScreen] Closing now playing screen", { canGoBack });

    // animate out then navigate
    Animated.timing(translateY, { toValue: screenHeight, duration: 300, useNativeDriver: true }).start(() => {
      if (canGoBack) {
        router.back();
      } else {
        router.replace(PLAYER_FALLBACK_ROUTE);
      }
    });
  };

  const handleSaveToPlaylist = useCallback(() => {
    if (!episode) {
      return;
    }

    if (isAnonymous) {
      Alert.alert("Sign in required", "Sign in with email to save episodes to playlists.", [
        {
          style: "cancel",
          text: "Not now",
        },
        {
          text: "Sign In",
          onPress: () => {
            router.push(accountEntryRoute);
          },
        },
      ]);
      return;
    }

    if (!hasPlaylistAccess) {
      Alert.alert("Premium required", "Playlists are a Premium feature. Upgrade to continue.", [
        {
          style: "cancel",
          text: "Not now",
        },
        {
          text: "Upgrade",
          onPress: () => {
            router.push(PLAYER_PAYWALL_ROUTE);
          },
        },
      ]);
      return;
    }

    if (playlists.length === 0) {
      Alert.alert("No playlists yet", "Create a playlist in Library first.", [
        {
          style: "cancel",
          text: "Not now",
        },
        {
          text: "Open Library",
          onPress: () => {
            router.push("/(tabs)/library");
          },
        },
      ]);
      return;
    }

    const playlistButtons = playlists.map((playlist) => ({
      text: playlist.name,
      onPress: () => {
        void addEpisodeToPlaylist(playlist.id, episode.id)
          .then(() => {
            Alert.alert("Saved", `Added "${truncateEpisodeTitle(episode.title)}" to "${playlist.name}".`);
          })
          .catch((error: unknown) => {
            Alert.alert("Unable to save", error instanceof Error ? error.message : "Unable to add episode to playlist.");
          });
      },
    }));

    Alert.alert("Add to Playlist", `Choose a playlist for "${truncateEpisodeTitle(episode.title)}".`, [
      {
        style: "cancel",
        text: "Cancel",
      },
      ...playlistButtons,
    ]);
  }, [accountEntryRoute, addEpisodeToPlaylist, episode, hasPlaylistAccess, isAnonymous, playlists]);

  const handleDownloadEpisode = useCallback(() => {
    if (!episode || isDownloadInProgress) {
      return;
    }

    if (isAnonymous) {
      Alert.alert("Sign in to download", "Download episodes are available to Premium members with an account.", [
        {
          style: "cancel",
          text: "Not now",
        },
        {
          text: "Sign In",
          onPress: () => {
            router.push(accountEntryRoute);
          },
        },
      ]);
      return;
    }

    if (!hasDownloadAccess) {
      Alert.alert("Premium required", "Offline downloads are a Premium feature.", [
        {
          style: "cancel",
          text: "Not now",
        },
        {
          text: "Upgrade",
          onPress: () => {
            router.push(PLAYER_PAYWALL_ROUTE);
          },
        },
      ]);
      return;
    }

    if (isEpisodeDownloaded) {
      Alert.alert("Already downloaded", `"${truncateEpisodeTitle(episode.title)}" is already available offline.`);
      return;
    }

    void downloadEpisode(episode)
      .then((didDownload) => {
        if (!didDownload) {
          Alert.alert("Download failed", "Unable to download this episode right now. Please try again.");
          return;
        }

        Alert.alert("Downloaded", `"${truncateEpisodeTitle(episode.title)}" is now available offline.`);
        void refreshDownloads();
      })
      .catch((error: unknown) => {
        Alert.alert("Download failed", error instanceof Error ? error.message : "Unable to download this episode.");
      });
  }, [
    accountEntryRoute,
    downloadEpisode,
    episode,
    hasDownloadAccess,
    isAnonymous,
    isDownloadInProgress,
    isEpisodeDownloaded,
    refreshDownloads,
  ]);

  return (
    <Animated.View style={[ui.screen, { transform: [{ translateY }] }]}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + spacing.xs, justifyContent: "flex-start", paddingHorizontal: spacing.sm }]}>
        <Pressable onPress={handleDismissPlayer} style={styles.headerButton} hitSlop={BACK_BUTTON_HIT_SLOP} accessibilityLabel="Close player" accessibilityRole="button">
          <SafeSymbolIcon name="chevron.down" size={32} tintColor={palette.textPrimary} />
        </Pressable>
      </View>

      <ScrollView
        testID="player-static-scroll-container"
        scrollEnabled={false}
        bounces={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + spacing.lg }]}
      >
        {/* Artwork */}
        <View style={styles.artworkContainer}>
          <Image 
            source={iconUrl ? { uri: iconUrl } : require("@/assets/images/icon.png")}
            style={styles.artwork} 
          />
        </View>

        {/* Title Info */}
        <View style={styles.infoContainer}>
          <View style={styles.titleRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title} numberOfLines={2}>
                {episode?.title ?? "No episode selected"}
              </Text>
              <Text style={styles.subtitle} numberOfLines={1}>
                {toSubredditLabel(episode?.subreddit)}
              </Text>
            </View>
          </View>
          
          {playbackMessage ? <Text style={styles.playbackMessage}>{playbackMessage}</Text> : null}
          {audioError ? (
            <View style={styles.errorBlock}>
              <Text style={styles.errorMessage}>{audioError}</Text>
              <Pressable
                accessibilityRole="button"
                style={styles.errorRecoveryButton}
                onPress={handleDismissPlayer}
              >
                <Text style={styles.errorRecoveryButtonText}>Go Back</Text>
              </Pressable>
            </View>
          ) : null}
        </View>

        {/* Voice Selector for multi-voice episodes */}
        {episode && <VoiceSelector episode={episode} palette={palette} />}

        {/* Progress */}
        <View style={styles.progressContainer}>
          <View style={styles.progressBarBg}>
            <View style={[styles.progressBarFill, { width: `${progressRatio * 100}%` }]} />
            <View style={[styles.progressKnob, { left: `${progressRatio * 100}%` }]} />
          </View>
          <View style={styles.timeRow}>
            <Text style={styles.timeText}>{formatTime(position)}</Text>
            <Text style={styles.timeText}>{formatTime(duration)}</Text>
          </View>
        </View>

        {/* Action Buttons */}
        {shouldRenderActions && (
          <View style={styles.actionsContainer}>
            <Pressable
              style={[styles.actionButton, playlistsLoading ? styles.actionButtonDisabled : null]}
              onPress={handleSaveToPlaylist}
              accessibilityRole="button"
              disabled={playlistsLoading}
            >
              <SafeSymbolIcon name="bookmark.fill" size={18} tintColor={palette.textPrimary} />
              <Text style={styles.actionButtonText}>Save to Playlist</Text>
            </Pressable>
            <Pressable
              testID="player-download-action"
              style={[
                styles.actionButton,
                isEpisodeDownloaded ? styles.downloadedActionButton : null,
                isDownloadInProgress ? styles.actionButtonDisabled : null,
              ]}
              onPress={handleDownloadEpisode}
              accessibilityRole="button"
              disabled={isDownloadInProgress}
            >
              <SafeSymbolIcon
                name={isEpisodeDownloaded ? "checkmark.circle.fill" : "arrow.down.circle"}
                size={18}
                tintColor={isEpisodeDownloaded ? palette.success : palette.textPrimary}
              />
              <Text style={[styles.actionButtonText, isEpisodeDownloaded ? styles.downloadedActionButtonText : null]}>
                {downloadButtonLabel}
              </Text>
            </Pressable>
          </View>
        )}

        {/* Primary Controls */}
        <View style={styles.controlsContainer}>
          <Pressable onPress={() => skipPrevious()} style={styles.secondaryControl}>
            <SafeSymbolIcon name="backward.end.fill" size={32} tintColor={palette.textPrimary} />
          </Pressable>

          <Pressable onPress={() => seekBy(-15000)} style={styles.secondaryControl} disabled={!isReady || isPlaybackLoading}>
            <SafeSymbolIcon name="gobackward.15" size={36} tintColor={palette.textPrimary} />
          </Pressable>
          
          <Pressable 
            onPress={() => togglePlayback()} 
            style={styles.playButton}
            hitSlop={PLAY_BUTTON_HIT_SLOP}
            disabled={!isReady}
            accessibilityLabel={playbackButtonAccessibilityLabel}
            accessibilityRole="button"
          >
            {isPlaybackLoading ? (
              <ActivityIndicator testID="player-playback-loading" color={palette.background} />
            ) : (
              <SafeSymbolIcon 
                testID="player-playback-icon"
                name={isPlaying ? "pause.fill" : "play.fill"} 
                size={40} 
                tintColor={palette.background} 
                style={!isPlaying ? { marginLeft: 4 } : null}
              />
            )}
          </Pressable>

          <Pressable onPress={() => seekBy(15000)} style={styles.secondaryControl} disabled={!isReady || isPlaybackLoading}>
            <SafeSymbolIcon name="goforward.15" size={36} tintColor={palette.textPrimary} />
          </Pressable>

          <Pressable onPress={() => skipNext()} style={styles.secondaryControl}>
            <SafeSymbolIcon name="forward.end.fill" size={32} tintColor={palette.textPrimary} />
          </Pressable>
        </View>

        {/* Footer Controls */}
        <View style={styles.footerControls}>
          <Pressable onPress={handleCycleSpeed} style={styles.speedButton}>
            <Text style={styles.speedText}>{playbackSpeed}x</Text>
          </Pressable>
        </View>
      </ScrollView>
    </Animated.View>
  );
}

const createStyles = (palette: AppPalette, screenWidth: number) =>
  StyleSheet.create({
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: spacing.md,
      paddingBottom: spacing.xs,
    },
    headerButton: {
      width: 56,
      height: 56,
      borderRadius: 28,
      alignItems: "center",
      justifyContent: "center",
    },
    headerTitle: {
      fontSize: 12,
      fontWeight: "700",
      letterSpacing: 1,
      color: palette.textSecondary,
    },
    scrollContent: {
      flexGrow: 1,
      paddingHorizontal: spacing.xl,
    },
    artworkContainer: {
      marginTop: spacing.md,
      alignItems: "center",
      boxShadow: "0px 12px 16px rgba(0,0,0,0.4)",
    },
    artwork: {
      width: screenWidth - spacing.xl * 2,
      height: screenWidth - spacing.xl * 2,
      borderRadius: 8,
      backgroundColor: palette.surfaceElevated,
    },
    infoContainer: {
      marginTop: spacing.xxl,
      marginBottom: spacing.lg,
    },
    titleRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    title: {
      fontSize: 24,
      fontWeight: "800",
      color: palette.textPrimary,
      marginBottom: 4,
      letterSpacing: -0.5,
    },
    subtitle: {
      fontSize: 18,
      fontWeight: "600",
      color: palette.textSecondary,
    },
    playbackMessage: {
      marginTop: spacing.sm,
      fontSize: 14,
      color: palette.textSecondary,
      fontWeight: "500",
    },
    errorMessage: {
      fontSize: 14,
      color: palette.danger,
    },
    errorBlock: {
      marginTop: spacing.sm,
      gap: spacing.xs,
    },
    errorRecoveryButton: {
      alignSelf: "flex-start",
      borderColor: palette.border,
      borderRadius: 9999,
      borderWidth: 1,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
    },
    errorRecoveryButtonText: {
      color: palette.textPrimary,
      fontSize: 13,
      fontWeight: "600",
      textTransform: "uppercase",
    },
    progressContainer: {
      marginBottom: spacing.xl,
      marginTop: spacing.md,
    },
    progressBarBg: {
      height: 4,
      backgroundColor: palette.border,
      borderRadius: 2,
      marginBottom: 12,
      width: "100%",
      position: "relative",
    },
    progressBarFill: {
      height: 4,
      backgroundColor: palette.textPrimary,
      borderRadius: 2,
    },
    progressKnob: {
      width: 12,
      height: 12,
      borderRadius: 6,
      backgroundColor: palette.textPrimary,
      position: "absolute",
      top: -4,
      marginLeft: -6,
    },
    timeRow: {
      flexDirection: "row",
      justifyContent: "space-between",
    },
    timeText: {
      fontSize: 12,
      fontWeight: "500",
      color: palette.textMuted,
      fontVariant: ["tabular-nums"],
    },
    actionsContainer: {
      flexDirection: "row",
      gap: spacing.sm,
      marginBottom: spacing.xl,
      marginTop: spacing.lg,
    },
    actionButton: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: spacing.xs,
      backgroundColor: palette.surfaceElevated,
      borderColor: palette.border,
      borderWidth: 1,
      borderRadius: 8,
      paddingVertical: spacing.sm,
      paddingHorizontal: spacing.md,
    },
    actionButtonDisabled: {
      opacity: 0.6,
    },
    downloadedActionButton: {
      borderColor: palette.success,
      backgroundColor: palette.accentMuted,
    },
    actionButtonText: {
      fontSize: 13,
      fontWeight: "600",
      color: palette.textPrimary,
    },
    downloadedActionButtonText: {
      color: palette.success,
    },
    controlsContainer: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      width: "100%",
      marginTop: spacing.sm,
    },
    secondaryControl: {
      width: 48,
      height: 48,
      alignItems: "center",
      justifyContent: "center",
    },
    playButton: {
      width: 84,
      height: 84,
      borderRadius: 42,
      backgroundColor: palette.textPrimary,
      alignItems: "center",
      justifyContent: "center",
      boxShadow: "0px 4px 8px rgba(0,0,0,0.2)",
    },
    footerControls: {
      flexDirection: "row",
      alignItems: "center",
      marginTop: spacing.xxl,
      paddingHorizontal: spacing.xs,
    },
    speedButton: {
      backgroundColor: palette.surfaceElevated,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 6,
      borderWidth: 1,
      borderColor: palette.border,
    },
    speedText: {
      fontSize: 12,
      fontWeight: "700",
      color: palette.textPrimary,
    },
  });
