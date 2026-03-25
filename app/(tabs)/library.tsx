import { useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { useLibrary } from "@/src/features/library";
import { useColorScheme } from "@/src/hooks/useColorScheme";
import { createInterstitialAd } from "@/src/services/monetization";
import { colors, createAppUiStyles, type AppPalette } from "@/src/theme";

export default function LibraryScreen() {
  const colorScheme = useColorScheme();
  const palette = colorScheme === "dark" ? colors.dark : colors.light;
  const ui = useMemo(() => createAppUiStyles(palette), [palette]);
  const styles = useMemo(() => createStyles(palette), [palette]);
  const { loading, episodes, errorMessage, refresh, removeEpisode } = useLibrary();
  const interstitialCounter = useMemo(() => episodes.length, [episodes.length]);
  const [interstitialError, setInterstitialError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  return (
    <ScrollView
      style={ui.screen}
      contentContainerStyle={ui.contentContainer}
      contentInsetAdjustmentBehavior="automatic"
    >
      <View style={ui.heroCard}>
        <Text style={ui.heroTitle} selectable>
          Your Library
        </Text>
        <Text style={ui.heroSubtitle}>
          Saved episodes and recently generated stories will show up here.
        </Text>
      </View>

      <View style={ui.card}>
        <Text style={ui.sectionTitle}>Saved Episodes</Text>
        {episodes.length === 0 ? (
          <Text style={ui.bodyText}>No saved episodes yet.</Text>
        ) : (
          episodes.map((episode) => (
            <View key={episode.id} style={styles.listRow}>
              <View style={styles.listTextWrap}>
                <Text style={styles.episodeTitle} selectable>
                  {episode.title}
                </Text>
                <Text style={styles.episodeMeta} selectable>
                  {episode.subreddit} • {episode.durationSeconds ?? 0}s
                </Text>
              </View>
              <View style={styles.actionRow}>
                <Pressable onPress={() => void removeEpisode(episode.id)} style={styles.removeButton}>
                  <Text style={styles.removeButtonText}>Remove</Text>
                </Pressable>
              </View>
            </View>
          ))
        )}
      </View>

      <View style={ui.placeholderCard}>
        <View style={ui.placeholderHeader}>
          <ActivityIndicator size="small" color={palette.accent} />
          <Text style={ui.placeholderTitle}>Sync Status</Text>
        </View>
        <Text style={ui.bodyText}>
          {loading ? "Loading latest saved episodes..." : "Library is synced."}
        </Text>
        <Pressable
          onPress={() => {
            try {
              const interstitial = createInterstitialAd();
              interstitial.load();
              setInterstitialError(null);
            } catch (error) {
              const message = error instanceof Error ? error.message : "Interstitial ad module unavailable.";
              setInterstitialError(message);
            }
          }}
          style={styles.debugAdButton}
        >
          <Text style={styles.debugAdButtonText}>Load Interstitial (debug)</Text>
        </Pressable>
        <Text style={ui.bodyText} selectable>
          Episodes in library: {interstitialCounter}
        </Text>
      </View>

      <View style={ui.errorCard}>
        <Text style={ui.sectionTitle}>Library Errors</Text>
        <Text style={ui.errorText} selectable>
          {errorMessage ?? interstitialError ?? "No active errors."}
        </Text>
      </View>
    </ScrollView>
  );
}

const createStyles = (palette: AppPalette) =>
  StyleSheet.create({
    listRow: {
      borderBottomColor: palette.border,
      borderBottomWidth: 1,
      marginBottom: 12,
      paddingBottom: 12,
    },
    listTextWrap: {
      marginBottom: 6,
    },
    episodeTitle: {
      color: palette.textPrimary,
      fontSize: 15,
      fontWeight: "600",
      marginBottom: 4,
    },
    episodeMeta: {
      color: palette.textSecondary,
      fontSize: 13,
    },
    actionRow: {
      alignItems: "center",
      flexDirection: "row",
      justifyContent: "flex-end",
    },
    removeButton: {
      backgroundColor: palette.surfaceElevated,
      borderColor: palette.danger,
      borderRadius: 8,
      borderWidth: 1,
      paddingHorizontal: 10,
      paddingVertical: 6,
    },
    removeButtonText: {
      color: palette.danger,
      fontSize: 12,
      fontWeight: "700",
    },
    debugAdButton: {
      alignItems: "center",
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: 8,
      borderWidth: 1,
      marginTop: 10,
      paddingVertical: 8,
    },
    debugAdButtonText: {
      color: palette.textPrimary,
      fontSize: 12,
      fontWeight: "700",
    },
  });
