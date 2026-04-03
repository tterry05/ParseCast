import { router, useFocusEffect } from "expo-router";
import { Image } from "expo-image";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { filterHotStoryCards, useHotStoriesFeed, type HotStoriesFilterState } from "@/src/features/hot-stories";
import { useColorScheme } from "@/src/hooks/useColorScheme";
import { useAudioStore } from "@/src/store";
import { colors, createAppUiStyles, spacing, type AppPalette } from "@/src/theme";
import type { Episode } from "@/src/types";

const hotStoriesSortOptions: Array<{ value: HotStoriesFilterState["sort"]; label: string }> = [
  { value: "popular", label: "Popular" },
  { value: "trending", label: "Trending" },
  { value: "newest", label: "Newest" },
];

const hotStoriesAgeOptions: Array<{ value: HotStoriesFilterState["age"]; label: string }> = [
  { value: "all", label: "Any time" },
  { value: "24h", label: "24h" },
  { value: "3d", label: "3 days" },
  { value: "7d", label: "7 days" },
];

function formatDurationLabel(seconds: number | null): string {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) {
    return "Length pending";
  }

  if (seconds < 60) {
    return `${Math.max(1, Math.round(seconds))}s`;
  }

  return `${Math.max(1, Math.round(seconds / 60))}m`;
}

function normalizeSubreddit(subreddit: string): string {
  const trimmed = subreddit.trim();
  if (trimmed.length === 0) {
    return "r/unknown";
  }
  return trimmed.toLowerCase().startsWith("r/") ? trimmed : `r/${trimmed}`;
}

