import { useEffect, useMemo, useState } from "react";
import { Image } from "expo-image";
import { ActionSheetIOS, ActivityIndicator, Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View, Dimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Ionicons, MaterialIcons } from "@expo/vector-icons";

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
    handlePlayerExit
  } = usePlayer();
  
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

  const handleCycleSpeed = () => {
    const currentIndex = speedOptions.indexOf(playbackSpeed);
    const nextIndex = (currentIndex + 1) % speedOptions.length;
    const nextSpeed = speedOptions[nextIndex] ?? speedOptions[0];
    if (nextSpeed !== undefined) {
      setPlaybackSpeed(nextSpeed);
    }
  };

  const handleDismissPlayer = () => {
    router.back();
  };

  const handleOptions = () => {
    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          options: ["Cancel", "Share", "Report Issue"],
          cancelButtonIndex: 0,
        },
        (buttonIndex) => {
          if (buttonIndex === 1) {
            Alert.alert("Share", "Sharing episode...");
          } else if (buttonIndex === 2) {
            Alert.alert("Report Issue", "Issue reported.");
          }
        }
      );
    } else {
      Alert.alert("Options", "Select an option", [
        { text: "Share", onPress: () => Alert.alert("Share", "Sharing episode...") },
        { text: "Report Issue", onPress: () => Alert.alert("Report Issue", "Issue reported.") },
        { text: "Cancel", style: "cancel" },
      ]);
    }
  };

  return (
    <View style={ui.screen}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + spacing.xs, justifyContent: "flex-start", paddingHorizontal: spacing.sm }]}>
        <Pressable onPress={handleDismissPlayer} style={styles.headerButton}>
          <Ionicons name="chevron-down" size={32} color={palette.textPrimary} />
        </Pressable>
        <Pressable onPress={handleOptions} style={styles.headerButton}>
          <Ionicons name="ellipsis-horizontal" size={24} color={palette.textPrimary} />
        </Pressable>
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
          <View style={styles.titleRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title} numberOfLines={2}>
                {episode?.title ?? "No episode selected"}
              </Text>
              <Text style={styles.subtitle} numberOfLines={1}>
                {toSubredditLabel(episode?.subreddit)}
              </Text>
            </View>
            <Pressable style={styles.heartButton}>
              <Ionicons name="heart-outline" size={28} color={palette.textPrimary} />
            </Pressable>
          </View>
          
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
            <View style={[styles.progressKnob, { left: `${progressRatio * 100}%` }]} />
          </View>
          <View style={styles.timeRow}>
            <Text style={styles.timeText}>{formatTime(position)}</Text>
            <Text style={styles.timeText}>{formatTime(duration)}</Text>
          </View>
        </View>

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
            disabled={!isReady}
          >
            {loading ? (
              <ActivityIndicator color={palette.background} />
            ) : (
              <Ionicons 
                name={isPlaying ? "pause" : "play"} 
                size={38} 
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
          
          <View style={{ flex: 1 }} />
          
          <Pressable style={styles.footerIconButton}>
            <Ionicons name="share-outline" size={22} color={palette.textSecondary} />
          </Pressable>
          
          <Pressable style={styles.footerIconButton}>
            <Ionicons name="list" size={24} color={palette.textSecondary} />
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
    heartButton: {
      padding: spacing.xs,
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
      width: 76,
      height: 76,
      borderRadius: 38,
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
    footerIconButton: {
      padding: spacing.sm,
      marginLeft: spacing.xs,
    },
  });
