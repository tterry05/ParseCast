import { useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";

import { AudioService } from "@/src/services";
import { useColorScheme } from "@/src/hooks/useColorScheme";
import { colors, type AppPalette } from "@/src/theme/colors";
import type { HotStoriesResponse } from "@/src/types";

const audioService = new AudioService();

export default function HotStoriesScreen() {
  const colorScheme = useColorScheme();
  const palette = colorScheme === "dark" ? colors.dark : colors.light;
  const styles = useMemo(() => createStyles(palette), [palette]);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [hotStories, setHotStories] = useState<HotStoriesResponse | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    const result = await audioService.getHotStories();
    if (result.error) {
      setErrorMessage(result.error.detail ?? result.error.title);
      setLoading(false);
      return;
    }
    setHotStories(result.data);
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.contentContainer}>
      <View style={styles.heroCard}>
        <Text style={styles.heroTitle}>Weekly Hot Stories</Text>
        <Text style={styles.heroSubtitle}>
          Exactly five curated stories are published weekly for fast listening.
        </Text>
        <Text style={styles.weekLabel}>Week: {hotStories?.weekStartDate ?? "Not published yet"}</Text>
      </View>

      {loading ? (
        <View style={styles.card}>
          <ActivityIndicator size="small" color={palette.accent} />
          <Text style={styles.bodyText}>Loading weekly picks...</Text>
        </View>
      ) : null}

      {hotStories?.picks?.length ? (
        hotStories.picks.map((pick) => (
          <View key={`${pick.rank}-${pick.title}`} style={styles.card}>
            <Text style={styles.pickTitle}>
              #{pick.rank} {pick.title}
            </Text>
            <Text style={styles.pickMeta}>
              {pick.subreddit} • {pick.durationSeconds ?? 0}s • {pick.voiceId ?? "N/A"}
            </Text>
            <Text style={styles.bodyText}>{pick.reason}</Text>
          </View>
        ))
      ) : (
        <View style={styles.card}>
          <Text style={styles.bodyText}>No weekly picks published yet.</Text>
        </View>
      )}

      {errorMessage ? (
        <View style={styles.errorCard}>
          <Text style={styles.sectionTitle}>Unable to load hot stories</Text>
          <Text style={styles.errorText}>{errorMessage}</Text>
        </View>
      ) : null}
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
      marginBottom: 8,
    },
    weekLabel: {
      color: palette.textMuted,
      fontSize: 13,
      fontWeight: "600",
    },
    card: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: 16,
      borderWidth: 1,
      marginBottom: 12,
      padding: 16,
      gap: 8,
    },
    pickTitle: {
      color: palette.textPrimary,
      fontSize: 16,
      fontWeight: "700",
    },
    pickMeta: {
      color: palette.textSecondary,
      fontSize: 13,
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
      marginBottom: 8,
    },
    errorText: {
      color: palette.danger,
      fontSize: 14,
      lineHeight: 20,
    },
  });
