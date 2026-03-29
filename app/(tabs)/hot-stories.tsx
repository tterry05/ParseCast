import { useFocusEffect } from "expo-router";
import { Image } from "expo-image";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  DEFAULT_HOT_STORIES_ROLLOUT_FLAGS,
  OPERATIONS_FLAGS,
  readHotStoriesRolloutFlags,
} from "@/src/config";
import { useHotStoriesFeed } from "@/src/features/hot-stories";
import { useColorScheme } from "@/src/hooks/useColorScheme";
import { AudioService } from "@/src/services";
import { useUserStore } from "@/src/store";
import { colors, createAppUiStyles, spacing, type AppPalette } from "@/src/theme";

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

function formatTimestamp(value: string | null): string {
  if (!value) {
    return "Not available";
  }

  const parsedDate = new Date(value);
  if (Number.isNaN(parsedDate.getTime())) {
    return value;
  }

  return parsedDate.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatHourAgeLabel(hours: number | null): string {
  if (hours === null || !Number.isFinite(hours) || hours < 0) {
    return "unknown";
  }

  if (hours < 1) {
    return "<1h";
  }

  if (hours < 48) {
    return `${Math.round(hours)}h`;
  }

  const days = Math.round(hours / 24);
  return `${days}d`;
}

function normalizeSubreddit(subreddit: string): string {
  const trimmed = subreddit.trim();
  if (trimmed.length === 0) {
    return "r/unknown";
  }
  return trimmed.toLowerCase().startsWith("r/") ? trimmed : `r/${trimmed}`;
}

interface HotStoriesRolloutState {
  loading: boolean;
  gr01Enabled: boolean;
  gr10Enabled: boolean;
  gr11Enabled: boolean;
  hotStoriesEnabled: boolean;
}

export default function HotStoriesScreen() {
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme();
  const palette = colorScheme === "dark" ? colors.dark : colors.light;
  const ui = useMemo(() => createAppUiStyles(palette), [palette]);
  const styles = useMemo(() => createStyles(palette), [palette]);
  const [rollout, setRollout] = useState<HotStoriesRolloutState>({
    loading: true,
    gr01Enabled: __DEV__ ? true : DEFAULT_HOT_STORIES_ROLLOUT_FLAGS.gr01Enabled,
    gr10Enabled: __DEV__ ? true : DEFAULT_HOT_STORIES_ROLLOUT_FLAGS.gr10Enabled,
    gr11Enabled: __DEV__ ? true : DEFAULT_HOT_STORIES_ROLLOUT_FLAGS.gr11Enabled,
    hotStoriesEnabled: __DEV__,
  });

  const isAdmin = useUserStore((state) => {
    const role = state.profile?.role;
    return role === "admin" || role === "owner";
  });
  const hotStoriesFeatureFlags = useUserStore((state) => state.featureFlags);

  const { feed, cards, status, errorMessage, isFetching, hasPicks, lastSuccessfulFetchAt, refetch, retry } =
    useHotStoriesFeed();

  const readRolloutConfig = useCallback(async () => {
    const result = await audioService.getClientConfig();
    if (result.error) {
      setRollout((current) => ({
        ...current,
        loading: false,
      }));
      return;
    }

    const configMap = new Map<string, unknown>();
    for (const entry of result.data.config) {
      configMap.set(entry.key, entry.value);
    }

    const hotStoriesFlags = readHotStoriesRolloutFlags(configMap);
    setRollout({
      loading: false,
      gr01Enabled: hotStoriesFlags.gr01Enabled,
      gr10Enabled: hotStoriesFlags.gr10Enabled,
      gr11Enabled: hotStoriesFlags.gr11Enabled,
      hotStoriesEnabled: configMap.get(`feature:${OPERATIONS_FLAGS.hotStoriesEnabled}`) === true,
    });
  }, []);

  const rolloutEnabled = rollout.hotStoriesEnabled;
  const grReadyFromStore =
    hotStoriesFeatureFlags.gr01Enabled && hotStoriesFeatureFlags.gr10Enabled && hotStoriesFeatureFlags.gr11Enabled;
  const grReadyFromConfig = rollout.gr01Enabled && rollout.gr10Enabled && rollout.gr11Enabled;
  const hotStoriesAutomationEnabled = rolloutEnabled && (grReadyFromStore || grReadyFromConfig);

  useEffect(() => {
    void readRolloutConfig();
  }, [readRolloutConfig]);

  useEffect(() => {
    if (!rollout.loading && hotStoriesAutomationEnabled) {
      void refetch("mount");
    }
  }, [refetch, rollout.loading, hotStoriesAutomationEnabled]);

  useFocusEffect(
    useCallback(() => {
      void readRolloutConfig();
      if (hotStoriesAutomationEnabled) {
        void refetch("focus");
      }
    }, [readRolloutConfig, refetch, hotStoriesAutomationEnabled])
  );

  const weekStartLabel = formatWeekLabel(feed?.weekStartDate ?? null);
  const lastSuccessLabel = formatTimestamp(feed?.lastSuccessfulRunAt ?? feed?.feedGeneratedAt ?? lastSuccessfulFetchAt ?? null);
  const modeReasonDetail = feed?.modeReasonDetail ?? "Automatic refresh is using the most recent successful set.";
  const fallbackAgeLabel = formatHourAgeLabel(feed?.fallbackFeedAgeHours ?? null);
  const feedAgeLabel = formatHourAgeLabel(feed?.feedAgeHours ?? null);

  return (
    <ScrollView
      style={ui.screen}
      contentContainerStyle={[
        ui.contentContainer,
        {
          paddingTop: insets.top + spacing.sm,
          paddingBottom: insets.bottom + spacing.xxxl,
        },
      ]}
      contentInsetAdjustmentBehavior="automatic"
    >
      <View style={ui.heroCard}>
        <Text style={ui.heroTitle} selectable>
          Hot This Week
        </Text>
        <Text style={ui.heroSubtitle}>
          {feed?.mode === "degraded"
            ? "Using the latest reliable picks while upstream providers recover."
            : "Fresh community picks curated for quick listening sessions."}
        </Text>
        <View style={styles.heroMetaRow}>
          <Text style={styles.heroChip}>Week • {weekStartLabel}</Text>
          <Text style={styles.heroChip}>{hasPicks ? `${cards.length} picks` : "Awaiting publish"}</Text>
          <Text style={styles.heroChip}>Last success • {lastSuccessLabel}</Text>
          <Text style={styles.heroChip}>Auto refresh • {feed?.refreshIntervalHours ?? 72}h</Text>
        </View>
      </View>

      {rollout.loading ? (
        <View style={ui.card}>
          <ActivityIndicator size="small" color={palette.accent} />
          <Text style={ui.bodyText}>Loading Hot Stories rollout settings...</Text>
        </View>
      ) : null}

      {!rollout.loading && !hotStoriesAutomationEnabled ? (
        <View style={ui.placeholderCard}>
          <View style={ui.placeholderHeader}>
            <Text style={ui.placeholderTitle}>Hot Stories is in rollout</Text>
          </View>
          <Text style={ui.bodyText}>
            This feed is currently gated behind staged rollout flags and will automatically appear when enabled.
          </Text>
        </View>
      ) : null}

      {hotStoriesAutomationEnabled && feed?.mode === "degraded" ? (
        <View style={styles.degradedCard}>
          <Text style={styles.degradedTitle}>Degraded mode active</Text>
          <Text style={styles.degradedText}>{modeReasonDetail}</Text>
          <Text style={styles.degradedMeta}>
            Fallback feed age: {fallbackAgeLabel} • last generated {formatTimestamp(feed.feedGeneratedAt)}
          </Text>
        </View>
      ) : null}

      {hotStoriesAutomationEnabled && feed?.isStale ? (
        <View style={styles.staleCard}>
          <Text style={styles.staleTitle}>Feed is older than SLA</Text>
          <Text style={styles.staleText}>
            Current feed age is {feedAgeLabel}. The service is still serving the latest successful publish while retrying
            automation.
          </Text>
        </View>
      ) : null}

      {hotStoriesAutomationEnabled && status === "loading" && !hasPicks ? (
        <View style={ui.card}>
          <ActivityIndicator size="small" color={palette.accent} />
          <Text style={ui.bodyText}>Loading this week&apos;s picks...</Text>
        </View>
      ) : null}

      {hotStoriesAutomationEnabled && hasPicks
        ? cards.map((pick) => (
            <View key={pick.key} style={styles.pickCard}>
              <View style={styles.pickHeader}>
                <Text style={styles.rankBadge}>#{pick.rank}</Text>
                <Image
                  source={pick.iconUrl ? { uri: pick.iconUrl } : require("@/assets/images/icon.png")}
                  style={styles.subredditIcon}
                />
                <View style={styles.pickHeaderText}>
                  <Text style={styles.pickTitle} numberOfLines={2} selectable>
                    {pick.title}
                  </Text>
                  <Text style={styles.pickMeta} selectable>
                    {normalizeSubreddit(pick.subreddit)} • {pick.durationSeconds ?? 0}s • {pick.voiceId ?? "Unknown voice"}
                  </Text>
                </View>
              </View>
              <Text style={styles.pickReason}>{pick.reason}</Text>
            </View>
          ))
        : null}

      {hotStoriesAutomationEnabled && status === "empty" ? (
        <View style={ui.placeholderCard}>
          <View style={ui.placeholderHeader}>
            <Text style={ui.placeholderTitle}>No picks yet</Text>
          </View>
          <Text style={ui.bodyText}>
            {isAdmin
              ? "No published picks are available yet. Hot Stories refreshes automatically every few days and keeps the last successful set."
              : "No published picks are available yet. This feed refreshes automatically every few days."}
          </Text>
          <Text style={styles.emptyMeta}>Last successful refresh: {lastSuccessLabel}</Text>
        </View>
      ) : null}

      {hotStoriesAutomationEnabled && status !== "error" && errorMessage && hasPicks ? (
        <View style={styles.refreshWarningCard}>
          <Text style={styles.refreshWarningTitle}>Showing last successful feed</Text>
          <Text style={styles.refreshWarningText}>{errorMessage}</Text>
        </View>
      ) : null}

      {hotStoriesAutomationEnabled && status === "error" ? (
        <View style={ui.errorCard}>
          <Text style={ui.sectionTitle}>Unable to load hot stories</Text>
          <Text style={ui.errorText} selectable>
            {errorMessage ?? "Automatic refresh failed. Retry to fetch the latest successful feed."}
          </Text>
          <Pressable style={styles.retryButton} onPress={() => void retry()}>
            <Text style={styles.retryButtonText}>Retry</Text>
          </Pressable>
        </View>
      ) : null}

      {hotStoriesAutomationEnabled && isFetching && hasPicks ? (
        <View style={styles.fetchingInline}>
          <ActivityIndicator size="small" color={palette.accent} />
          <Text style={styles.fetchingInlineText}>Refreshing picks in the background...</Text>
        </View>
      ) : null}
    </ScrollView>
  );
}

const createStyles = (palette: AppPalette) =>
  StyleSheet.create({
    heroMetaRow: {
      flexDirection: "row",
      flexWrap: "wrap",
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
    degradedCard: {
      backgroundColor: palette.accentMuted,
      borderColor: palette.border,
      borderRadius: 20,
      borderWidth: 1,
      marginBottom: spacing.md,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
    },
    degradedTitle: {
      color: palette.textPrimary,
      fontSize: 18,
      fontWeight: "800",
      marginBottom: spacing.xs,
    },
    degradedText: {
      color: palette.textSecondary,
      fontSize: 15,
      lineHeight: 22,
    },
    degradedMeta: {
      color: palette.textMuted,
      fontSize: 13,
      marginTop: spacing.sm,
    },
    staleCard: {
      backgroundColor: palette.surface,
      borderColor: palette.warning,
      borderRadius: 20,
      borderWidth: 1,
      marginBottom: spacing.md,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
    },
    staleTitle: {
      color: palette.warning,
      fontSize: 16,
      fontWeight: "800",
      marginBottom: spacing.xs,
    },
    staleText: {
      color: palette.textSecondary,
      fontSize: 14,
      lineHeight: 21,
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
    subredditIcon: {
      borderRadius: 12,
      height: 24,
      marginLeft: spacing.sm,
      width: 24,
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
    emptyMeta: {
      color: palette.textMuted,
      fontSize: 13,
      marginTop: spacing.sm,
    },
    refreshWarningCard: {
      backgroundColor: palette.surface,
      borderColor: palette.warning,
      borderRadius: 16,
      borderWidth: 1,
      marginBottom: spacing.md,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    refreshWarningTitle: {
      color: palette.warning,
      fontSize: 14,
      fontWeight: "700",
      marginBottom: spacing.xxs,
    },
    refreshWarningText: {
      color: palette.textSecondary,
      fontSize: 13,
      lineHeight: 19,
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
    fetchingInline: {
      alignItems: "center",
      flexDirection: "row",
      gap: spacing.sm,
      justifyContent: "center",
      marginTop: spacing.xs,
      marginBottom: spacing.md,
    },
    fetchingInlineText: {
      color: palette.textMuted,
      fontSize: 13,
    },
  });
