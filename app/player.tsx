import { useMemo } from "react";
import { Image } from "expo-image";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { usePlayer } from "@/src/features/player";
import { useColorScheme } from "@/src/hooks/useColorScheme";
import { useAudioStore } from "@/src/store";
import { colors, createAppUiStyles, type AppPalette } from "@/src/theme";

export default function PlayerScreen() {
  const colorScheme = useColorScheme();
  const palette = colorScheme === "dark" ? colors.dark : colors.light;
  const ui = useMemo(() => createAppUiStyles(palette), [palette]);
  const styles = useMemo(() => createStyles(palette), [palette]);
  const episode = useAudioStore((state) => state.currentEpisode);
  const progress = useAudioStore((state) => state.progress);
  const errorMessage = useAudioStore((state) => state.errorMessage);
  const { isReady, isPlaying, loading, togglePlayback, seekBy } = usePlayer();

  const duration = progress.durationMillis > 0 ? Math.round(progress.durationMillis / 1000) : episode?.durationSeconds ?? 0;
  const position = Math.round(progress.positionMillis / 1000);
  const progressRatio = duration > 0 ? Math.min(1, position / duration) : 0;

  return (
    <ScrollView
      style={ui.screen}
      contentContainerStyle={ui.contentContainer}
      contentInsetAdjustmentBehavior="automatic"
    >
      <View style={styles.playerCard}>
        <View style={styles.artworkPlaceholder}>
          <Image source="sf:mic.fill" style={styles.heroSymbol} tintColor={palette.accent} />
        </View>
        <Text style={styles.episodeTitle} selectable>
          {episode?.title ?? "No episode loaded"}
        </Text>
        <Text style={styles.episodeSubtitle} selectable>
          {episode?.subreddit ?? "r/subreddit"} • {position}s / {duration}s
        </Text>

        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${progressRatio * 100}%` }]} />
        </View>

        <View style={styles.controlRow}>
          <Pressable style={styles.controlButton} accessibilityRole="button" onPress={() => void seekBy(-15000)}>
            <Image source="sf:gobackward.15" style={styles.controlIcon} tintColor={palette.textPrimary} />
          </Pressable>
          <Pressable style={styles.playButton} accessibilityRole="button" onPress={() => void togglePlayback()}>
            <Image
              source={isPlaying ? "sf:pause.fill" : "sf:play.fill"}
              style={styles.playIcon}
              tintColor="#FFFFFF"
            />
          </Pressable>
          <Pressable style={styles.controlButton} accessibilityRole="button" onPress={() => void seekBy(15000)}>
            <Image source="sf:goforward.15" style={styles.controlIcon} tintColor={palette.textPrimary} />
          </Pressable>
        </View>
      </View>

      <View style={ui.placeholderCard}>
        <View style={ui.placeholderHeader}>
          <ActivityIndicator size="small" color={palette.accent} />
          <Text style={ui.placeholderTitle}>Playback State</Text>
        </View>
        <Text style={ui.bodyText} selectable>
          {loading
            ? "Loading audio stream..."
            : isReady
              ? isPlaying
                ? "Playback is active."
                : "Playback is paused."
              : "No active episode selected."}
        </Text>
      </View>

      <View style={ui.errorCard}>
        <Text style={ui.sectionTitle}>Playback Errors</Text>
        <Text style={ui.errorText} selectable>
          {errorMessage ?? "No active playback errors."}
        </Text>
      </View>
    </ScrollView>
  );
}

const createStyles = (palette: AppPalette) =>
  StyleSheet.create({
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
    heroSymbol: {
      height: 56,
      width: 56,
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
    controlIcon: {
      height: 30,
      width: 30,
    },
    playButton: {
      alignItems: "center",
      backgroundColor: palette.accent,
      borderRadius: 32,
      height: 64,
      justifyContent: "center",
      width: 64,
    },
    playIcon: {
      height: 34,
      width: 34,
    },
  });
