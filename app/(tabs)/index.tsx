import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { Image } from "expo-image";
import React, { useCallback, useEffect, useMemo, useReducer } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { resolveAccountEntryRoute } from "@/src/features/auth";
import { useDownloads } from "@/src/features/downloads";
import { filterHotStoryCards, useHotStoriesFeed, type HotStoriesFilterState } from "@/src/features/hot-stories";
import { useColorScheme } from "@/src/hooks/useColorScheme";
import { useAudioStore, useUserStore } from "@/src/store";
import { colors, createAppUiStyles, spacing, type AppPalette } from "@/src/theme";
import type { Episode } from "@/src/types";
import { createClientLogger } from "@/src/utils/client-logger";

const logger = createClientLogger("hot-stories-screen");

type HotStoriesState = {
  filters: HotStoriesFilterState;
  searchQueryDraft: string;
  searchSubredditDraft: string;
  isApplyingSearch: boolean;
  filtersExpanded: boolean;
};

type HotStoriesAction =
  | { type: "SYNC_PARAMS"; payload: { query?: string; subreddit?: string; sort?: string } }
  | { type: "UPDATE_FILTER"; key: keyof HotStoriesFilterState; value: any }
  | { type: "CLEAR_FILTERS" }
  | { type: "START_SEARCH"; payload: { query: string; subreddit: string } }
  | { type: "FINISH_SEARCH" }
  | { type: "SET_SEARCH_QUERY_DRAFT"; payload: string }
  | { type: "SET_SEARCH_SUBREDDIT_DRAFT"; payload: string }
  | { type: "TOGGLE_FILTERS" };

function hotStoriesReducer(state: HotStoriesState, action: HotStoriesAction): HotStoriesState {
  switch (action.type) {
    case "SYNC_PARAMS":
      return {
        ...state,
        filters: {
          ...state.filters,
          query: action.payload.query ?? state.filters.query,
          subreddit: action.payload.subreddit ?? state.filters.subreddit,
          sort: (action.payload.sort as HotStoriesFilterState["sort"]) ?? state.filters.sort,
        },
        searchQueryDraft: action.payload.query ?? state.searchQueryDraft,
        searchSubredditDraft: action.payload.subreddit ?? state.searchSubredditDraft,
        filtersExpanded: true,
      };
    case "UPDATE_FILTER":
      return { ...state, filters: { ...state.filters, [action.key]: action.value } };
    case "CLEAR_FILTERS":
      return {
        ...state,
        filters: { query: "", subreddit: "all", voiceId: "all", generationMode: "all", age: "all", sort: "popular" },
        searchQueryDraft: "",
        searchSubredditDraft: "",
      };
    case "START_SEARCH":
      return { ...state, isApplyingSearch: true, filters: { ...state.filters, query: action.payload.query, subreddit: action.payload.subreddit } };
    case "FINISH_SEARCH":
      return { ...state, isApplyingSearch: false };
    case "SET_SEARCH_QUERY_DRAFT": return { ...state, searchQueryDraft: action.payload };
    case "SET_SEARCH_SUBREDDIT_DRAFT": return { ...state, searchSubredditDraft: action.payload };
    case "TOGGLE_FILTERS": return { ...state, filtersExpanded: !state.filtersExpanded };
    default: return state;
  }
}

