import { useEffect, useMemo, useState } from "react";
import { Image } from "expo-image";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, Dimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";

import { usePlayer } from "@/src/features/player";
import { useColorScheme } from "@/src/hooks/useColorScheme";
import { subredditIconService } from "@/src/services";
import { useAudioStore } from "@/src/store";
import { colors, createAppUiStyles, spacing, type AppPalette } from "@/src/theme";

const SCREEN_WIDTH = Dimensions.get("window").width;

function toSubredditLabel(subreddit: string | undefined): string {
  if (!subreddit) {
    return "r/unknown";
  }
  return subreddit.startsWith("r/") ? subreddit : `r/${subreddit}`;
}

export default function PlayerScreen() {
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme();
  const palette = colorScheme === "dark" ? colors.dark : colors.light;
  const ui = useMemo(() => createAppUiStyles(palette), [palette]);
  const styles = useMemo(() => createStyles(palette), [palette]);
  
  const episode = useAudioStore((state) => state.currentEpisode);
  const progress = useAudioStore((state) => state.progress);
  const audioError = useAudioStore((state) => state.errorMessage);
  const { isReady, isPlaying, loading, playbackMessage, togglePlayback, seekBy } = usePlayer();
  const [iconUrl, setIconUrl] = useState<string | null>(null);

  const duration = progress.durationMillis > 0 ? Math.round(progress.durationMillis / 1000) : episode?.durationSeconds ?? 0;
  const position = Math.round(progress.positionMillis / 1000);
  const progressRatio = duration > 0 ? Math.min(1, position / duration) : 0;

  useEffect(() => {
    if (!episode) {
      setIconUrl(null);
      return;
    }

    let isMounted = true;
    void subredditIconService.getIconUrl(episode.subreddit).then((nextIconUrl) => {
      if (isMounted) {
        setIconUrl(nextIconUrl);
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

  return (
    <View style={ui.screen}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + spacing.xs }]}>
        <Pressable onPress={() => router.back()} style={styles.headerButton}>
          <Text style={{ fontSize: 24, color: palette.textPrimary }}>⌄</Text>
        </Pressable>
        <Text style={styles.headerTitle}>NOW PLAYING</Text>
        <View style={styles.headerButton} /> 
      </View>

      <ScrollView contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + spacing.xxxl }]}>
        {/* Artwork */}
        <View style={styles.artworkContainer}>
          <Image 
            source={iconUrl ? { uri: iconUrl } : require("@/assets/images/icon.png")}
            style={styles.artwork} 
          />
        </View>

        {/* Title Info */}
        <View style={styles.infoContainer}>
          <Text style={styles.title} numberOfLines={2}>
            {episode?.title ?? "No episode selected"}
          </Text>
          <Text style={styles.subtitle} numberOfLines={1}>
            {toSubredditLabel(episode?.subreddit)}
          </Text>
          {playbackMessage ? <Text style={styles.playbackMessage}>{playbackMessage}</Text> : null}
          {audioError ? (
            <View style={styles.errorBlock}>
              <Text style={styles.errorMessage}>{audioError}</Text>
              <Pressable
                accessibilityRole="button"
                style={styles.errorRecoveryButton}
                onPress={() => router.back()}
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
          </View>
          <View style={styles.timeRow}>
            <Text style={styles.timeText}>{formatTime(position)}</Text>
            <Text style={styles.timeText}>{formatTime(duration)}</Text>
          </View>
        </View>

        {/* Controls */}
        <View style={styles.controlsContainer}>
          <Pressable onPress={() => seekBy(-15000)} style={styles.secondaryControl} disabled={!isReady || loading}>
             <Text style={[styles.controlText, { color: palette.textPrimary }]}>-15</Text>
          </Pressable>
          
          <Pressable 
            onPress={() => togglePlayback()} 
            style={styles.playButton}
            disabled={!isReady}
          >
            {loading ? (
              <ActivityIndicator color={palette.background} />
            ) : (
              <Text style={styles.playIcon}>{isPlaying ? "⏸" : "▶"}</Text>
            )}
          </Pressable>

          <Pressable onPress={() => seekBy(15000)} style={styles.secondaryControl} disabled={!isReady || loading}>
            <Text style={[styles.controlText, { color: palette.textPrimary }]}>+15</Text>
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
      width: 48,
      height: 48,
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
      paddingHorizontal: spacing.lg,
    },
    artworkContainer: {
      marginTop: spacing.xl,
      alignItems: "center",
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.3,
      shadowRadius: 12,
      elevation: 10,
    },
    artwork: {
      width: SCREEN_WIDTH - spacing.lg * 2,
      height: SCREEN_WIDTH - spacing.lg * 2,
      borderRadius: 12,
      backgroundColor: palette.surfaceElevated,
    },
    infoContainer: {
      marginTop: spacing.xl,
      marginBottom: spacing.lg,
    },
    title: {
      fontSize: 24,
      fontWeight: "800",
      color: palette.textPrimary,
      marginBottom: 4,
    },
    subtitle: {
      fontSize: 18,
      color: palette.textSecondary,
    },
    playbackMessage: {
      marginTop: spacing.xs,
      fontSize: 14,
      color: palette.textSecondary,
    },
    errorMessage: {
      fontSize: 14,
      color: "#ff5f56",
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
    },
    progressBarBg: {
      height: 4,
      backgroundColor: palette.surfaceElevated,
      borderRadius: 2,
      marginBottom: 8,
      width: "100%",
    },
    progressBarFill: {
      height: 4,
      backgroundColor: palette.accent,
      borderRadius: 2,
    },
    timeRow: {
      flexDirection: "row",
      justifyContent: "space-between",
    },
    timeText: {
      fontSize: 12,
      color: palette.textMuted,
      fontVariant: ["tabular-nums"],
    },
    controlsContainer: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: spacing.xl,
      width: "100%",
    },
    secondaryControl: {
      width: 48,
      height: 48,
      alignItems: "center",
      justifyContent: "center",
    },
    controlText: {
      fontSize: 16,
      fontWeight: "600",
    },
    playButton: {
      width: 72,
      height: 72,
      borderRadius: 36,
      backgroundColor: palette.textPrimary, // White play button
      alignItems: "center",
      justifyContent: "center",
    },
    playIcon: {
      fontSize: 28,
      color: palette.background, // Dark icon
      marginLeft: 2, 
    },
  });
