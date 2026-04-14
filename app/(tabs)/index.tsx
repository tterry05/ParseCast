import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { Image } from "expo-image";
import React, { useCallback, useEffect, useMemo, useReducer, useState } from "react";
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { resolveAccountEntryRoute } from "@/src/features/auth";
import { useDownloads } from "@/src/features/downloads";
import { deriveHotStoriesFacetOptions, filterHotStoryCards, useHotStoriesFeed, type HotStoriesFacetOptions, type HotStoriesFilterState, type HotStoryCardModel } from "@/src/features/hot-stories";
import { useColorScheme } from "@/src/hooks/useColorScheme";
import { useOfflineState } from "@/src/hooks/useOfflineState";
import { useAudioStore, useUserStore } from "@/src/store";
import { colors, createAppUiStyles, spacing, type AppPalette } from "@/src/theme";
import type { DownloadProgress, Episode } from "@/src/types";
import { createClientLogger } from "@/src/utils/client-logger";
import { formatAvailableVoices } from "@/src/utils/episode-voices";

const logger = createClientLogger("hot-stories-screen");
const SEARCH_DELAY_MS = 500;

type AppUiStyles = ReturnType<typeof createAppUiStyles>;

const hotStoriesSortOptions: Array<{ value: HotStoriesFilterState["sort"]; label: string }> = [
  { value: "popular", label: "Popular" },
  { value: "most_liked", label: "Most liked" },
  { value: "trending", label: "Trending" },
  { value: "newest", label: "Newest" },
];

const hotStoriesAgeOptions: Array<{ value: HotStoriesFilterState["age"]; label: string }> = [
  { value: "all", label: "Any time" },
  { value: "24h", label: "24h" },
  { value: "3d", label: "3 days" },
  { value: "7d", label: "7 days" },
];

const hotStoriesGenerationModeOptions: Array<{ value: HotStoriesFilterState["generationMode"]; label: string }> = [
  { value: "all", label: "All modes" },
  { value: "narration", label: "Narration" },
  { value: "podcast", label: "Podcast" },
];

type HotStoriesState = {
  filters: HotStoriesFilterState;
  searchQueryDraft: string;
  isApplyingSearch: boolean;
  filtersExpanded: boolean;
  hasSearched: boolean;
  openModalFor: null | "subreddit" | "voiceId";
  filterSearchDraft: string;
};

type HotStoriesAction =
  | { type: "SYNC_PARAMS"; payload: { query?: string; subreddit?: string; sort?: string } }
  | { type: "UPDATE_FILTER"; key: keyof HotStoriesFilterState; value: HotStoriesFilterState[keyof HotStoriesFilterState] }
  | { type: "CLEAR_FILTERS" }
  | { type: "START_SEARCH" }
  | { type: "APPLY_SEARCH"; payload: { query: string } }
  | { type: "FINISH_SEARCH" }
  | { type: "SET_SEARCH_QUERY_DRAFT"; payload: string }
  | { type: "TOGGLE_FILTERS" }
  | { type: "OPEN_FILTER_MODAL"; payload: "subreddit" | "voiceId" }
  | { type: "CLOSE_FILTER_MODAL" }
  | { type: "SET_FILTER_SEARCH_DRAFT"; payload: string };

function createDefaultFilters(overrides: Partial<HotStoriesFilterState> = {}): HotStoriesFilterState {
  return {
    query: "",
    subreddit: "all",
    voiceId: "all",
    generationMode: "all",
    age: "all",
    sort: "popular",
    ...overrides,
  };
}

function hotStoriesReducer(state: HotStoriesState, action: HotStoriesAction): HotStoriesState {
  switch (action.type) {
    case "SYNC_PARAMS":
      return {
        ...state,
        filters: createDefaultFilters({
          ...state.filters,
          query: action.payload.query ?? state.filters.query,
          subreddit: action.payload.subreddit ?? state.filters.subreddit,
          sort: (action.payload.sort as HotStoriesFilterState["sort"]) ?? state.filters.sort,
        }),
        searchQueryDraft: action.payload.query ?? state.searchQueryDraft,
        filtersExpanded: true,
        hasSearched: true,
      };
    case "UPDATE_FILTER":
      return { ...state, filters: { ...state.filters, [action.key]: action.value }, openModalFor: null };
    case "CLEAR_FILTERS":
      return {
        ...state,
        filters: createDefaultFilters(),
        searchQueryDraft: "",
        filtersExpanded: false,
        hasSearched: false,
        isApplyingSearch: false,
        openModalFor: null,
      };
    case "START_SEARCH":
      return { ...state, isApplyingSearch: true, filtersExpanded: false, hasSearched: true };
    case "APPLY_SEARCH":
      return { ...state, filters: { ...state.filters, query: action.payload.query } };
    case "FINISH_SEARCH":
      return { ...state, isApplyingSearch: false };
    case "SET_SEARCH_QUERY_DRAFT":
      return { ...state, searchQueryDraft: action.payload };
    case "TOGGLE_FILTERS":
      return { ...state, filtersExpanded: !state.filtersExpanded, openModalFor: null };
    case "OPEN_FILTER_MODAL":
      return { ...state, openModalFor: action.payload, filterSearchDraft: "" };
    case "CLOSE_FILTER_MODAL":
      return { ...state, openModalFor: null, filterSearchDraft: "" };
    case "SET_FILTER_SEARCH_DRAFT":
      return { ...state, filterSearchDraft: action.payload };
    default:
      return state;
  }
}

function formatSubredditLabel(subreddit: string): string {
  const trimmed = subreddit.trim();
  if (trimmed.length === 0) {
    return "r/unknown";
  }

  return trimmed.toLowerCase().startsWith("r/") ? trimmed : `r/${trimmed}`;
}