export default function HotStoriesScreen() {
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme();
  const palette = colorScheme === "dark" ? colors.dark : colors.light;
  const ui = useMemo(() => createAppUiStyles(palette), [palette]);
  
  const setCurrentEpisode = useAudioStore((state) => state.setCurrentEpisode);
  const setQueue = useAudioStore((state) => state.setQueue);
  const isAnonymous = useUserStore((state) => state.isAnonymous);
  const blockBadLanguageEnabled = useUserStore((state) => state.blockBadLanguageEnabled);
  const setBlockBadLanguageEnabled = useUserStore((state) => state.setBlockBadLanguageEnabled);
  const readOnlyModeEnabled = useUserStore((state) => state.safetyToggles.readOnlyModeEnabled);
  const profile = useUserStore((state) => state.profile);
  const accountTabEnabled = useUserStore((state) => state.safetyToggles.accountTabEnabled);
  const { refresh: refreshDownloads, isDownloaded, downloadEpisode, progressByEpisodeId, resolvePlaybackEpisode } = useDownloads();
  const searchParams = useLocalSearchParams<{ query?: string; subreddit?: string; sort?: string }>();
  const accountRoute = resolveAccountEntryRoute(accountTabEnabled);
  const hasDownloadAccess = Boolean(profile?.isPremium || profile?.planTier === "pro" || profile?.role === "admin" || profile?.role === "owner");

  const { cards, status, errorMessage, isFetching, hasPicks, refetch, retry, toggleLike } = useHotStoriesFeed();

  const [state, dispatch] = useReducer(hotStoriesReducer, {
    filters: {
      query: searchParams.query ?? "",
      subreddit: searchParams.subreddit ?? "all",
      voiceId: "all",
      generationMode: "all",
      age: "all",
      sort: (searchParams.sort as HotStoriesFilterState["sort"]) ?? "popular",
    },
    searchQueryDraft: searchParams.query ?? "",
    searchSubredditDraft: searchParams.subreddit ?? "",
    isApplyingSearch: false,
    filtersExpanded: Boolean(searchParams.query || searchParams.subreddit || searchParams.sort),
  });

  const { filters, searchQueryDraft, searchSubredditDraft, isApplyingSearch, filtersExpanded } = state;

  useEffect(() => {
    if (searchParams.query !== undefined || searchParams.subreddit !== undefined || searchParams.sort !== undefined) {
      setTimeout(() => {
        dispatch({ type: "SYNC_PARAMS", payload: { query: searchParams.query, subreddit: searchParams.subreddit, sort: searchParams.sort } });
      }, 0);
    }
  }, [searchParams.query, searchParams.subreddit, searchParams.sort]);

  useFocusEffect(
    useCallback(() => {
      void refetch("focus", { sort: filters.sort, window: filters.age });
      void refreshDownloads();
    }, [filters.age, filters.sort, refetch, refreshDownloads])
  );

  const languageFilteredCards = useMemo(() => {
    return blockBadLanguageEnabled ? cards.filter((card) => !card.containsSwearing) : cards;
  }, [blockBadLanguageEnabled, cards]);

  const filteredCards = useMemo(() => filterHotStoryCards(languageFilteredCards, filters), [languageFilteredCards, filters]);

  const handleSearchStories = useCallback(async () => {
    const query = searchQueryDraft.trim();
    const subreddit = searchSubredditDraft.trim() || "all";
    dispatch({ type: "START_SEARCH", payload: { query, subreddit } });
    try {
      await refetch("manual", { sort: filters.sort, window: filters.age });
      dispatch({ type: "FINISH_SEARCH" });
    } catch (err) {
      dispatch({ type: "FINISH_SEARCH" });
    }
  }, [filters.age, filters.sort, refetch, searchQueryDraft, searchSubredditDraft]);

  const handlePlayPick = useCallback((pick: any) => {
    if (!pick.audioUrl) return;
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
      createdAt: pick.createdAt,
    };
    setCurrentEpisode(resolvePlaybackEpisode(episode));
    router.push("/player");
  }, [setCurrentEpisode, resolvePlaybackEpisode]);

  return (
    <ScrollView style={ui.screen} contentContainerStyle={[ui.contentContainer, { paddingTop: insets.top + spacing.sm, paddingBottom: insets.bottom + spacing.xxxl }]}>
      <View style={styles.header}><Text style={ui.heroTitle}>Hot This Week</Text></View>

      {isAnonymous && !readOnlyModeEnabled && (
        <View style={styles.authCtaCard}>
          <Text style={styles.authCtaTitle}>Sign in to sync your library.</Text>
          <Pressable style={ui.primaryButton} onPress={() => router.push(accountRoute)}>
            <Text style={ui.primaryButtonText}>Sign In</Text>
          </Pressable>
        </View>
      )}

      <SearchAndFilterSection
        searchQueryDraft={searchQueryDraft}
        onSearchQueryChange={(val) => dispatch({ type: "SET_SEARCH_QUERY_DRAFT", payload: val })}
        isApplyingSearch={isApplyingSearch}
        onSearch={handleSearchStories}
        filtersExpanded={filtersExpanded}
        onToggleFilters={() => dispatch({ type: "TOGGLE_FILTERS" })}
        filters={filters}
        onUpdateFilter={(key, val) => dispatch({ type: "UPDATE_FILTER", key, value: val })}
        onRefetch={(sort, window) => void refetch("manual", { sort, window })}
        palette={palette}
      />

      {status === "loading" && !hasPicks ? <LoadingSkeleton palette={palette} ui={ui} /> : null}

      {filteredCards.map((pick) => (
        <StoryCard
          key={pick.key}
          pick={pick}
          isDownloaded={isDownloaded(pick.episodeId ?? "")}
          onPlay={() => handlePlayPick(pick)}
          onLike={() => pick.episodeId && toggleLike(pick.episodeId)}
          onDownload={() => downloadEpisode(pick as any)}
          palette={palette}
        />
      ))}

      {status === "empty" && <Text style={ui.bodyText}>No stories found.</Text>}
    </ScrollView>
  );
}

