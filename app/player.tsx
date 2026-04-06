import { useEffect, useMemo, useState } from "react";
import { Image } from "expo-image";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, Dimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";

import { usePlayer } from "@/src/features/player";
import { useColorScheme } from "@/src/hooks/useColorScheme";
import { subredditIconService } from "@/src/services";
import { useAudioStore, useUserStore } from "@/src/store";
import { colors, createAppUiStyles, spacing, type AppPalette } from "@/src/theme";

const SCREEN_WIDTH = Dimensions.get("window").width;
const BACK_BUTTON_HIT_SLOP = 12;
const PLAY_BUTTON_HIT_SLOP = 14;
const PLAYER_FALLBACK_ROUTE = "/(tabs)";

function toSubredditLabel(subreddit: string | undefined): string {
  if (!subreddit) {
    return "r/unknown";
  }
  return subreddit.startsWith("r/") ? subreddit : `r/${subreddit}`;
}

const speedOptions = [0.5, 1.0, 1.25, 1.5, 2.0];

export default function PlayerScreen() {
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme();
  const palette = colorScheme === "dark" ? colors.dark : colors.light;
  const ui = useMemo(() => createAppUiStyles(palette), [palette]);
  const styles = useMemo(() => createStyles(palette), [palette]);
  
  const episode = useAudioStore((state) => state.currentEpisode);
  const progress = useAudioStore((state) => state.progress);
  const audioError = useAudioStore((state) => state.errorMessage);
  const monetization = useUserStore((state) => state.monetization);
  const isAnonymous = useUserStore((state) => state.isAnonymous);
  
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
    skipPrevious
  } = usePlayer();
  
  const [iconUrl, setIconUrl] = useState<string | null>(null);

  const duration = progress.durationMillis > 0 ? Math.round(progress.durationMillis / 1000) : episode?.durationSeconds ?? 0;
  const position = Math.round(progress.positionMillis / 1000);
  const progressRatio = duration > 0 ? Math.min(1, position / duration) : 0;

  useEffect(() => {
    const loadPlayerIconFont = async (): Promise<void> => {
      if (typeof Ionicons.loadFont !== "function") {
        return;
      }

      try {
        await Ionicons.loadFont();
        console.debug("[PlayerScreen] Ionicons font loaded for playback controls");
      } catch (error) {
        console.warn("[PlayerScreen] Failed to preload Ionicons font", error);
      }
    };

    void loadPlayerIconFont();
  }, []);

  useEffect(() => {
    if (!episode) {
      setIconUrl(null);
      return;
    }

    let isMounted = true;
    void subredditIconService
      .getIconUrl(episode.subreddit)
      .then((nextIconUrl) => {
        if (isMounted) {
          setIconUrl(nextIconUrl);
          console.debug("[PlayerScreen] Loaded subreddit artwork for now playing", {
            subreddit: episode.subreddit,
            hasCustomArtwork: Boolean(nextIconUrl),
          });
        }
      })
      .catch((error) => {
        console.warn("[PlayerScreen] Failed to load subreddit artwork for now playing", error);
        if (isMounted) {
          setIconUrl(null);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [episode]);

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

  const handleDismissPlayer = () => {
    const canDismiss = router.canDismiss();
    const canGoBack = router.canGoBack();
    console.debug("[PlayerScreen] Closing now playing screen", { canDismiss, canGoBack });

    if (canDismiss) {
      router.dismiss();
      return;
    }

    if (canGoBack) {
      router.dismissTo(PLAYER_FALLBACK_ROUTE);
      return;
    }

    router.replace(PLAYER_FALLBACK_ROUTE);
  };

  return (
    <View style={ui.screen}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + spacing.xs, justifyContent: "flex-start", paddingHorizontal: spacing.sm }]}>
        <Pressable onPress={handleDismissPlayer} style={styles.headerButton} hitSlop={BACK_BUTTON_HIT_SLOP}>
          <Ionicons name="chevron-down" size={32} color={palette.textPrimary} />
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
        {episode && (
          <View style={styles.actionsContainer}>
            {!isAnonymous && (
              <Pressable style={styles.actionButton} onPress={() => {}} accessibilityRole="button">
                <Ionicons name="bookmark" size={18} color={palette.textPrimary} />
                <Text style={styles.actionButtonText}>Save to Playlist</Text>
              </Pressable>
            )}
            {monetization.planTier === "pro" && (
              <Pressable style={styles.actionButton} onPress={() => {}} accessibilityRole="button">
                <Ionicons name="download" size={18} color={palette.textPrimary} />
                <Text style={styles.actionButtonText}>Download</Text>
              </Pressable>
            )}
          </View>
        )}

        {/* Primary Controls */}
        <View style={styles.controlsContainer}>
          <Pressable onPress={() => skipPrevious()} style={styles.secondaryControl}>
            <Ionicons name="play-skip-back" size={32} color={palette.textPrimary} />
          </Pressable>

          <Pressable onPress={() => seekBy(-15000)} style={styles.secondaryControl} disabled={!isReady || loading}>
             <Ionicons name="play-back" size={36} color={palette.textPrimary} />
          </Pressable>
          
          <Pressable 
            onPress={() => togglePlayback()} 
            style={styles.playButton}
            hitSlop={PLAY_BUTTON_HIT_SLOP}
            disabled={!isReady}
          >
            {loading ? (
              <ActivityIndicator color={palette.background} />
            ) : (
              <Ionicons 
                name={isPlaying ? "pause" : "play"} 
                size={40} 
                color={palette.background} 
                style={!isPlaying ? { marginLeft: 4 } : null}
              />
            )}
          </Pressable>

          <Pressable onPress={() => seekBy(15000)} style={styles.secondaryControl} disabled={!isReady || loading}>
            <Ionicons name="play-forward" size={36} color={palette.textPrimary} />
          </Pressable>

          <Pressable onPress={() => skipNext()} style={styles.secondaryControl}>
            <Ionicons name="play-skip-forward" size={32} color={palette.textPrimary} />
          </Pressable>
        </View>

        {/* Footer Controls */}
        <View style={styles.footerControls}>
          <Pressable onPress={handleCycleSpeed} style={styles.speedButton}>
            <Text style={styles.speedText}>{playbackSpeed}x</Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

const createStyles = (palette: AppPalette) =>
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
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 12 },
      shadowOpacity: 0.4,
      shadowRadius: 16,
      elevation: 15,
    },
    artwork: {
      width: SCREEN_WIDTH - spacing.xl * 2,
      height: SCREEN_WIDTH - spacing.xl * 2,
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
    actionButtonText: {
      fontSize: 13,
      fontWeight: "600",
      color: palette.textPrimary,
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
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.2,
      shadowRadius: 8,
      elevation: 5,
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