function formatGenerationModeLabel(mode: HotStoriesFilterState["generationMode"]): string {
  if (mode === "podcast") {
    return "Podcast";
  }

  if (mode === "narration") {
    return "Narration";
  }

  return "All modes";
}

/**
 * Get the voice display label for a hot story card.
 * For narration: shows single voice (e.g., "Puck")
 * For podcast with multiple distinct voices: shows "voice1 & voice2"
 * Otherwise: shows single voice or voice ID
 */
function getHotStoryVoiceDisplay(card: HotStoryCardModel): string {
  if (card.generationMode === "podcast") {
    const hostVoice = card.podcastHostVoiceId || card.voiceId;
    const guestVoice = card.podcastGuestVoiceId || card.voiceId;
    if (hostVoice && guestVoice && hostVoice !== guestVoice) {
      return `${hostVoice} & ${guestVoice}`;
    }
  }
  return card.voiceId ?? "Unknown voice";
}

function mapHotStoryCardToEpisode(pick: HotStoryCardModel): Episode {
  return {
    id: pick.episodeId ?? `hot-${pick.key}`,
    redditUrl: pick.redditUrl ?? "",
    redditUrlHash: pick.redditUrlHash ?? "",
    subreddit: pick.subreddit,
    title: pick.title,
    sourcePostId: pick.sourcePostId,
    sourceAuthor: pick.sourceAuthor,
    audioUrl: pick.audioUrl ?? "",
    audioMimeType: pick.audioMimeType ?? "audio/wav",
    durationSeconds: pick.durationSeconds,
    voiceId: pick.voiceId ?? "Puck",
    generationMode: pick.generationMode,
    podcastHostVoiceId: pick.podcastHostVoiceId,
    podcastGuestVoiceId: pick.podcastGuestVoiceId,
    generationModel: "hot-stories-feed",
    generationPromptVersion: "hot-stories-feed",
    createdAt: pick.createdAt,
    containsSwearing: pick.containsSwearing,
    likeCount: pick.likeCount,
    playCount: pick.playCount,
    likedByMe: pick.likedByMe,
  };
}

function isValueSelected(current: string | null | undefined, candidate: string): boolean {
  return (current ?? "").trim().toLowerCase() === candidate.trim().toLowerCase();
}

function isSelectedMode(current: HotStoriesFilterState["generationMode"], candidate: HotStoriesFilterState["generationMode"]): boolean {
  return current === candidate;
}

