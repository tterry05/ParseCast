import { useFocusEffect } from "expo-router";
import { useCallback, useMemo } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { useLibrary } from "@/src/features/library";
import { useColorScheme } from "@/src/hooks/useColorScheme";
import { createInterstitialAd } from "@/src/services";
import { colors, type AppPalette } from "@/src/theme/colors";

export default function LibraryScreen() {
  const colorScheme = useColorScheme();
  const palette = colorScheme === "dark" ? colors.dark : colors.light;
  const styles = useMemo(() => createStyles(palette), [palette]);
  const { loading, episodes, errorMessage, refresh, removeEpisode } = useLibrary();
  const interstitialCounter = useMemo(() => episodes.length, [episodes.length]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.contentContainer}>
      <View style={styles.heroCard}>
        <Text style={styles.heroTitle}>Your Library</Text>
        <Text style={styles.heroSubtitle}>
          Saved episodes and recently generated stories will show up here.
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Saved Episodes</Text>
        {episodes.length === 0 ? (
          <Text style={styles.bodyText}>No saved episodes yet.</Text>
        ) : (
          episodes.map((episode) => (
            <View key={episode.id} style={styles.listRow}>
              <View style={styles.listTextWrap}>
                <Text style={styles.episodeTitle}>{episode.title}</Text>
                <Text style={styles.episodeMeta}>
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

      <View style={styles.placeholderCard}>
        <View style={styles.placeholderHeader}>
          <ActivityIndicator size="small" color={palette.accent} />
          <Text style={styles.placeholderTitle}>Sync Status</Text>
        </View>
        <Text style={styles.bodyText}>
          {loading ? "Loading latest saved episodes..." : "Library is synced."}
        </Text>
        <Pressable
          onPress={() => {
            const interstitial = createInterstitialAd();
            interstitial.load();
          }}
          style={styles.debugAdButton}
        >
          <Text style={styles.debugAdButtonText}>Load Interstitial (debug)</Text>
        </Pressable>
        <Text style={styles.bodyText}>Episodes in library: {interstitialCounter}</Text>
      </View>

      <View style={styles.errorCard}>
        <Text style={styles.sectionTitle}>Library Errors</Text>
        <Text style={styles.errorText}>{errorMessage ?? "No active errors."}</Text>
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
      paddingBottom: 28,
    },
    heroCard: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: 16,
      borderWidth: 1,
      marginBottom: 12,
      padding: 16,
    },
    heroTitle: {
      color: palette.textPrimary,
      fontSize: 24,
      fontWeight: "700",
      marginBottom: 8,
    },
    heroSubtitle: {
      color: palette.textSecondary,
      fontSize: 15,
      lineHeight: 22,
    },
    card: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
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
    errorCard: {
      backgroundColor: palette.surface,
      borderColor: palette.danger,
      borderRadius: 16,
      borderWidth: 1,
      marginBottom: 12,
      padding: 16,
    },
    errorText: {
      color: palette.danger,
      fontSize: 14,
      lineHeight: 20,
    },
  });