function SearchAndFilterSection({ searchQueryDraft, onSearchQueryChange, isApplyingSearch, onSearch, filtersExpanded, onToggleFilters, filters, onUpdateFilter, onRefetch, palette }: any) {
  return (
    <View style={styles.searchContainer}>
      <TextInput
        value={searchQueryDraft}
        onChangeText={onSearchQueryChange}
        placeholder="Search stories..."
        placeholderTextColor={palette.textMuted}
        style={styles.input}
      />
      <Pressable style={styles.searchButton} onPress={onSearch} disabled={isApplyingSearch}>
        <Text style={styles.searchButtonText}>{isApplyingSearch ? "Searching..." : "Search"}</Text>
      </Pressable>
      <Pressable onPress={onToggleFilters}><Text style={styles.filterToggle}>{filtersExpanded ? "Hide Filters" : "Show Filters"}</Text></Pressable>
    </View>
  );
}

function StoryCard({ pick, isDownloaded, onPlay, onLike, onDownload, palette }: any) {
  return (
    <Pressable style={styles.card} onPress={onPlay}>
      <View style={styles.cardHeader}>
        <Image source={pick.iconUrl ? { uri: pick.iconUrl } : require("@/assets/images/icon.png")} style={styles.icon} />
        <View style={{ flex: 1, marginLeft: spacing.sm }}>
          <Text style={styles.title} numberOfLines={2}>{pick.title}</Text>
          <Text style={styles.subreddit}>r/{pick.subreddit}</Text>
        </View>
      </View>
      <View style={styles.cardFooter}>
        <Text style={styles.stats}>{pick.likeCount} likes • {pick.playCount} plays</Text>
        <Pressable onPress={onLike}><Text style={{ color: palette.accent }}>{pick.likedByMe ? "Liked" : "Like"}</Text></Pressable>
      </View>
    </Pressable>
  );
}

function LoadingSkeleton({ palette, ui }: any) {
  return <View style={{ padding: spacing.md }}><ActivityIndicator color={palette.accent} /><Text style={ui.bodyText}>Loading...</Text></View>;
}

const styles = StyleSheet.create({
  header: { marginBottom: spacing.lg },
  authCtaCard: { backgroundColor: colors.dark.surface, padding: spacing.md, borderRadius: 12, marginBottom: spacing.md },
  authCtaTitle: { color: colors.dark.textPrimary, marginBottom: spacing.sm, fontWeight: "700" },
  searchContainer: { backgroundColor: colors.dark.surface, padding: spacing.md, borderRadius: 12, marginBottom: spacing.md },
  input: { borderWidth: 1, borderColor: colors.dark.border, borderRadius: 8, padding: spacing.sm, color: colors.dark.textPrimary, marginBottom: spacing.sm },
  searchButton: { backgroundColor: colors.dark.accent, padding: spacing.sm, borderRadius: 8, alignItems: "center" },
  searchButtonText: { color: "#000", fontWeight: "700" },
  filterToggle: { color: colors.dark.accent, marginTop: spacing.sm, textAlign: "center" },
  card: { backgroundColor: colors.dark.surface, padding: spacing.md, borderRadius: 16, marginBottom: spacing.md, borderWidth: 1, borderColor: colors.dark.border },
  cardHeader: { flexDirection: "row", alignItems: "center" },
  icon: { width: 40, height: 40, borderRadius: 20 },
  title: { color: colors.dark.textPrimary, fontSize: 16, fontWeight: "700" },
  subreddit: { color: colors.dark.textMuted, fontSize: 12 },
  cardFooter: { flexDirection: "row", justifyContent: "space-between", marginTop: spacing.md, alignItems: "center" },
  stats: { color: colors.dark.textMuted, fontSize: 12 },
});
