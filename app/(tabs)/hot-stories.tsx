import { useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { AudioService } from "@/src/services";
import { useColorScheme } from "@/src/hooks/useColorScheme";
import { colors, createAppUiStyles, spacing, type AppPalette } from "@/src/theme";
import type { HotStoriesResponse } from "@/src/types";

const audioService = new AudioService();

function formatWeekLabel(weekStartDate: string | null): string {
  if (!weekStartDate) {
    return "Not published yet";
  }

  const parsedDate = new Date(weekStartDate);
  if (Number.isNaN(parsedDate.getTime())) {
    return weekStartDate;
  }

  return parsedDate.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export default function HotStoriesScreen() {
  const colorScheme = useColorScheme();
  const palette = colorScheme === "dark" ? colors.dark : colors.light;
  const ui = useMemo(() => createAppUiStyles(palette), [palette]);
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

  const picks = hotStories?.picks ?? [];
  const hasPicks = picks.length > 0;

  return (
    <ScrollView
      style={ui.screen}
      contentContainerStyle={ui.contentContainer}
      contentInsetAdjustmentBehavior="automatic"
    >
      <View style={ui.heroCard}>
        <Text style={ui.heroTitle} selectable>
          Hot This Week
        </Text>
        <Text style={ui.heroSubtitle}>Fresh community picks curated for quick listening sessions.</Text>
        <View style={styles.heroMetaRow}>
          <Text style={styles.heroChip}>Week • {formatWeekLabel(hotStories?.weekStartDate ?? null)}</Text>
          <Text style={styles.heroChip}>{hasPicks ? `${picks.length} picks` : "Awaiting publish"}</Text>
        </View>
      </View>

      {loading && !hasPicks ? (
        <View style={ui.card}>
          <ActivityIndicator size="small" color={palette.accent} />
          <Text style={ui.bodyText}>Loading this week&apos;s picks...</Text>
        </View>
      ) : null}

      {hasPicks ? (
        picks.map((pick) => (
          <View key={`${pick.rank}-${pick.title}`} style={styles.pickCard}>
            <View style={styles.pickHeader}>
              <Text style={styles.rankBadge}>#{pick.rank}</Text>
              <View style={styles.pickHeaderText}>
                <Text style={styles.pickTitle} numberOfLines={2} selectable>
                  {pick.title}
                </Text>
                <Text style={styles.pickMeta} selectable>
                  {pick.subreddit} • {pick.durationSeconds ?? 0}s • {pick.voiceId ?? "Unknown voice"}
                </Text>
              </View>
            </View>
            <Text style={styles.pickReason}>{pick.reason}</Text>
          </View>
        ))
      ) : (
        <View style={ui.placeholderCard}>
          <View style={ui.placeholderHeader}>
            <ActivityIndicator size="small" color={palette.accent} />
            <Text style={ui.placeholderTitle}>No picks yet</Text>
          </View>
          <Text style={ui.bodyText}>No weekly picks published yet. Pull back in after the next curation window.</Text>
          <Pressable style={styles.refreshButton} onPress={() => void refresh()}>
            <Text style={styles.refreshButtonText}>{loading ? "Refreshing..." : "Refresh Feed"}</Text>
          </Pressable>
        </View>
      )}

      {errorMessage ? (
        <View style={ui.errorCard}>
          <Text style={ui.sectionTitle}>Unable to load hot stories</Text>
          <Text style={ui.errorText} selectable>
            {errorMessage}
          </Text>
          <Pressable style={styles.retryButton} onPress={() => void refresh()}>
            <Text style={styles.retryButtonText}>Retry</Text>
          </Pressable>
        </View>
      ) : null}
    </ScrollView>
  );
}

const createStyles = (palette: AppPalette) =>
  StyleSheet.create({
    heroMetaRow: {
      flexDirection: "row",
      gap: spacing.sm,
      marginTop: spacing.md,
    },
    heroChip: {
      backgroundColor: palette.accentMuted,
      borderRadius: 999,
      color: palette.textPrimary,
      fontSize: 14,
      fontWeight: "700",
      overflow: "hidden",
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
    },
    pickCard: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: 24,
      borderWidth: 1,
      marginBottom: spacing.md,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
    },
    pickHeader: {
      alignItems: "flex-start",
      flexDirection: "row",
      marginBottom: spacing.sm,
    },
    rankBadge: {
      backgroundColor: palette.accentMuted,
      borderRadius: 999,
      color: palette.accent,
      fontSize: 15,
      fontWeight: "800",
      overflow: "hidden",
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
    },
    pickHeaderText: {
      flex: 1,
      marginLeft: spacing.sm,
    },
    pickTitle: {
      color: palette.textPrimary,
      fontSize: 20,
      fontWeight: "800",
      letterSpacing: -0.2,
      marginBottom: spacing.xxs,
    },
    pickMeta: {
      color: palette.textSecondary,
      fontSize: 14,
    },
    pickReason: {
      color: palette.textSecondary,
      fontSize: 16,
      lineHeight: 24,
    },
    refreshButton: {
      alignItems: "center",
      backgroundColor: palette.surfaceElevated,
      borderColor: palette.border,
      borderRadius: 16,
      borderWidth: 1,
      justifyContent: "center",
      marginTop: spacing.sm,
      minHeight: 52,
    },
    refreshButtonText: {
      color: palette.textPrimary,
      fontSize: 16,
      fontWeight: "700",
    },
    retryButton: {
      alignItems: "center",
      borderColor: palette.danger,
      borderRadius: 14,
      borderWidth: 1,
      justifyContent: "center",
      marginTop: spacing.md,
      minHeight: 48,
    },
    retryButtonText: {
      color: palette.danger,
      fontSize: 16,
      fontWeight: "700",
    },
  });
