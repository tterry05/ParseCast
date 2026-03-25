import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useMemo } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { usePlayer } from "@/src/features/player";
import { useColorScheme } from "@/src/hooks/useColorScheme";
import { useAudioStore } from "@/src/store";
import { colors, type AppPalette } from "@/src/theme/colors";

export default function PlayerScreen() {
  const colorScheme = useColorScheme();
  const palette = colorScheme === "dark" ? colors.dark : colors.light;
  const styles = useMemo(() => createStyles(palette), [palette]);
  const episode = useAudioStore((state) => state.currentEpisode);
  const progress = useAudioStore((state) => state.progress);
  const errorMessage = useAudioStore((state) => state.errorMessage);
  const { isReady, isPlaying, loading, togglePlayback, seekBy } = usePlayer();

  const duration = progress.durationMillis > 0 ? Math.round(progress.durationMillis / 1000) : episode?.durationSeconds ?? 0;
  const position = Math.round(progress.positionMillis / 1000);
  const progressRatio = duration > 0 ? Math.min(1, position / duration) : 0;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.contentContainer}>
      <View style={styles.topRow}>
        <Text style={styles.modalTitle}>Now Playing</Text>
        <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.doneButton}>
          <Text style={styles.doneButtonText}>Done</Text>
        </Pressable>
      </View>

      <View style={styles.playerCard}>
        <View style={styles.artworkPlaceholder}>
          <MaterialCommunityIcons name="podcast" color={palette.accent} size={56} />
        </View>
        <Text style={styles.episodeTitle}>{episode?.title ?? "No episode loaded"}</Text>
        <Text style={styles.episodeSubtitle}>
          {episode?.subreddit ?? "r/subreddit"} • {position}s / {duration}s
        </Text>

        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${progressRatio * 100}%` }]} />
        </View>

        <View style={styles.controlRow}>
          <Pressable style={styles.controlButton} accessibilityRole="button" onPress={() => void seekBy(-15000)}>
            <MaterialCommunityIcons name="rewind-15" color={palette.textPrimary} size={28} />
          </Pressable>
          <Pressable style={styles.playButton} accessibilityRole="button" onPress={() => void togglePlayback()}>
            <MaterialCommunityIcons name={isPlaying ? "pause" : "play"} color="#FFFFFF" size={32} />
          </Pressable>
          <Pressable style={styles.controlButton} accessibilityRole="button" onPress={() => void seekBy(15000)}>
            <MaterialCommunityIcons name="fast-forward-15" color={palette.textPrimary} size={28} />
          </Pressable>
        </View>
      </View>

      <View style={styles.placeholderCard}>
        <View style={styles.placeholderHeader}>
          <ActivityIndicator size="small" color={palette.accent} />
          <Text style={styles.placeholderTitle}>Playback State</Text>
        </View>
        <Text style={styles.bodyText}>
          {loading
            ? "Loading audio stream..."
            : isReady
              ? isPlaying
                ? "Playback is active."
                : "Playback is paused."
              : "No active episode selected."}
        </Text>
      </View>

      <View style={styles.errorCard}>
        <Text style={styles.sectionTitle}>Playback Errors</Text>
        <Text style={styles.errorText}>{errorMessage ?? "No active playback errors."}</Text>
      </View>
    </ScrollView>
  );
}

const createStyles = (palette: AppPalette) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: palette.background,
    },
    contentContainer: {
      padding: 16,
      paddingBottom: 32,
    },
    topRow: {
      alignItems: "center",
      flexDirection: "row",
      justifyContent: "space-between",
      marginBottom: 12,
    },
    modalTitle: {
      color: palette.textPrimary,
      fontSize: 22,
      fontWeight: "700",
    },
    doneButton: {
      backgroundColor: palette.surfaceElevated,
      borderColor: palette.border,
      borderRadius: 8,
      borderWidth: 1,
      paddingHorizontal: 12,
      paddingVertical: 7,
    },
    doneButtonText: {
      color: palette.textPrimary,
      fontSize: 14,
      fontWeight: "600",
    },
    playerCard: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: 16,
      borderWidth: 1,
      marginBottom: 12,
      padding: 16,
    },
    artworkPlaceholder: {
      alignItems: "center",
      aspectRatio: 1,
      backgroundColor: palette.surfaceElevated,
      borderColor: palette.border,
      borderRadius: 16,
      borderWidth: 1,
      justifyContent: "center",
      marginBottom: 14,
      width: "100%",
    },
    episodeTitle: {
      color: palette.textPrimary,
      fontSize: 18,
      fontWeight: "700",
      marginBottom: 4,
      textAlign: "center",
    },
    episodeSubtitle: {
      color: palette.textSecondary,
      fontSize: 14,
      marginBottom: 12,
      textAlign: "center",
    },
    progressTrack: {
      backgroundColor: palette.border,
      borderRadius: 999,
      height: 8,
      marginBottom: 16,
      overflow: "hidden",
      width: "100%",
    },
    progressFill: {
      backgroundColor: palette.accent,
      height: "100%",
      width: "35%",
    },
    controlRow: {
      alignItems: "center",
      flexDirection: "row",
      justifyContent: "space-around",
    },
    controlButton: {
      alignItems: "center",
      backgroundColor: palette.surfaceElevated,
      borderColor: palette.border,
      borderRadius: 28,
      borderWidth: 1,
      height: 56,
      justifyContent: "center",
      width: 56,
    },
    playButton: {
      alignItems: "center",
      backgroundColor: palette.accent,
      borderRadius: 32,
      height: 64,
      justifyContent: "center",
      width: 64,
    },
    placeholderCard: {
      backgroundColor: palette.accentMuted,
      borderColor: palette.border,
      borderRadius: 16,
      borderWidth: 1,
      marginBottom: 12,
      padding: 16,
    },
    placeholderHeader: {
      alignItems: "center",
      flexDirection: "row",
      marginBottom: 10,
    },
    placeholderTitle: {
      color: palette.textPrimary,
      fontSize: 15,
      fontWeight: "700",
      marginLeft: 8,
    },
    bodyText: {
      color: palette.textSecondary,
      fontSize: 14,
      lineHeight: 20,
    },
    errorCard: {
      backgroundColor: palette.surface,
      borderColor: palette.danger,
      borderRadius: 16,
      borderWidth: 1,
      marginBottom: 12,
      padding: 16,
    },
    sectionTitle: {
      color: palette.textPrimary,
      fontSize: 16,
      fontWeight: "700",
      marginBottom: 10,
    },
    errorText: {
      color: palette.danger,
      fontSize: 14,
      lineHeight: 20,
    },
  });