export default function HotStoriesScreen() {
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme();
  const palette = colorScheme === "dark" ? colors.dark : colors.light;
  const ui = useMemo(() => createAppUiStyles(palette), [palette]);
  const styles = useMemo(() => createStyles(palette), [palette]);
  const setCurrentEpisode = useAudioStore((state) => state.setCurrentEpisode);

  const { cards, status, errorMessage, isFetching, hasPicks, refetch, retry } = useHotStoriesFeed();
  const [filters, setFilters] = useState<HotStoriesFilterState>({
    query: "",
    subreddit: "all",
    voiceId: "all",
    age: "all",
    sort: "popular",
  });
  const [filtersExpanded, setFiltersExpanded] = useState(true);

  useEffect(() => {
    void refetch("mount");
  }, [refetch]);

  useFocusEffect(
    useCallback(() => {
      void refetch("focus");
    }, [refetch])
  );

  const filteredCards = useMemo(() => filterHotStoryCards(cards, filters), [cards, filters]);
  const hasFilteredPicks = filteredCards.length > 0;
  const availableSubreddits = useMemo(
    () =>
      Array.from(new Set(cards.map((card) => card.subreddit.trim()).filter((value) => value.length > 0))).sort((left, right) =>
        left.localeCompare(right)
      ),
    [cards]
  );
  const availableVoices = useMemo(
    () =>
      Array.from(
        new Set(cards.map((card) => (card.voiceId ?? "Unknown").trim()).filter((value) => value.length > 0))
      ).sort((left, right) => left.localeCompare(right)),
    [cards]
  );

  const updateFilter = useCallback(
    <TKey extends keyof HotStoriesFilterState>(key: TKey, value: HotStoriesFilterState[TKey]) => {
      setFilters((current) => ({
        ...current,
        [key]: value,
      }));
    },
    []
  );

  const clearFilters = useCallback(() => {
    setFilters({
      query: "",
      subreddit: "all",
      voiceId: "all",
      age: "all",
      sort: "popular",
    });
  }, []);

  const handlePlayPick = useCallback(
    (pick: (typeof filteredCards)[number]) => {
      if (!pick.audioUrl) {
        return;
      }

      const episode: Episode = {
        id: pick.episodeId ?? `hot-${pick.key}`,
        redditUrl: pick.redditUrl ?? "",
        redditUrlHash: pick.redditUrlHash ?? "",
        subreddit: pick.subreddit,
        title: pick.title,
        sourcePostId: pick.sourcePostId,
        sourceAuthor: pick.sourceAuthor,
        audioUrl: pick.audioUrl,
        audioMimeType: pick.audioMimeType ?? "audio/wav",
        durationSeconds: pick.durationSeconds,
        voiceId: pick.voiceId ?? "Puck",
        generationMode: pick.generationMode,
        podcastHostVoiceId: pick.podcastHostVoiceId,
        podcastGuestVoiceId: pick.podcastGuestVoiceId,
        generationModel: "hot-stories-feed",
        generationPromptVersion: "hot-stories-feed",
        createdAt: pick.createdAt,
      };

      setCurrentEpisode(episode);
      router.push("/player");
    },
    [setCurrentEpisode]
  );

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
          User-submitted stories ranked by popularity and momentum.
        </Text>
      </View>

      <View style={ui.card}>
        <View style={styles.filterHeaderRow}>
          <Text style={styles.filterTitle}>Search and filter</Text>
          <Pressable
            style={styles.filterToggleButton}
            onPress={() => {
              setFiltersExpanded((current) => !current);
            }}
          >
            <Text style={styles.filterToggleButtonText}>{filtersExpanded ? "Hide filters" : "Show filters"}</Text>
          </Pressable>
        </View>
        {filtersExpanded ? (
          <>
            <TextInput
              value={filters.query}
              onChangeText={(value) => {
                updateFilter("query", value);
              }}
              placeholder="Search title, subreddit, reason, or author"
              placeholderTextColor={palette.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.searchInput}
            />
            <View style={styles.filterGroup}>
              <Text style={styles.filterLabel}>Sort</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterChipRow}>
                {hotStoriesSortOptions.map((option) => {
                  const active = filters.sort === option.value;
                  return (
                    <Pressable
                      key={option.value}
                      onPress={() => {
                        updateFilter("sort", option.value);
                      }}
                      style={[styles.filterChip, active ? styles.filterChipActive : null]}
                    >
                      <Text style={[styles.filterChipText, active ? styles.filterChipTextActive : null]}>{option.label}</Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
            <View style={styles.filterGroup}>
              <Text style={styles.filterLabel}>Age</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterChipRow}>
                {hotStoriesAgeOptions.map((option) => {
                  const active = filters.age === option.value;
                  return (
                    <Pressable
                      key={option.value}
                      onPress={() => {
                        updateFilter("age", option.value);
                      }}
                      style={[styles.filterChip, active ? styles.filterChipActive : null]}
                    >
                      <Text style={[styles.filterChipText, active ? styles.filterChipTextActive : null]}>{option.label}</Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
            <View style={styles.filterGroup}>
              <Text style={styles.filterLabel}>Subreddit</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterChipRow}>
                <Pressable
                  onPress={() => {
                    updateFilter("subreddit", "all");
                  }}
                  style={[styles.filterChip, filters.subreddit === "all" ? styles.filterChipActive : null]}
                >
                  <Text style={[styles.filterChipText, filters.subreddit === "all" ? styles.filterChipTextActive : null]}>
                    All
                  </Text>
                </Pressable>
                {availableSubreddits.map((subreddit) => {
                  const active = filters.subreddit === subreddit;
                  return (
                    <Pressable
                      key={subreddit}
                      onPress={() => {
                        updateFilter("subreddit", subreddit);
                      }}
                      style={[styles.filterChip, active ? styles.filterChipActive : null]}
                    >
                      <Text style={[styles.filterChipText, active ? styles.filterChipTextActive : null]}>{subreddit}</Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
            <View style={styles.filterGroup}>
              <Text style={styles.filterLabel}>Voice</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterChipRow}>
                <Pressable
                  onPress={() => {
                    updateFilter("voiceId", "all");
                  }}
                  style={[styles.filterChip, filters.voiceId === "all" ? styles.filterChipActive : null]}
                >
                  <Text style={[styles.filterChipText, filters.voiceId === "all" ? styles.filterChipTextActive : null]}>
                    All
                  </Text>
                </Pressable>
                {availableVoices.map((voice) => {
                  const active = filters.voiceId === voice;
                  return (
                    <Pressable
                      key={voice}
                      onPress={() => {
                        updateFilter("voiceId", voice);
                      }}
                      style={[styles.filterChip, active ? styles.filterChipActive : null]}
                    >
                      <Text style={[styles.filterChipText, active ? styles.filterChipTextActive : null]}>{voice}</Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
            <Pressable style={styles.clearFiltersButton} onPress={clearFilters}>
              <Text style={styles.clearFiltersButtonText}>Clear filters</Text>
            </Pressable>
          </>
        ) : null}
      </View>

      {status === "loading" && !hasPicks ? (
        <View style={ui.card}>
          <ActivityIndicator size="small" color={palette.accent} />
          <Text style={ui.bodyText}>Loading hot stories...</Text>
        </View>
      ) : null}

      {hasFilteredPicks
        ? filteredCards.map((pick) => (
            <Pressable
              key={pick.key}
              style={styles.pickCard}
              onPress={() => {
                handlePlayPick(pick);
              }}
              disabled={!pick.audioUrl}
            >
              <View style={styles.pickHeader}>
                <Image
                  source={pick.iconUrl ? { uri: pick.iconUrl } : require("@/assets/images/icon.png")}
                  style={styles.subredditIcon}
                />
                <View style={styles.pickHeaderText}>
                  <View style={styles.pickTitleRow}>
                    <Text style={styles.rankBadge}>#{pick.rank}</Text>
                    <Text style={styles.pickTitle} numberOfLines={2} selectable>
                      {pick.title}
                    </Text>
                  </View>
                  <Text style={styles.pickMeta} numberOfLines={1} selectable>
                    {normalizeSubreddit(pick.subreddit)} • {formatDurationLabel(pick.durationSeconds)} •{" "}
                    {pick.voiceId ?? "Unknown voice"}
                  </Text>
                </View>
              </View>
              <Text style={styles.pickReason} numberOfLines={2}>
                {pick.reason}
              </Text>
            </Pressable>
          ))
        : null}

      {status === "empty" || (hasPicks && !hasFilteredPicks) ? (
        <View style={ui.placeholderCard}>
          <View style={ui.placeholderHeader}>
            <Text style={ui.placeholderTitle}>{status === "empty" ? "No hot stories yet" : "No stories match filters"}</Text>
          </View>
          <Text style={ui.bodyText}>
            {status === "empty"
              ? "No episodes are currently available in the ranked feed. Check back after more stories are generated."
              : "Try clearing filters or broadening your search query to discover more stories."}
          </Text>
        </View>
      ) : null}

      {status !== "error" && errorMessage && hasFilteredPicks ? (
        <View style={styles.refreshWarningCard}>
          <Text style={styles.refreshWarningTitle}>Couldn&apos;t refresh feed</Text>
          <Text style={styles.refreshWarningText}>{errorMessage}</Text>
        </View>
      ) : null}

      {status === "error" ? (
        <View style={ui.errorCard}>
          <Text style={ui.sectionTitle}>Unable to load hot stories</Text>
          <Text style={ui.errorText} selectable>
            {errorMessage ?? "The feed request failed. Retry to load the latest ranked stories."}
          </Text>
          <Pressable style={styles.retryButton} onPress={() => void retry()}>
            <Text style={styles.retryButtonText}>Retry</Text>
          </Pressable>
        </View>
      ) : null}

      {isFetching && hasFilteredPicks ? (
        <View style={styles.fetchingInline}>
          <ActivityIndicator size="small" color={palette.accent} />
          <Text style={styles.fetchingInlineText}>Refreshing hot stories…</Text>
        </View>
      ) : null}
    </ScrollView>
  );
}

const createStyles = (palette: AppPalette) =>
  StyleSheet.create({
    filterHeaderRow: {
      alignItems: "center",
      flexDirection: "row",
      justifyContent: "space-between",
      marginBottom: spacing.sm,
    },
    filterTitle: {
      color: palette.textPrimary,
      fontSize: 18,
      fontWeight: "700",
    },
    filterToggleButton: {
      alignItems: "center",
      borderColor: palette.border,
      borderRadius: 999,
      borderWidth: 1,
      justifyContent: "center",
      minHeight: 32,
      minWidth: 100,
      paddingHorizontal: spacing.sm,
    },
    filterToggleButtonText: {
      color: palette.textPrimary,
      fontSize: 12,
      fontWeight: "700",
      textTransform: "uppercase",
    },
    searchInput: {
      backgroundColor: palette.surfaceElevated,
      borderColor: palette.border,
      borderRadius: 12,
      borderWidth: 1,
      color: palette.textPrimary,
      fontSize: 15,
      marginBottom: spacing.sm,
      minHeight: 46,
      paddingHorizontal: spacing.md,
    },
    filterGroup: {
      marginTop: spacing.xs,
      marginBottom: spacing.xs,
    },
    filterLabel: {
      color: palette.textSecondary,
      fontSize: 13,
      fontWeight: "700",
      marginBottom: spacing.xs,
      textTransform: "uppercase",
    },
    filterChipRow: {
      gap: spacing.xs,
      paddingRight: spacing.sm,
    },
    filterChip: {
      alignItems: "center",
      borderColor: palette.border,
      borderRadius: 999,
      borderWidth: 1,
      minHeight: 34,
      justifyContent: "center",
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xxs,
    },
    filterChipActive: {
      backgroundColor: palette.accentMuted,
      borderColor: palette.accent,
    },
    filterChipText: {
      color: palette.textSecondary,
      fontSize: 13,
      fontWeight: "600",
    },
    filterChipTextActive: {
      color: palette.textPrimary,
      fontWeight: "700",
    },
    clearFiltersButton: {
      alignItems: "center",
      alignSelf: "flex-start",
      borderColor: palette.border,
      borderRadius: 10,
      borderWidth: 1,
      marginTop: spacing.sm,
      minHeight: 34,
      justifyContent: "center",
      paddingHorizontal: spacing.sm,
    },
    clearFiltersButtonText: {
      color: palette.textPrimary,
      fontSize: 13,
      fontWeight: "600",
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
      alignItems: "center",
      flexDirection: "row",
      marginBottom: spacing.sm,
    },
    pickTitleRow: {
      alignItems: "center",
      flexDirection: "row",
      gap: spacing.xs,
      marginBottom: spacing.xxs,
    },
    rankBadge: {
      backgroundColor: palette.accentMuted,
      borderRadius: 999,
      color: palette.accent,
      fontSize: 13,
      fontWeight: "800",
      overflow: "hidden",
      paddingHorizontal: spacing.xs,
      paddingVertical: 2,
    },
    pickHeaderText: {
      flex: 1,
      marginLeft: spacing.sm,
    },
    subredditIcon: {
      borderRadius: 20,
      height: 40,
      width: 40,
    },
    pickTitle: {
      color: palette.textPrimary,
      flex: 1,
      fontSize: 19,
      fontWeight: "800",
      letterSpacing: -0.2,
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
