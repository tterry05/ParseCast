import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { Image } from "expo-image";
import { useCallback, useEffect, useMemo, useState } from "react";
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

const hotStoriesSortOptions: Array<{ value: HotStoriesFilterState["sort"]; label: string }> = [
  { value: "popular", label: "Popular" },
  { value: "most_liked", label: "Most liked" },
  { value: "trending", label: "Trending" },
  { value: "newest", label: "Newest" },
];

const hotStoriesModeOptions: Array<{ value: HotStoriesFilterState["generationMode"]; label: string }> = [
  { value: "all", label: "All Modes" },
  { value: "narration", label: "Narration" },
  { value: "podcast", label: "Podcast" },
];

const hotStoriesAgeOptions: Array<{ value: HotStoriesFilterState["age"]; label: string }> = [
  { value: "all", label: "Any time" },
  { value: "24h", label: "24h" },
  { value: "3d", label: "3 days" },
  { value: "7d", label: "7 days" },
];
const HOT_STORIES_SKELETON_CARD_COUNT = 3;
const SEARCH_BUTTON_LOADING_INDICATOR_TEST_ID = "hot-stories-search-loading-indicator";
const logger = createClientLogger("hot-stories-screen");

export default function HotStoriesScreen() {
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme();
  const palette = colorScheme === "dark" ? colors.dark : colors.light;
  const ui = useMemo(() => createAppUiStyles(palette), [palette]);
  const styles = useMemo(() => createStyles(palette), [palette]);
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
  const hasDownloadAccess = Boolean(
    profile?.isPremium || profile?.planTier === "pro" || profile?.role === "admin" || profile?.role === "owner"
  );

  const { cards, status, errorMessage, isFetching, hasPicks, refetch, retry, toggleLike } = useHotStoriesFeed();
  const [filters, setFilters] = useState<HotStoriesFilterState>({
    query: searchParams.query ?? "",
    subreddit: searchParams.subreddit ?? "all",
    voiceId: "all",
    generationMode: "all",
    age: "all",
    sort: (searchParams.sort as HotStoriesFilterState["sort"]) ?? "popular",
  });
  const [searchQueryDraft, setSearchQueryDraft] = useState(searchParams.query ?? "");
  const [searchSubredditDraft, setSearchSubredditDraft] = useState(searchParams.subreddit ?? "");
  const [isApplyingSearch, setIsApplyingSearch] = useState(false);
  const [filtersExpanded, setFiltersExpanded] = useState(
    Boolean(searchParams.query || searchParams.subreddit || searchParams.sort)
  );

  useEffect(() => {
    if (searchParams.query !== undefined || searchParams.subreddit !== undefined || searchParams.sort !== undefined) {
      setFilters((current) => ({
        ...current,
        query: searchParams.query ?? current.query,
        subreddit: searchParams.subreddit ?? current.subreddit,
        sort: (searchParams.sort as HotStoriesFilterState["sort"]) ?? current.sort,
      }));
      setSearchQueryDraft(searchParams.query ?? "");
      setSearchSubredditDraft(searchParams.subreddit ?? "");
      setFiltersExpanded(true);
    }
  }, [searchParams.query, searchParams.subreddit, searchParams.sort]);

  useEffect(() => {
    void refetch("mount", {
      sort: filters.sort,
      window: filters.age,
    });
  }, [refetch]);

  useFocusEffect(
    useCallback(() => {
      void refetch("focus", {
        sort: filters.sort,
        window: filters.age,
      });
      void refreshDownloads();
    }, [filters.age, filters.sort, refetch, refreshDownloads])
  );

  const languageFilteredCards = useMemo(() => {
    if (!blockBadLanguageEnabled) {
      return cards;
    }

    return cards.filter((card) => !card.containsSwearing);
  }, [blockBadLanguageEnabled, cards]);
  const filteredCards = useMemo(() => filterHotStoryCards(languageFilteredCards, filters), [languageFilteredCards, filters]);
  const hasFilteredPicks = filteredCards.length > 0;
  const allHiddenByBadLanguageFilter = blockBadLanguageEnabled && cards.length > 0 && languageFilteredCards.length === 0;
  const availableSubreddits = useMemo(
    () =>
      Array.from(new Set(languageFilteredCards.map((card) => card.subreddit.trim()).filter((value) => value.length > 0))).sort(
        (left, right) => left.localeCompare(right)
      ),
    [languageFilteredCards]
  );
  const availableVoices = useMemo(
    () =>
      Array.from(
        new Set(languageFilteredCards.map((card) => (card.voiceId ?? "Unknown").trim()).filter((value) => value.length > 0))
      ).sort((left, right) => left.localeCompare(right)),
    [languageFilteredCards]
  );

  useEffect(() => {
    const swearingCardCount = cards.reduce((count, card) => count + (card.containsSwearing ? 1 : 0), 0);
    logger.info("hot-stories.bad-language-filter.evaluated", {
      enabled: blockBadLanguageEnabled,
      totalCards: cards.length,
      swearingCardCount,
      visibleCards: languageFilteredCards.length,
    });
  }, [blockBadLanguageEnabled, cards, languageFilteredCards.length]);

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
      generationMode: "all",
      age: "all",
      sort: "popular",
    });
    setSearchQueryDraft("");
    setSearchSubredditDraft("");
    void refetch("manual", {
      sort: "popular",
      window: "all",
    });
  }, [refetch]);

  const handleSearchStories = useCallback(async () => {
    const normalizedQuery = searchQueryDraft.trim();
    const normalizedSubreddit = searchSubredditDraft.trim();
    const nextSubreddit = normalizedSubreddit.length > 0 ? normalizedSubreddit : "all";
    logger.debug("search.apply.started", {
      queryLength: normalizedQuery.length,
      subreddit: nextSubreddit,
      sort: filters.sort,
      age: filters.age,
    });

    setIsApplyingSearch(true);
    setFilters((current) => ({
      ...current,
      query: normalizedQuery,
      subreddit: nextSubreddit,
    }));

    try {
      await refetch("manual", {
        sort: filters.sort,
        window: filters.age,
      });
      logger.debug("search.apply.succeeded", {
        queryLength: normalizedQuery.length,
        subreddit: nextSubreddit,
        sort: filters.sort,
        age: filters.age,
      });
    } catch (error: unknown) {
      logger.error("search.apply.failed", error, {
        queryLength: normalizedQuery.length,
        subreddit: nextSubreddit,
        sort: filters.sort,
        age: filters.age,
      });
    } finally {
      setIsApplyingSearch(false);
    }
  }, [filters.age, filters.sort, refetch, searchQueryDraft, searchSubredditDraft]);

  const handleBadLanguageToggle = useCallback(() => {
    const nextValue = !blockBadLanguageEnabled;
    logger.info("hot-stories.bad-language-filter.toggled", {
      from: blockBadLanguageEnabled,
      to: nextValue,
    });
    setBlockBadLanguageEnabled(nextValue);
  }, [blockBadLanguageEnabled, setBlockBadLanguageEnabled]);

  const handleBadLanguageSwitchChange = useCallback(
    (nextValue: boolean) => {
      logger.info("hot-stories.bad-language-filter.switched", {
        from: blockBadLanguageEnabled,
        to: nextValue,
      });
      setBlockBadLanguageEnabled(nextValue);
    },
    [blockBadLanguageEnabled, setBlockBadLanguageEnabled]
  );

  const handleAccountPress = useCallback(() => {
    router.push(accountRoute);
  }, [accountRoute]);

  const handleLikePress = useCallback(
    (episodeId: string) => {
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
    [handleAccountPress, isAnonymous, toggleLike]
  );

  const handleDownloadPick = useCallback(
    (pick: (typeof filteredCards)[number]) => {
      if (!pick.episodeId || !pick.audioUrl) {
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

      const episode: Episode = {
        id: pick.episodeId,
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
        likeCount: pick.likeCount,
        playCount: pick.playCount,
        likedByMe: pick.likedByMe,
      };

      void downloadEpisode(episode);
    },
    [downloadEpisode, filteredCards, handleAccountPress, hasDownloadAccess, isAnonymous]
  );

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
        likeCount: pick.likeCount,
        playCount: pick.playCount,
        likedByMe: pick.likedByMe,
      };

      // Set the queue from current filtered cards
      const queueEpisodes: Episode[] = filteredCards.map(p => ({
        id: p.episodeId ?? `hot-${p.key}`,
        redditUrl: p.redditUrl ?? "",
        redditUrlHash: p.redditUrlHash ?? "",
        subreddit: p.subreddit,
        title: p.title,
        sourcePostId: p.sourcePostId,
        sourceAuthor: p.sourceAuthor,
        audioUrl: p.audioUrl ?? "",
        audioMimeType: p.audioMimeType ?? "audio/wav",
        durationSeconds: p.durationSeconds,
        voiceId: p.voiceId ?? "Puck",
        generationMode: p.generationMode,
        podcastHostVoiceId: p.podcastHostVoiceId,
        podcastGuestVoiceId: p.podcastGuestVoiceId,
        generationModel: "hot-stories-feed",
        generationPromptVersion: "hot-stories-feed",
        createdAt: p.createdAt,
        likeCount: p.likeCount,
        playCount: p.playCount,
        likedByMe: p.likedByMe,
      })).filter(e => e.audioUrl);
      
      setQueue(queueEpisodes.map((queueEpisode) => resolvePlaybackEpisode(queueEpisode)));
      setCurrentEpisode(resolvePlaybackEpisode(episode));
      router.push("/player");
    },
    [setCurrentEpisode, filteredCards, resolvePlaybackEpisode, setQueue]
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
      <View style={styles.header}>
        <Text style={ui.heroTitle}>Hot This Week</Text>
      </View>

      {isAnonymous && !readOnlyModeEnabled ? (
        <View style={styles.authCtaCard}>
          <Text style={styles.authCtaTitle}>Sign in to sync your library and preferences.</Text>
          <View style={styles.authCtaActions}>
            <Pressable style={styles.authCtaPrimaryButton} onPress={handleAccountPress}>
              <Text style={styles.authCtaPrimaryLabel}>Sign In</Text>
            </Pressable>
            <Pressable style={styles.authCtaSecondaryButton} onPress={handleAccountPress}>
              <Text style={styles.authCtaSecondaryLabel}>Create Account</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      <View style={styles.searchContainer}>
        <Text style={styles.searchSectionTitle}>Search stories</Text>
        <TextInput
          value={searchQueryDraft}
          onChangeText={setSearchQueryDraft}
          placeholder="Search stories..."
          placeholderTextColor={palette.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.mainSearchInput}
        />
        <Pressable
          style={[styles.searchButton, isApplyingSearch ? styles.searchButtonDisabled : null]}
          onPress={() => {
            void handleSearchStories();
          }}
          disabled={isApplyingSearch}
        >
          <View style={styles.searchButtonContent}>
            {isApplyingSearch ? (
              <ActivityIndicator
                testID={SEARCH_BUTTON_LOADING_INDICATOR_TEST_ID}
                size="small"
                color="#000000"
                style={styles.searchButtonSpinner}
              />
            ) : null}
            <Text style={styles.searchButtonText}>{isApplyingSearch ? "Searching…" : "Search"}</Text>
          </View>
        </Pressable>

        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: blockBadLanguageEnabled }}
          style={[styles.badLanguageToggleRow, blockBadLanguageEnabled ? styles.badLanguageToggleRowActive : null]}
          onPress={handleBadLanguageToggle}
        >
          <View style={styles.badLanguageToggleTextWrap}>
            <Text style={styles.badLanguageToggleTitle}>Block bad language</Text>
            <Text style={styles.badLanguageToggleSubtitle}>
              Hide stories flagged for swearing in the ranked feed.
            </Text>
          </View>
          <Switch
            value={blockBadLanguageEnabled}
            onValueChange={handleBadLanguageSwitchChange}
            trackColor={{ false: palette.border, true: palette.accent }}
            thumbColor={blockBadLanguageEnabled ? "#000000" : "#f4f3f4"}
          />
        </Pressable>
        
        <View style={styles.compactFilterRow}>
          <Pressable
            style={styles.filterToggle}
            onPress={() => setFiltersExpanded(!filtersExpanded)}
          >
            <Text style={styles.filterToggleText}>
              {filtersExpanded ? "Simple View" : "More Filters"}
            </Text>
          </Pressable>
          
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sortChipRow}>
            {hotStoriesSortOptions.map((option) => (
              <Pressable
                key={option.value}
                onPress={() => {
                  updateFilter("sort", option.value);
                  void refetch("manual", {
                    sort: option.value,
                    window: filters.age,
                  });
                }}
                style={[styles.sortChip, filters.sort === option.value ? styles.sortChipActive : null]}
              >
                <Text style={[styles.sortChipText, filters.sort === option.value ? styles.sortChipTextActive : null]}>
                  {option.label}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>

        {filtersExpanded && (
          <View style={styles.expandedFilters}>
            <Text style={styles.filterLabel}>Subreddit</Text>
            <TextInput
              value={searchSubredditDraft}
              onChangeText={setSearchSubredditDraft}
              placeholder="Filter by subreddit (e.g. nosleep)"
              placeholderTextColor={palette.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.subredditSearchInput}
            />
            
            <View style={styles.ageFilterRow}>
              <Text style={styles.filterLabel}>Time Range</Text>
              <View style={styles.ageChips}>
                {hotStoriesAgeOptions.map((option) => (
                  <Pressable
                    key={option.value}
                    onPress={() => {
                      updateFilter("age", option.value);
                      void refetch("manual", {
                        sort: filters.sort,
                        window: option.value,
                      });
                    }}
                    style={[styles.ageChip, filters.age === option.value ? styles.ageChipActive : null]}
                  >
                    <Text style={[styles.ageChipText, filters.age === option.value ? styles.ageChipTextActive : null]}>
                      {option.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
            
            <View style={styles.modeFilterRow}>
              <Text style={styles.filterLabel}>Generation Mode</Text>
              <View style={styles.modeChips}>
                {hotStoriesModeOptions.map((option) => (
                  <Pressable
                    key={option.value}
                    onPress={() => {
                      updateFilter("generationMode", option.value);
                    }}
                    style={[styles.modeChip, filters.generationMode === option.value ? styles.modeChipActive : null]}
                  >
                    <Text style={[styles.modeChipText, filters.generationMode === option.value ? styles.modeChipTextActive : null]}>
                      {option.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
            
            <Pressable style={styles.resetButton} onPress={clearFilters}>
              <Text style={styles.resetButtonText}>Reset All</Text>
            </Pressable>
          </View>
        )}
      </View>

      {status === "loading" && !hasPicks ? (
        <View style={styles.loadingSkeletonSection} testID="hot-stories-loading-skeleton">
          <View style={styles.loadingSkeletonHeader}>
            <ActivityIndicator size="small" color={palette.accent} />
            <Text style={ui.bodyText}>Loading hot stories...</Text>
          </View>
          {Array.from({ length: HOT_STORIES_SKELETON_CARD_COUNT }, (_, index) => (
            <View
              key={`hot-stories-skeleton-${index + 1}`}
              style={styles.loadingSkeletonCard}
              testID={`hot-story-skeleton-${index + 1}`}
            >
              <View style={styles.loadingSkeletonTopRow}>
                <View style={styles.loadingSkeletonIcon} />
                <View style={styles.loadingSkeletonTitleColumn}>
                  <View style={[styles.loadingSkeletonLine, styles.loadingSkeletonTitleLine]} />
                  <View style={[styles.loadingSkeletonLine, styles.loadingSkeletonMetaLine]} />
                </View>
              </View>
              <View style={[styles.loadingSkeletonLine, styles.loadingSkeletonStatsLine]} />
            </View>
          ))}
        </View>
      ) : null}

      {hasFilteredPicks
        ? filteredCards.map((pick) => {
            const downloadProgress = pick.episodeId ? progressByEpisodeId[pick.episodeId] : undefined;
            const isPickDownloaded = pick.episodeId ? isDownloaded(pick.episodeId) : false;
            const isDownloadInProgress =
              downloadProgress !== undefined && downloadProgress.status !== "failed" && downloadProgress.status !== "completed";
            const likeButtonLabel = isAnonymous ? "Sign in to like" : pick.likedByMe ? "Liked" : "Like";
            const likeButtonStateStyle = isAnonymous ? styles.likeButtonAnon : pick.likedByMe ? styles.likeButtonActive : null;
            const likeButtonTextStateStyle = isAnonymous
              ? styles.likeButtonTextAnon
              : pick.likedByMe
                ? styles.likeButtonTextActive
                : null;

            return (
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
                    <View style={styles.pickMetadataRow}>
                      <Text style={styles.pickMetadataLabel}>{pick.subreddit}</Text>
                      {pick.voiceId ? (
                        <Text style={styles.pickMetadataLabel}>•</Text>
                      ) : null}
                      {pick.voiceId ? (
                        <Text style={styles.pickMetadataLabel}>{pick.voiceId}</Text>
                      ) : null}
                      <Text style={styles.pickMetadataLabel}>•</Text>
                      <Text style={[styles.pickMetadataLabel, styles.pickModeLabel]}>
                        {pick.generationMode === "narration" ? "🎙️ Narration" : "🎧 Podcast"}
                      </Text>
                    </View>
                  </View>
                </View>
                <View style={styles.pickEngagementRow}>
                  <Text style={styles.pickEngagementText}>
                    {pick.likeCount.toLocaleString()} likes • {pick.playCount.toLocaleString()} plays
                  </Text>
                  <View style={styles.pickActionsRow}>
                    {pick.episodeId ? (
                      <Pressable
                        style={[styles.likeButton, likeButtonStateStyle]}
                        onPress={() => {
                          if (!pick.episodeId) {
                            return;
                          }

                          handleLikePress(pick.episodeId);
                        }}
                      >
                        <Text style={[styles.likeButtonText, likeButtonTextStateStyle]}>{likeButtonLabel}</Text>
                      </Pressable>
                    ) : null}
                    {pick.episodeId && pick.audioUrl ? (
                      <Pressable
                        style={[styles.downloadButton, isPickDownloaded ? styles.downloadButtonActive : null]}
                        onPress={() => {
                          handleDownloadPick(pick);
                        }}
                        disabled={isDownloadInProgress}
                      >
                        <Text style={[styles.downloadButtonText, isPickDownloaded ? styles.downloadButtonTextActive : null]}>
                          {isDownloadInProgress ? "Downloading…" : isPickDownloaded ? "Downloaded" : "Download"}
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                </View>
              </Pressable>
            );
          })
        : null}

      {status === "empty" || (hasPicks && !hasFilteredPicks) ? (
        <View style={ui.placeholderCard}>
          <View style={ui.placeholderHeader}>
            <Text style={ui.placeholderTitle}>
              {status === "empty"
                ? "No hot stories yet"
                : allHiddenByBadLanguageFilter
                  ? "Stories hidden by language filter"
                  : "No stories match filters"}
            </Text>
          </View>
          <Text style={ui.bodyText}>
            {status === "empty"
              ? "No episodes are currently available in the ranked feed. Check back after more stories are generated."
              : allHiddenByBadLanguageFilter
                ? "All current stories are flagged for swearing. Turn off “Block bad language” to view them."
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
    header: {
      marginBottom: spacing.lg,
      paddingHorizontal: spacing.sm,
    },
    authCtaCard: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: 20,
      borderWidth: 1,
      marginBottom: spacing.md,
      padding: spacing.md,
    },
    authCtaTitle: {
      color: palette.textPrimary,
      fontSize: 14,
      fontWeight: "700",
      marginBottom: spacing.sm,
    },
    authCtaActions: {
      flexDirection: "row",
      gap: spacing.sm,
    },
    authCtaPrimaryButton: {
      alignItems: "center",
      backgroundColor: palette.accent,
      borderRadius: 12,
      flex: 1,
      justifyContent: "center",
      minHeight: 40,
      paddingHorizontal: spacing.md,
    },
    authCtaPrimaryLabel: {
      color: "#000000",
      fontSize: 13,
      fontWeight: "800",
      textTransform: "uppercase",
    },
    authCtaSecondaryButton: {
      alignItems: "center",
      borderColor: palette.border,
      borderRadius: 12,
      borderWidth: 1,
      flex: 1,
      justifyContent: "center",
      minHeight: 40,
      paddingHorizontal: spacing.md,
    },
    authCtaSecondaryLabel: {
      color: palette.textPrimary,
      fontSize: 13,
      fontWeight: "700",
      textTransform: "uppercase",
    },
    searchContainer: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: 24,
      borderWidth: 1,
      marginBottom: spacing.lg,
      padding: spacing.md,
    },
    searchSectionTitle: {
      color: palette.textPrimary,
      fontSize: 16,
      fontWeight: "800",
      marginBottom: spacing.sm,
    },
    mainSearchInput: {
      backgroundColor: palette.surfaceElevated,
      borderColor: palette.border,
      borderRadius: 16,
      borderWidth: 1,
      color: palette.textPrimary,
      fontSize: 16,
      minHeight: 50,
      paddingHorizontal: spacing.md,
      marginBottom: spacing.md,
    },
    searchButton: {
      alignItems: "center",
      backgroundColor: palette.accent,
      borderRadius: 12,
      justifyContent: "center",
      minHeight: 40,
      marginBottom: spacing.md,
      paddingHorizontal: spacing.md,
    },
    searchButtonDisabled: {
      opacity: 0.7,
    },
    searchButtonText: {
      color: "#000000",
      fontSize: 13,
      fontWeight: "800",
      textTransform: "uppercase",
    },
    searchButtonContent: {
      alignItems: "center",
      flexDirection: "row",
      justifyContent: "center",
    },
    searchButtonSpinner: {
      marginRight: spacing.xs,
    },
    badLanguageToggleRow: {
      alignItems: "center",
      backgroundColor: palette.surfaceElevated,
      borderColor: palette.border,
      borderRadius: 12,
      borderWidth: 1,
      flexDirection: "row",
      justifyContent: "space-between",
      marginBottom: spacing.md,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.sm,
    },
    badLanguageToggleRowActive: {
      borderColor: palette.accent,
    },
    badLanguageToggleTextWrap: {
      flex: 1,
      marginRight: spacing.sm,
    },
    badLanguageToggleTitle: {
      color: palette.textPrimary,
      fontSize: 13,
      fontWeight: "700",
    },
    badLanguageToggleSubtitle: {
      color: palette.textMuted,
      fontSize: 12,
      marginTop: spacing.xxs,
    },
    compactFilterRow: {
      alignItems: "center",
      flexDirection: "row",
      gap: spacing.sm,
    },
    filterToggle: {
      alignItems: "center",
      backgroundColor: palette.surfaceElevated,
      borderRadius: 12,
      justifyContent: "center",
      minHeight: 36,
      paddingHorizontal: spacing.sm,
    },
    filterToggleText: {
      color: palette.textPrimary,
      fontSize: 12,
      fontWeight: "700",
    },
    sortChipRow: {
      gap: spacing.xs,
    },
    sortChip: {
      alignItems: "center",
      borderColor: palette.border,
      borderRadius: 12,
      borderWidth: 1,
      minHeight: 36,
      justifyContent: "center",
      paddingHorizontal: spacing.sm,
    },
    sortChipActive: {
      backgroundColor: palette.accentMuted,
      borderColor: palette.accent,
    },
    sortChipText: {
      color: palette.textSecondary,
      fontSize: 13,
      fontWeight: "600",
    },
    sortChipTextActive: {
      color: palette.textPrimary,
      fontWeight: "700",
    },
    expandedFilters: {
      borderTopColor: palette.border,
      borderTopWidth: 1,
      marginTop: spacing.md,
      paddingTop: spacing.md,
    },
    filterLabel: {
      color: palette.textSecondary,
      fontSize: 12,
      fontWeight: "700",
      marginBottom: spacing.xs,
      textTransform: "uppercase",
    },
    subredditSearchInput: {
      backgroundColor: palette.surfaceElevated,
      borderColor: palette.border,
      borderRadius: 12,
      borderWidth: 1,
      color: palette.textPrimary,
      fontSize: 14,
      minHeight: 40,
      paddingHorizontal: spacing.md,
      marginBottom: spacing.md,
    },
    ageFilterRow: {
      marginBottom: spacing.md,
    },
    ageChips: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: spacing.xs,
    },
    ageChip: {
      alignItems: "center",
      borderColor: palette.border,
      borderRadius: 10,
      borderWidth: 1,
      minHeight: 32,
      justifyContent: "center",
      paddingHorizontal: spacing.sm,
    },
    ageChipActive: {
      backgroundColor: palette.accentMuted,
      borderColor: palette.accent,
    },
    ageChipText: {
      color: palette.textSecondary,
      fontSize: 12,
      fontWeight: "600",
    },
    ageChipTextActive: {
      color: palette.textPrimary,
      fontWeight: "700",
    },
    modeFilterRow: {
      marginBottom: spacing.md,
    },
    modeChips: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: spacing.xs,
    },
    modeChip: {
      alignItems: "center",
      borderColor: palette.border,
      borderRadius: 10,
      borderWidth: 1,
      minHeight: 32,
      justifyContent: "center",
      paddingHorizontal: spacing.sm,
    },
    modeChipActive: {
      backgroundColor: palette.accentMuted,
      borderColor: palette.accent,
    },
    modeChipText: {
      color: palette.textSecondary,
      fontSize: 12,
      fontWeight: "600",
    },
    modeChipTextActive: {
      color: palette.textPrimary,
      fontWeight: "700",
    },
    resetButton: {
      alignItems: "center",
      alignSelf: "flex-start",
      marginTop: spacing.xs,
    },
    resetButtonText: {
      color: palette.accent,
      fontSize: 13,
      fontWeight: "600",
    },
    loadingSkeletonSection: {
      gap: spacing.sm,
      marginBottom: spacing.lg,
    },
    loadingSkeletonHeader: {
      alignItems: "center",
      flexDirection: "row",
      gap: spacing.sm,
      justifyContent: "center",
    },
    loadingSkeletonCard: {
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: 24,
      borderWidth: 1,
      gap: spacing.md,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
    },
    loadingSkeletonTopRow: {
      alignItems: "center",
      flexDirection: "row",
      gap: spacing.sm,
    },
    loadingSkeletonIcon: {
      backgroundColor: palette.surfaceElevated,
      borderRadius: 20,
      height: 40,
      width: 40,
    },
    loadingSkeletonTitleColumn: {
      flex: 1,
      gap: spacing.xs,
    },
    loadingSkeletonLine: {
      backgroundColor: palette.surfaceElevated,
      borderRadius: 999,
      minHeight: 10,
    },
    loadingSkeletonTitleLine: {
      minHeight: 16,
      width: "78%",
    },
    loadingSkeletonMetaLine: {
      minHeight: 12,
      width: "48%",
    },
    loadingSkeletonStatsLine: {
      minHeight: 12,
      width: "58%",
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
      marginBottom: spacing.xs,
    },
    pickTitleRow: {
      alignItems: "center",
      flexDirection: "row",
      gap: spacing.xs,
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
    pickMetadataRow: {
      alignItems: "center",
      flexDirection: "row",
      flexWrap: "wrap",
      gap: spacing.xxs,
      marginTop: spacing.xxs,
    },
    pickMetadataLabel: {
      color: palette.textMuted,
      fontSize: 11,
      fontWeight: "600",
    },
    pickModeLabel: {
      fontWeight: "700",
    },
    pickEngagementRow: {
      alignItems: "center",
      flexDirection: "row",
      justifyContent: "space-between",
      marginTop: spacing.xs,
    },
    pickActionsRow: {
      alignItems: "center",
      flexDirection: "row",
      gap: spacing.xs,
    },
    pickEngagementText: {
      color: palette.textMuted,
      fontSize: 12,
      fontWeight: "600",
    },
    likeButton: {
      alignItems: "center",
      borderColor: palette.border,
      borderRadius: 999,
      borderWidth: 1,
      justifyContent: "center",
      minHeight: 30,
      paddingHorizontal: spacing.sm,
    },
    likeButtonActive: {
      backgroundColor: palette.accentMuted,
      borderColor: palette.accent,
    },
    likeButtonAnon: {
      borderColor: palette.warning,
    },
    likeButtonText: {
      color: palette.textSecondary,
      fontSize: 12,
      fontWeight: "700",
      textTransform: "uppercase",
    },
    likeButtonTextAnon: {
      color: palette.warning,
    },
    likeButtonTextActive: {
      color: palette.textPrimary,
    },
    downloadButton: {
      alignItems: "center",
      borderColor: palette.border,
      borderRadius: 999,
      borderWidth: 1,
      justifyContent: "center",
      minHeight: 30,
      paddingHorizontal: spacing.sm,
    },
    downloadButtonActive: {
      backgroundColor: palette.accentMuted,
      borderColor: palette.success,
    },
    downloadButtonText: {
      color: palette.textSecondary,
      fontSize: 12,
      fontWeight: "700",
      textTransform: "uppercase",
    },
    downloadButtonTextActive: {
      color: palette.success,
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