export default function HotStoriesScreen() {
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme();
  const palette = colorScheme === "dark" ? colors.dark : colors.light;
  const ui = useMemo(() => createAppUiStyles(palette), [palette]);
  const setCurrentEpisode = useAudioStore((state) => state.setCurrentEpisode);
  const setQueue = useAudioStore((state) => state.setQueue);
  const isAnonymous = useUserStore((state) => state.isAnonymous);
  const isOffline = useOfflineState();
  const blockBadLanguageEnabled = useUserStore((state) => state.blockBadLanguageEnabled);
  const readOnlyModeEnabled = useUserStore((state) => state.safetyToggles.readOnlyModeEnabled);
  const profile = useUserStore((state) => state.profile);
  const accountTabEnabled = useUserStore((state) => state.safetyToggles.accountTabEnabled);
  const { refresh: refreshDownloads, isDownloaded, downloadEpisode, progressByEpisodeId, resolvePlaybackEpisode } = useDownloads();
  const searchParams = useLocalSearchParams<{ query?: string; subreddit?: string; sort?: string }>();
  const accountRoute = resolveAccountEntryRoute(accountTabEnabled);
  const hasDownloadAccess = Boolean(profile?.isPremium || profile?.planTier === "pro" || profile?.role === "admin" || profile?.role === "owner");

  const { cards, status, errorMessage, isFetching, hasPicks, refetch, retry, toggleLike } = useHotStoriesFeed();

  const hasInitialSearch = Boolean(searchParams.query || searchParams.subreddit || searchParams.sort);

  const [state, dispatch] = useReducer(hotStoriesReducer, {
    filters: createDefaultFilters({
      query: searchParams.query ?? "",
      subreddit: searchParams.subreddit ?? "all",
      sort: (searchParams.sort as HotStoriesFilterState["sort"]) ?? "popular",
    }),
    searchQueryDraft: searchParams.query ?? "",
    isApplyingSearch: false,
    filtersExpanded: hasInitialSearch,
    hasSearched: hasInitialSearch,
    openModalFor: null,
    filterSearchDraft: "",
  });

  const { filters, searchQueryDraft, isApplyingSearch, filtersExpanded, hasSearched, openModalFor, filterSearchDraft } = state;

  useEffect(() => {
    if (searchParams.query !== undefined || searchParams.subreddit !== undefined || searchParams.sort !== undefined) {
      const syncPayload: { query?: string; subreddit?: string; sort?: string } = {};
      if (searchParams.query !== undefined) {
        syncPayload.query = searchParams.query;
      }
      if (searchParams.subreddit !== undefined) {
        syncPayload.subreddit = searchParams.subreddit;
      }
      if (searchParams.sort !== undefined) {
        syncPayload.sort = searchParams.sort;
      }

      dispatch({ type: "SYNC_PARAMS", payload: syncPayload });
    }
  }, [searchParams.query, searchParams.subreddit, searchParams.sort]);

  useEffect(() => {
    if (isOffline) {
      return;
    }

    void refetch("mount", {
      sort: filters.sort,
      window: filters.age,
    });
    // Intentionally runs once so the feed hydrates on mount without waiting for focus transitions.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOffline, refetch]);

  useFocusEffect(
    useCallback(() => {
      if (!isOffline) {
        void refetch("focus", { sort: filters.sort, window: filters.age });
      }
      void refreshDownloads();
    }, [filters.age, filters.sort, isOffline, refetch, refreshDownloads])
  );

  const languageFilteredCards = useMemo(() => {
    const shouldBlockBadLanguage = blockBadLanguageEnabled;
    return shouldBlockBadLanguage ? cards.filter((card) => !card.containsSwearing) : cards;
  }, [blockBadLanguageEnabled, cards]);

  const facetOptions = useMemo<HotStoriesFacetOptions>(() => deriveHotStoriesFacetOptions(languageFilteredCards), [languageFilteredCards]);

  const filteredCards = useMemo(() => filterHotStoryCards(languageFilteredCards, filters), [languageFilteredCards, filters]);

  const hasFilteredPicks = filteredCards.length > 0;
  const authCtaButtonMinHeight = useMemo(() => {
    const primaryButtonStyle = StyleSheet.flatten(ui.primaryButton);
    return typeof primaryButtonStyle?.minHeight === "number" ? primaryButtonStyle.minHeight : undefined;
  }, [ui.primaryButton]);

  const handleSearchStories = useCallback(async () => {
    if (isApplyingSearch) {
      return;
    }

    if (isOffline) {
      Alert.alert(
        "You're offline",
        "Feed refresh and search need internet access. Open Library to play downloaded episodes."
      );
      return;
    }

    const query = searchQueryDraft.trim();
    dispatch({ type: "START_SEARCH" });

    await new Promise((resolve) => setTimeout(resolve, SEARCH_DELAY_MS));

    dispatch({ type: "APPLY_SEARCH", payload: { query } });

    try {
      await refetch("manual", { sort: filters.sort, window: filters.age });
    } catch (error) {
      logger.warn("hot-stories.search.failed", {
        errorMessage: error instanceof Error ? error.message : "Unknown search failure",
      });
    } finally {
      dispatch({ type: "FINISH_SEARCH" });
    }
  }, [filters.age, filters.sort, isApplyingSearch, isOffline, refetch, searchQueryDraft]);

  const handleAccountPress = useCallback(() => {
    router.push(accountRoute);
  }, [accountRoute]);

  const handleLikePress = useCallback(
    (episodeId: string) => {
      if (isOffline) {
        Alert.alert("You're offline", "Likes are unavailable offline. Reconnect to save likes.");
        return;
      }

      if (isAnonymous) {
        Alert.alert("Sign in to like stories", "Create an account to like stories from the feed.", [
          {
            text: "Not now",
            style: "cancel",
          },
          {
            text: "Sign In",
            onPress: handleAccountPress,
          },
        ]);
        return;
      }

      void toggleLike(episodeId);
    },
    [handleAccountPress, isAnonymous, isOffline, toggleLike]
  );

  const handleDownloadPick = useCallback(
    (pick: HotStoryCardModel) => {
      if (!pick.episodeId || !pick.audioUrl) {
        return;
      }

      if (isOffline) {
        Alert.alert("You're offline", "Downloading new episodes requires an internet connection.");
        return;
      }

      if (isAnonymous) {
        Alert.alert("Sign in to download", "Download episodes are available to Premium members with an account.", [
          {
            text: "Not now",
            style: "cancel",
          },
          {
            text: "Sign In",
            onPress: handleAccountPress,
          },
        ]);
        return;
      }

      if (!hasDownloadAccess) {
        Alert.alert("Premium required", "Offline downloads are a Premium feature.", [
          {
            text: "Not now",
            style: "cancel",
          },
          {
            text: "Upgrade",
            onPress: () => {
              router.push("/(modals)/paywall");
            },
          },
        ]);
        return;
      }

      void downloadEpisode(mapHotStoryCardToEpisode(pick));
    },
    [downloadEpisode, handleAccountPress, hasDownloadAccess, isAnonymous, isOffline]
  );

  const handlePlayPick = useCallback(
    (pick: HotStoryCardModel) => {
      if (!pick.audioUrl) {
        return;
      }

      const episode = mapHotStoryCardToEpisode(pick);
      const queueEpisodes = filteredCards
        .filter((card) => Boolean(card.audioUrl))
        .map((card) => resolvePlaybackEpisode(mapHotStoryCardToEpisode(card)));

      setQueue(queueEpisodes);
      setCurrentEpisode(resolvePlaybackEpisode(episode));
      router.push("/player");
    },
    [filteredCards, resolvePlaybackEpisode, setCurrentEpisode, setQueue]
  );

  const handleClearFilters = useCallback(() => {
    dispatch({ type: "CLEAR_FILTERS" });
  }, []);

  const handleRetryPress = useCallback(() => {
    if (isOffline) {
      Alert.alert("You're offline", "Reconnect to refresh hot stories.");
      return;
    }

    void retry();
  }, [isOffline, retry]);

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
      <View style={styles.header}>
        <Text style={ui.heroTitle}>Hot This Week</Text>
      </View>

      {isOffline ? (
        <View style={[ui.card, styles.offlineModeCard]} testID="hot-this-week-offline-card">
          <Text style={[styles.offlineModeTitle, { color: palette.textPrimary }]}>Offline mode</Text>
          <Text style={[ui.bodyText, styles.offlineModeBody]}>
            You&apos;re offline. ParseCast is showing downloaded-only playback until your connection returns.
          </Text>
          <Pressable style={[ui.secondaryButton, styles.offlineModeButton]} onPress={() => router.push("/(tabs)/library")}>
            <Text style={ui.secondaryButtonText}>Open Library</Text>
          </Pressable>
        </View>
      ) : null}

      {isAnonymous && !readOnlyModeEnabled ? (
        <View style={[ui.card, styles.authCtaCard]}>
          <Text style={[styles.authCtaTitle, { color: palette.textPrimary }]}>Sign in to sync your library and preferences.</Text>
          <View style={styles.authCtaActions}>
            <Pressable
              testID="hot-this-week-sign-in-cta"
              style={[ui.primaryButton, styles.authCtaPrimaryButton, authCtaButtonMinHeight ? { minHeight: authCtaButtonMinHeight } : null]}
              onPress={handleAccountPress}
            >
              <Text style={ui.primaryButtonText}>Sign In</Text>
            </Pressable>
            <Pressable
              testID="hot-this-week-create-account-cta"
              style={[ui.secondaryButton, styles.authCtaSecondaryButton, authCtaButtonMinHeight ? { minHeight: authCtaButtonMinHeight } : null]}
              onPress={handleAccountPress}
            >
              <Text style={ui.secondaryButtonText}>Create Account</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      <SearchAndFilterSection
        searchQueryDraft={searchQueryDraft}
        onSearchQueryChange={(value) => dispatch({ type: "SET_SEARCH_QUERY_DRAFT", payload: value })}
        isApplyingSearch={isApplyingSearch}
        onSearch={() => {
          void handleSearchStories();
        }}
        showResetSearch={hasSearched}
        onResetSearch={handleClearFilters}
        filtersExpanded={filtersExpanded}
        onToggleFilters={() => dispatch({ type: "TOGGLE_FILTERS" })}
        filters={filters}
        facetOptions={facetOptions}
        onUpdateFilter={(key, value) => dispatch({ type: "UPDATE_FILTER", key, value })}
        onClearFilters={handleClearFilters}
        palette={palette}
        ui={ui}
        openModalFor={openModalFor}
        filterSearchDraft={filterSearchDraft}
        onOpenFilterModal={(filterType) => dispatch({ type: "OPEN_FILTER_MODAL", payload: filterType })}
        onCloseFilterModal={() => dispatch({ type: "CLOSE_FILTER_MODAL" })}
        onSetFilterSearchDraft={(value) => dispatch({ type: "SET_FILTER_SEARCH_DRAFT", payload: value })}
      />

      {status === "loading" && !hasPicks ? <LoadingSkeleton palette={palette} ui={ui} /> : null}

      {hasFilteredPicks
        ? filteredCards.map((pick) => {
            const downloadProgress = pick.episodeId ? progressByEpisodeId[pick.episodeId] : undefined;
            const isPickDownloaded = pick.episodeId ? isDownloaded(pick.episodeId) : false;

            return (
              <StoryCard
                key={pick.key}
                pick={pick}
                isAnonymous={isAnonymous}
                isDownloaded={isPickDownloaded}
                downloadProgress={downloadProgress}
                onPlay={() => handlePlayPick(pick)}
                onLike={() => {
                  if (pick.episodeId) {
                    handleLikePress(pick.episodeId);
                  }
                }}
                onDownload={() => handleDownloadPick(pick)}
                palette={palette}
                ui={ui}
              />
            );
          })
        : null}

      {status === "empty" || (hasPicks && !hasFilteredPicks) ? (
        <View style={ui.placeholderCard}>
          <Text style={ui.placeholderTitle}>{status === "empty" ? "No hot stories yet" : "No stories match filters"}</Text>
          <Text style={ui.bodyText}>
            {status === "empty"
              ? "No episodes are currently available in the ranked feed. Check back after more stories are generated."
              : "Try clearing filters or broadening your search query to discover more stories."}
          </Text>
        </View>
      ) : null}

      {status !== "error" && errorMessage && hasFilteredPicks ? (
        <View style={[ui.card, styles.refreshWarningCard]}>
          <Text style={styles.refreshWarningTitle}>Couldn&apos;t refresh feed</Text>
          <Text style={[ui.bodyText, styles.refreshWarningText]}>{errorMessage}</Text>
        </View>
      ) : null}

      {status === "error" ? (
        <View style={ui.errorCard}>
          <Text style={ui.sectionTitle}>Unable to load hot stories</Text>
          <Text style={ui.errorText} selectable>
            {errorMessage ?? "The feed request failed. Retry to load the latest ranked stories."}
          </Text>
          <Pressable style={styles.retryButton} onPress={handleRetryPress}>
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

interface FilterPickerModalProps {
  visible: boolean;
  filterType: "subreddit" | "voiceId" | null;
  options: string[];
  selectedValue: string | null | undefined;
  searchDraft: string;
  onSearchChange: (value: string) => void;
  onSelect: (value: string) => void;
  onClose: () => void;
  palette: AppPalette;
  ui: AppUiStyles;
}

function FilterPickerModal({
  visible,
  filterType,
  options,
  selectedValue,
  searchDraft,
  onSearchChange,
  onSelect,
  onClose,
  palette,
  ui,
}: FilterPickerModalProps) {
  const filteredOptions = useMemo(() => {
    if (!searchDraft.trim()) {
      return options;
    }
    const query = searchDraft.toLowerCase();
    return options.filter((opt) => opt.toLowerCase().includes(query));
  }, [options, searchDraft]);

  const label = filterType === "subreddit" ? "Subreddit" : "Voice";

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={[styles.modalOverlay, { backgroundColor: `${palette.surface}dd` }]}>
        <View style={[styles.modalContent, { backgroundColor: palette.surface }]}>
          <View style={styles.modalHeader}>
            <Text style={[styles.modalTitle, { color: palette.textPrimary }]}>Filter by {label}</Text>
            <Pressable onPress={onClose}>
              <Text style={[styles.modalCloseButton, { color: palette.accent }]}>Done</Text>
            </Pressable>
          </View>

          <TextInput
            placeholder={`Search ${label.toLowerCase()}...`}
            placeholderTextColor={palette.textMuted}
            value={searchDraft}
            onChangeText={onSearchChange}
            autoCapitalize="none"
            autoCorrect={false}
            style={[ui.input, styles.modalSearchInput]}
          />

          <ScrollView style={styles.modalOptionsList} showsVerticalScrollIndicator={true}>
            {filteredOptions.length === 0 ? (
              <Text style={[styles.modalNoResults, { color: palette.textSecondary }]}>No {label.toLowerCase()} found</Text>
            ) : (
              filteredOptions.map((option) => (
                <Pressable
                  key={option}
                  onPress={() => onSelect(option)}
                  style={[
                    styles.modalOption,
                    {
                      backgroundColor: isValueSelected(selectedValue, option) ? palette.accentMuted : palette.surfaceElevated,
                      borderBottomColor: palette.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.modalOptionText,
                      { color: isValueSelected(selectedValue, option) ? palette.accent : palette.textPrimary },
                    ]}
                  >
                    {option}
                  </Text>
                </Pressable>
              ))
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

interface SearchAndFilterSectionProps {
  searchQueryDraft: string;
  onSearchQueryChange: (value: string) => void;
  isApplyingSearch: boolean;
  onSearch: () => void;
  showResetSearch: boolean;
  onResetSearch: () => void;
  filtersExpanded: boolean;
  onToggleFilters: () => void;
  filters: HotStoriesFilterState;
  facetOptions: HotStoriesFacetOptions;
  onUpdateFilter: (key: keyof HotStoriesFilterState, value: HotStoriesFilterState[keyof HotStoriesFilterState]) => void;
  onClearFilters: () => void;
  palette: AppPalette;
  ui: AppUiStyles;
  openModalFor: null | "subreddit" | "voiceId";
  filterSearchDraft: string;
  onOpenFilterModal: (filterType: "subreddit" | "voiceId") => void;
  onCloseFilterModal: () => void;
  onSetFilterSearchDraft: (value: string) => void;
}

function SearchAndFilterSection({
  searchQueryDraft,
  onSearchQueryChange,
  isApplyingSearch,
  onSearch,
  showResetSearch,
  onResetSearch,
  filtersExpanded,
  onToggleFilters,
  filters,
  facetOptions,
  onUpdateFilter,
  onClearFilters,
  palette,
  ui,
  openModalFor,
  filterSearchDraft,
  onOpenFilterModal,
  onCloseFilterModal,
  onSetFilterSearchDraft,
}: SearchAndFilterSectionProps) {
  // Count active non-default filters for compact display
  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (filters.subreddit !== "all") count++;
    if (filters.voiceId !== "all") count++;
    if (filters.generationMode !== "all") count++;
    if (filters.age !== "all") count++;
    if (filters.sort !== "popular") count++;
    return count;
  }, [filters]);

  return (
    <View style={[ui.card, styles.searchContainer]}>
      <Text style={[styles.searchSectionTitle, { color: palette.textPrimary }]}>Search stories</Text>
      <TextInput
        value={searchQueryDraft}
        onChangeText={onSearchQueryChange}
        onSubmitEditing={onSearch}
        placeholder="Search stories..."
        placeholderTextColor={palette.textMuted}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        style={ui.input}
      />
      <Pressable style={[ui.primaryButton, styles.searchButton, isApplyingSearch ? styles.searchButtonDisabled : null]} onPress={onSearch} disabled={isApplyingSearch}>
        {isApplyingSearch ? <ActivityIndicator testID="hot-stories-search-loading-indicator" size="small" color="#000000" /> : null}
        <Text style={ui.primaryButtonText}>{isApplyingSearch ? "Searching…" : "Search"}</Text>
      </Pressable>
      {showResetSearch ? (
        <Pressable
          style={[ui.secondaryButton, styles.resetSearchButton, isApplyingSearch ? styles.searchButtonDisabled : null]}
          onPress={onResetSearch}
          disabled={isApplyingSearch}
        >
          <Text style={ui.secondaryButtonText}>Reset search</Text>
        </Pressable>
      ) : null}

      {/* Compact Active Filters Display */}
      {activeFilterCount > 0 ? (
        <View style={styles.activeFiltersRow}>
          {filters.subreddit !== "all" && (
            <View style={[styles.activeFilterBadge, { backgroundColor: palette.accentMuted }]}>
              <Text style={[styles.activeFilterText, { color: palette.accent }]}>{filters.subreddit}</Text>
            </View>
          )}
          {filters.voiceId !== "all" && (
            <View style={[styles.activeFilterBadge, { backgroundColor: palette.accentMuted }]}>
              <Text style={[styles.activeFilterText, { color: palette.accent }]}>{filters.voiceId}</Text>
            </View>
          )}
          {filters.generationMode !== "all" && (
            <View style={[styles.activeFilterBadge, { backgroundColor: palette.accentMuted }]}>
              <Text style={[styles.activeFilterText, { color: palette.accent }]}>{formatGenerationModeLabel(filters.generationMode)}</Text>
            </View>
          )}
          {filters.age !== "all" && (
            <View style={[styles.activeFilterBadge, { backgroundColor: palette.accentMuted }]}>
              <Text style={[styles.activeFilterText, { color: palette.accent }]}>{hotStoriesAgeOptions.find((o) => o.value === filters.age)?.label}</Text>
            </View>
          )}
          {filters.sort !== "popular" && (
            <View style={[styles.activeFilterBadge, { backgroundColor: palette.accentMuted }]}>
              <Text style={[styles.activeFilterText, { color: palette.accent }]}>{hotStoriesSortOptions.find((o) => o.value === filters.sort)?.label}</Text>
            </View>
          )}
        </View>
      ) : null}

      {/* Filter Toggle Button */}
      <Pressable onPress={onToggleFilters}>
        <Text style={[styles.filterToggle, { color: palette.accent }]}>
          {filtersExpanded ? "Hide Filters" : `Show Filters${activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}`}
        </Text>
      </Pressable>

      {/* Expanded Filter Sections */}
      {filtersExpanded ? (
        <View style={styles.filterPanel}>
          {/* Subreddit Filter - Modal Button */}
          <FilterSection title="Subreddit" palette={palette}>
            <Pressable
              style={[
                styles.compactFilterButton,
                {
                  backgroundColor: palette.surfaceElevated,
                  borderColor: filters.subreddit !== "all" ? palette.accent : palette.border,
                },
              ]}
              onPress={() => onOpenFilterModal("subreddit")}
            >
              <Text style={[styles.compactFilterButtonText, { color: palette.textPrimary }]}>
                {filters.subreddit === "all" ? "Select subreddit…" : filters.subreddit}
              </Text>
            </Pressable>
          </FilterSection>

          {/* Voice Filter - Modal Button */}
          <FilterSection title="Voice" palette={palette}>
            <Pressable
              style={[
                styles.compactFilterButton,
                {
                  backgroundColor: palette.surfaceElevated,
                  borderColor: filters.voiceId !== "all" ? palette.accent : palette.border,
                },
              ]}
              onPress={() => onOpenFilterModal("voiceId")}
            >
              <Text style={[styles.compactFilterButtonText, { color: palette.textPrimary }]}>
                {filters.voiceId === "all" ? "Select voice…" : filters.voiceId}
              </Text>
            </Pressable>
          </FilterSection>

          {/* Generation Mode - Inline Chips (few options, fits well) */}
          <FilterSection title="Generation mode" palette={palette}>
            <View style={styles.filterChipRow}>
              {hotStoriesGenerationModeOptions.map((option) => (
                <FilterChip
                  key={option.value}
                  label={option.label}
                  selected={isSelectedMode(filters.generationMode, option.value)}
                  onPress={() => onUpdateFilter("generationMode", option.value)}
                  palette={palette}
                />
              ))}
            </View>
          </FilterSection>

          {/* Time Range - Inline Chips (few options, fits well) */}
          <FilterSection title="Time range" palette={palette}>
            <View style={styles.filterChipRow}>
              {hotStoriesAgeOptions.map((option) => (
                <FilterChip
                  key={option.value}
                  label={option.label}
                  selected={filters.age === option.value}
                  onPress={() => onUpdateFilter("age", option.value)}
                  palette={palette}
                />
              ))}
            </View>
          </FilterSection>

          {/* Sort - Inline Chips (few options, fits well) */}
          <FilterSection title="Sort" palette={palette}>
            <View style={styles.filterChipRow}>
              {hotStoriesSortOptions.map((option) => (
                <FilterChip
                  key={option.value}
                  label={option.label}
                  selected={filters.sort === option.value}
                  onPress={() => onUpdateFilter("sort", option.value)}
                  palette={palette}
                />
              ))}
            </View>
          </FilterSection>

          <Pressable onPress={onClearFilters} style={styles.resetButton}>
            <Text style={[styles.resetButtonText, { color: palette.accent }]}>Reset All</Text>
          </Pressable>
        </View>
      ) : null}

      {/* Filter Picker Modals */}
      <FilterPickerModal
        visible={openModalFor === "subreddit"}
        filterType="subreddit"
        options={["all", ...facetOptions.subreddits]}
        selectedValue={filters.subreddit}
        searchDraft={filterSearchDraft}
        onSearchChange={onSetFilterSearchDraft}
        onSelect={(value) => {
          onUpdateFilter("subreddit", value);
          onCloseFilterModal();
        }}
        onClose={onCloseFilterModal}
        palette={palette}
        ui={ui}
      />

      <FilterPickerModal
        visible={openModalFor === "voiceId"}
        filterType="voiceId"
        options={["all", ...facetOptions.voices]}
        selectedValue={filters.voiceId}
        searchDraft={filterSearchDraft}
        onSearchChange={onSetFilterSearchDraft}
        onSelect={(value) => {
          onUpdateFilter("voiceId", value);
          onCloseFilterModal();
        }}
        onClose={onCloseFilterModal}
        palette={palette}
        ui={ui}
      />
    </View>
  );
}

interface FilterSectionProps {
  title: string;
  palette: AppPalette;
  children: React.ReactNode;
}

function FilterSection({ title, palette, children }: FilterSectionProps) {
  return (
    <View style={styles.filterSection}>
      <Text style={[styles.filterSectionTitle, { color: palette.textPrimary }]}>{title}</Text>
      {children}
    </View>
  );
}

interface FilterChipProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  palette: AppPalette;
}

function FilterChip({ label, selected, onPress, palette }: FilterChipProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.filterChip,
        {
          backgroundColor: selected ? palette.accentMuted : palette.surfaceElevated,
          borderColor: selected ? palette.accent : palette.border,
        },
      ]}
    >
      <Text style={[styles.filterChipText, { color: selected ? palette.textPrimary : palette.textSecondary }]}>{label}</Text>
    </Pressable>
  );
}

interface StoryCardProps {
  pick: HotStoryCardModel;
  isAnonymous: boolean;
  isDownloaded: boolean;
  downloadProgress: DownloadProgress | undefined;
  onPlay: () => void;
  onLike: () => void;
  onDownload: () => void;
  palette: AppPalette;
  ui: AppUiStyles;
}

function StoryCard({ pick, isAnonymous, isDownloaded, downloadProgress, onPlay, onLike, onDownload, palette, ui }: StoryCardProps) {
  const isDownloadInProgress = downloadProgress !== undefined && downloadProgress.status !== "completed" && downloadProgress.status !== "failed";
  const likeButtonLabel = isAnonymous ? "Sign in to like" : pick.likedByMe ? "Liked" : "Like";
  const likeButtonBackgroundColor = isAnonymous ? palette.surfaceElevated : pick.likedByMe ? palette.accentMuted : palette.surfaceElevated;
  const likeButtonBorderColor = isAnonymous ? palette.warning : pick.likedByMe ? palette.accent : palette.border;
  const likeButtonTextColor = isAnonymous ? palette.warning : pick.likedByMe ? palette.textPrimary : palette.textSecondary;
  const downloadButtonLabel = isDownloadInProgress ? "Downloading…" : isDownloaded ? "Downloaded" : "Download";
  const downloadButtonBackgroundColor = isDownloaded ? palette.accentMuted : palette.surfaceElevated;
  const downloadButtonBorderColor = isDownloaded ? palette.success : palette.border;
  const downloadButtonTextColor = isDownloaded ? palette.success : palette.textSecondary;

  return (
    <View style={[ui.card, styles.storyCard]}>
      <Pressable style={styles.storyPressable} onPress={onPlay} disabled={!pick.audioUrl} accessibilityRole="button">
        <View style={styles.storyHeader}>
          <Image source={pick.iconUrl ? { uri: pick.iconUrl } : require("@/assets/images/icon.png")} style={styles.storyIcon} />
          <View style={styles.storyTitleStack}>
            <View style={styles.storyTitleRow}>
              <Text style={[styles.rankBadge, { backgroundColor: palette.accentMuted, color: palette.accent }]}>#{pick.rank}</Text>
              <Text style={[styles.storyTitle, { color: palette.textPrimary }]} numberOfLines={2} selectable>
                {pick.title}
              </Text>
            </View>
            <Text style={[styles.storyStats, { color: palette.textSecondary }]}>
              {pick.likeCount.toLocaleString()} likes • {pick.playCount.toLocaleString()} plays
            </Text>
          </View>
        </View>

        <View style={styles.storyMetaRow}>
          <View style={[styles.storyMetaPill, { backgroundColor: palette.surfaceElevated, borderColor: palette.border }]}>
            <Text style={[styles.storyMetaText, { color: palette.textSecondary }]}>{formatSubredditLabel(pick.subreddit)}</Text>
          </View>
          <View style={[styles.storyMetaPill, { backgroundColor: palette.surfaceElevated, borderColor: palette.border }]}>
            <Text style={[styles.storyMetaText, { color: palette.textSecondary }]}>{getHotStoryVoiceDisplay(pick)}</Text>
          </View>
          <View style={[styles.storyMetaPill, { backgroundColor: palette.surfaceElevated, borderColor: palette.border }]}>
            <Text style={[styles.storyMetaText, { color: palette.textSecondary }]}>{formatGenerationModeLabel(pick.generationMode)}</Text>
          </View>
        </View>
      </Pressable>

      <View style={styles.storyActionsRow}>
        {pick.episodeId ? (
          <Pressable
            style={[
              styles.actionButton,
              {
                backgroundColor: likeButtonBackgroundColor,
                borderColor: likeButtonBorderColor,
              },
            ]}
            onPress={onLike}
          >
            <Text style={[styles.actionButtonText, { color: likeButtonTextColor }]}>{likeButtonLabel}</Text>
          </Pressable>
        ) : null}

        {pick.episodeId && pick.audioUrl ? (
          <Pressable
            style={[
              styles.actionButton,
              {
                backgroundColor: downloadButtonBackgroundColor,
                borderColor: downloadButtonBorderColor,
              },
            ]}
            onPress={onDownload}
            disabled={isDownloadInProgress}
          >
            <Text style={[styles.actionButtonText, { color: downloadButtonTextColor }]}>{downloadButtonLabel}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

interface LoadingSkeletonProps {
  palette: AppPalette;
  ui: AppUiStyles;
}

function LoadingSkeleton({ palette, ui }: LoadingSkeletonProps) {
  return (
    <View style={[ui.card, styles.loadingContainer]} testID="hot-stories-loading-skeleton">
      {Array.from({ length: 3 }, (_, index) => (
        <View key={index} testID={`hot-story-skeleton-${index + 1}`} style={styles.skeletonCard}>
          <View style={[styles.skeletonLine, { width: "20%", height: 12, backgroundColor: palette.border }]} />
          <View style={[styles.skeletonLine, { width: "100%", height: 18, backgroundColor: palette.border }]} />
          <View style={[styles.skeletonLine, { width: "64%", height: 12, backgroundColor: palette.border }]} />
          <View style={styles.skeletonActionsRow}>
            <View style={[styles.skeletonButton, { width: 86, backgroundColor: palette.border }]} />
            <View style={[styles.skeletonButton, { width: 86, backgroundColor: palette.border }]} />
          </View>
        </View>
      ))}
      <Text style={ui.bodyText}>Loading hot stories...</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    marginBottom: spacing.lg,
  },
  authCtaCard: {
    marginBottom: spacing.md,
  },
  authCtaTitle: {
    fontSize: 14,
    fontWeight: "700",
    marginBottom: spacing.sm,
  },
  authCtaActions: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  authCtaPrimaryButton: {
    flex: 1,
  },
  authCtaSecondaryButton: {
    flex: 1,
    marginTop: 0,
  },
  offlineModeCard: {
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  offlineModeTitle: {
    fontSize: 15,
    fontWeight: "800",
  },
  offlineModeBody: {
    color: colors.light.textSecondary,
  },
  offlineModeButton: {
    marginTop: spacing.xs,
  },
  searchContainer: {
    marginBottom: spacing.md,
  },
  searchSectionTitle: {
    fontSize: 16,
    fontWeight: "800",
    marginBottom: spacing.sm,
  },
  searchButton: {
    marginBottom: spacing.sm,
  },
  searchButtonDisabled: {
    opacity: 0.7,
  },
  resetSearchButton: {
    marginBottom: spacing.sm,
  },
  filterToggle: {
    fontSize: 14,
    fontWeight: "700",
    textAlign: "center",
  },
  filterPanel: {
    gap: spacing.md,
    marginTop: spacing.md,
  },
  activeFiltersRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
    marginBottom: spacing.sm,
    marginTop: spacing.xs,
  },
  activeFilterBadge: {
    borderRadius: 999,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  activeFilterText: {
    fontSize: 12,
    fontWeight: "600",
  },
  compactFilterButton: {
    alignItems: "center",
    borderRadius: 8,
    borderWidth: 1,
    justifyContent: "center",
    minHeight: 44,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  compactFilterButtonText: {
    fontSize: 14,
    fontWeight: "600",
  },
  modalOverlay: {
    flex: 1,
    justifyContent: "flex-end",
  },
  modalContent: {
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    maxHeight: "90%",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  modalHeader: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: spacing.md,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: "800",
  },
  modalCloseButton: {
    fontSize: 14,
    fontWeight: "700",
  },
  modalSearchInput: {
    marginBottom: spacing.md,
  },
  modalOptionsList: {
    maxHeight: 400,
  },
  modalOption: {
    alignItems: "center",
    borderBottomWidth: 1,
    justifyContent: "center",
    minHeight: 48,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  modalOptionText: {
    fontSize: 14,
    fontWeight: "600",
  },
  modalNoResults: {
    fontSize: 14,
    padding: spacing.lg,
    textAlign: "center",
  },
  filterSection: {
    gap: spacing.xs,
  },
  filterSectionTitle: {
    fontSize: 14,
    fontWeight: "700",
  },
  filterHelpText: {
    fontSize: 12,
    lineHeight: 18,
  },
  filterChipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
  },
  filterChip: {
    alignItems: "center",
    borderRadius: 999,
    borderWidth: 1,
    justifyContent: "center",
    minHeight: 32,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: "700",
  },
  switchRow: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  resetButton: {
    alignSelf: "flex-start",
  },
  resetButtonText: {
    fontSize: 14,
    fontWeight: "700",
  },
  storyCard: {
    marginBottom: spacing.md,
    gap: spacing.md,
  },
  storyPressable: {
    gap: spacing.sm,
  },
  storyHeader: {
    alignItems: "center",
    flexDirection: "row",
    gap: spacing.sm,
  },
  storyIcon: {
    borderRadius: 22,
    height: 44,
    width: 44,
  },
  storyTitleStack: {
    flex: 1,
    gap: spacing.xs,
  },
  storyTitleRow: {
    alignItems: "flex-start",
    flexDirection: "row",
    gap: spacing.xs,
  },
  rankBadge: {
    borderRadius: 999,
    fontSize: 12,
    fontWeight: "800",
    overflow: "hidden",
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  storyTitle: {
    flex: 1,
    fontSize: 16,
    fontWeight: "700",
    letterSpacing: -0.2,
  },
  storyStats: {
    fontSize: 12,
    fontWeight: "600",
  },
  storyMetaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
  },
  storyMetaPill: {
    alignItems: "center",
    borderRadius: 999,
    borderWidth: 1,
    justifyContent: "center",
    minHeight: 28,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  storyMetaText: {
    fontSize: 12,
    fontWeight: "600",
  },
  storyActionsRow: {
    flexDirection: "row",
    gap: spacing.sm,
    justifyContent: "space-between",
  },
  actionButton: {
    alignItems: "center",
    borderRadius: 999,
    borderWidth: 1,
    flex: 1,
    justifyContent: "center",
    minHeight: 40,
    paddingHorizontal: spacing.md,
  },
  actionButtonText: {
    fontSize: 12,
    fontWeight: "700",
    textAlign: "center",
  },
  loadingContainer: {
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  skeletonCard: {
    gap: spacing.xs,
  },
  skeletonLine: {
    borderRadius: 999,
  },
  skeletonActionsRow: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  skeletonButton: {
    borderRadius: 999,
    height: 34,
  },
  refreshWarningCard: {
    borderColor: colors.light.warning,
    gap: spacing.xs,
    marginBottom: spacing.md,
  },
  refreshWarningTitle: {
    color: colors.light.warning,
    fontSize: 14,
    fontWeight: "800",
  },
  refreshWarningText: {
    color: colors.light.textSecondary,
  },
  retryButton: {
    alignItems: "center",
    backgroundColor: colors.dark.accent,
    borderRadius: 999,
    marginTop: spacing.sm,
    minHeight: 40,
    justifyContent: "center",
    paddingHorizontal: spacing.md,
  },
  retryButtonText: {
    color: "#000000",
    fontSize: 14,
    fontWeight: "800",
  },
  fetchingInline: {
    alignItems: "center",
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  fetchingInlineText: {
    color: colors.light.textSecondary,
    fontSize: 13,
    fontWeight: "600",
  },
});
