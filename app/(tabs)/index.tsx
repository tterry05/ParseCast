import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AlbumCard } from "@/src/components/ui/AlbumCard";
import { MiniPlayer } from "@/src/components/ui/MiniPlayer";
import { SectionHeader } from "@/src/components/ui/SectionHeader";
import { TrackRow } from "@/src/components/ui/TrackRow";
import { useGenerateAudio } from "@/src/features/generation";
import { useLibrary, useSaveToLibrary } from "@/src/features/library";
import { useColorScheme } from "@/src/hooks/useColorScheme";
import { DEFAULT_CLIENT_CONFIG_TOGGLES, readClientConfigToggles, type ClientConfigToggles } from "@/src/config";
import { AudioService, subredditIconService } from "@/src/services";
import { showRewardedAd } from "@/src/services/monetization";
import { useAudioStore, useUserStore } from "@/src/store";
import { colors, spacing, type AppPalette } from "@/src/theme";
import type {
  Episode,
  ProblemDetails,
  SearchSortMode,
  SearchStoryRequest,
  SearchStoryCandidate,
  SearchStoryResponse,
} from "@/src/types";
import { normalizeRedditUrl } from "@/src/utils";
import { createClientLogger } from "@/src/utils/client-logger";

const audioService = new AudioService();
const logger = createClientLogger("home-screen");
const SEARCH_DEBOUNCE_MS = 350;
const SEARCH_MIN_QUERY_LENGTH = 3;
const SEARCH_CACHE_TTL_MS = 45_000;
const SEARCH_CACHE_MAX_ENTRIES = 24;
const GENERATION_REWARD_FALLBACK_CHARS = 5000;
const GENERATION_REWARD_NEAR_LIMIT_THRESHOLD_CHARS = 5000;
type HomeRoute = "/(tabs)/account" | "/(tabs)/settings" | "/(tabs)/hot-stories" | "/player";

interface StoryCard {
  id: string;
  title: string;
  subtitle: string;
  subredditIconUrl: string;
}

interface SearchFilters {
  query: string;
  subreddit: string;
  sort: SearchSortMode;
}

interface SearchUiState {
  loading: boolean;
  ready: boolean;
  error: ProblemDetails | null;
  requestId: string | null;
}

interface SearchCacheEntry {
  response: SearchStoryResponse;
  expiresAt: number;
}

function sanitizeInput(value: string): string {
  return value.trim();
}

function truncateTitle(title: string): string {
  return title.length > 54 ? `${title.slice(0, 53).trimEnd()}…` : title;
}

function toDurationLabel(seconds: number | null): string {
  if (!seconds || seconds <= 0) {
    return "0m";
  }
  return `${Math.max(1, Math.round(seconds / 60))}m`;
}

function trimSubredditLabel(subreddit: string): string {
  if (!subreddit) {
    return "r/unknown";
  }
  return subreddit.startsWith("r/") ? subreddit : `r/${subreddit}`;
}

function toResetLabel(resetAt: string | null): string {
  if (!resetAt) {
    return "unknown";
  }

  const date = new Date(resetAt);
  if (Number.isNaN(date.getTime())) {
    return resetAt;
  }

  return date.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
    month: "short",
    day: "numeric",
  });
}

function resolveGreetingByLocalHour(date: Date = new Date()): string {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) {
    return "Good morning";
  }

  if (hour >= 12 && hour < 17) {
    return "Good afternoon";
  }

  if (hour >= 17 && hour < 21) {
    return "Good evening";
  }

  return "Good night";
}

function buildSearchRequestId(): string {
  return `search-${Date.now()}-${Math.round(Math.random() * 1000)}`;
}

function buildGenerationRewardRequestId(): string {
  return `generation-reward-${Date.now()}-${Math.round(Math.random() * 1000)}`;
}

function normalizeSearchSubreddit(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return "";
  }

  if (trimmed.toLowerCase().startsWith("r/")) {
    return trimmed.slice(2).trim();
  }

  return trimmed;
}

function buildSearchCacheKey(query: string, subreddit: string, sort: SearchSortMode): string {
  return `${query.trim().toLowerCase()}|${normalizeSearchSubreddit(subreddit).toLowerCase()}|${sort}`;
}

function resolveSearchErrorMessage(problem: ProblemDetails | null): string | null {
  if (!problem) {
    return null;
  }

  if (problem.status !== 429) {
    return problem.detail ?? problem.title;
  }

  if (problem.limitKind === "abuse") {
    const blockedUntil = problem.blockedUntil ? toResetLabel(problem.blockedUntil) : "soon";
    return `Search temporarily paused for fair use. Try again after ${blockedUntil}.`;
  }

  if (problem.limitKind === "quota") {
    const resetAt = problem.resetAt ? toResetLabel(problem.resetAt) : "later";
    return `Daily search limit reached. Quota resets at ${resetAt}.`;
  }

  return problem.detail ?? problem.title;
}

function resolveSearchActionMessage(problem: ProblemDetails | null): string | null {
  if (!problem || problem.status !== 429) {
    return null;
  }

  if (problem.limitKind === "quota") {
    return "You can refresh quota now, then retry once the reset time passes. Pro plans have higher limits in Settings.";
  }

  if (problem.limitKind === "abuse") {
    return "Wait for the cooldown window, then retry with fewer rapid consecutive searches.";
  }

  return "Wait briefly, then retry your search.";
}

function pruneExpiredSearchCache(cache: Map<string, SearchCacheEntry>, nowMs: number): void {
  for (const [key, entry] of cache) {
    if (entry.expiresAt <= nowMs) {
      cache.delete(key);
    }
  }
}

function writeSearchCache(cache: Map<string, SearchCacheEntry>, key: string, response: SearchStoryResponse): void {
  const nowMs = Date.now();
  pruneExpiredSearchCache(cache, nowMs);
  if (cache.has(key)) {
    cache.delete(key);
  }
  cache.set(key, {
    response,
    expiresAt: nowMs + SEARCH_CACHE_TTL_MS,
  });
  while (cache.size > SEARCH_CACHE_MAX_ENTRIES) {
    const iterator = cache.keys().next();
    if (iterator.done) {
      break;
    }
    cache.delete(iterator.value);
  }
}

function navigateWithLogging(route: HomeRoute, source: string): void {
  logger.debug("navigation.tap", {
    source,
    targetRoute: route,
  });
  router.push(route);
}

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme();
  const palette = colorScheme === "dark" ? colors.dark : colors.light;
  const styles = useMemo(() => createStyles(palette), [palette]);

  const [redditUrl, setRedditUrl] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [rewardMessage, setRewardMessage] = useState<string | null>(null);
  const [rewardLoading, setRewardLoading] = useState(false);
  const [hotStories, setHotStories] = useState<StoryCard[]>([]);
  const [isRefreshingStories, setIsRefreshingStories] = useState(false);
  const [clientToggles, setClientToggles] = useState<ClientConfigToggles>(DEFAULT_CLIENT_CONFIG_TOGGLES);
  const [searchFilters, setSearchFilters] = useState<SearchFilters>({
    query: "",
    subreddit: "",
    sort: "best",
  });
  const [searchResults, setSearchResults] = useState<SearchStoryCandidate[]>([]);
  const [searchQuota, setSearchQuota] = useState<SearchStoryResponse["quota"] | null>(null);
  const [searchState, setSearchState] = useState<SearchUiState>({
    loading: false,
    ready: false,
    error: null,
    requestId: null,
  });
  const [isRefreshingSearchQuota, setIsRefreshingSearchQuota] = useState(false);
  const [searchQuotaErrorMessage, setSearchQuotaErrorMessage] = useState<string | null>(null);
  const searchCacheRef = useRef<Map<string, SearchCacheEntry>>(new Map());
  const latestSearchRequestRef = useRef<string | null>(null);

  const voicePreference = useUserStore((state) => state.voicePreference);
  const profile = useUserStore((state) => state.profile);
  const setProfile = useUserStore((state) => state.setProfile);
  const isAnonymous = useUserStore((state) => state.isAnonymous);
  const accountTabEnabled = useUserStore((state) => state.safetyToggles.accountTabEnabled);
  const accountRouteAvailable = accountTabEnabled || __DEV__;
  const accountRoute: HomeRoute = accountRouteAvailable ? "/(tabs)/account" : "/(tabs)/settings";
  const navigateToAccountFlow = useCallback(() => {
    navigateWithLogging(accountRoute, "home.auth-cta");
  }, [accountRoute]);

  const { loading, problem, statusMessage, generate } = useGenerateAudio();
  const { episodes, loading: libraryLoading, refresh: refreshLibrary } = useLibrary();
  const { saveCurrentEpisode, isSaving, saveError } = useSaveToLibrary();

  const currentEpisode = useAudioStore((state) => state.currentEpisode);
  const setCurrentEpisode = useAudioStore((state) => state.setCurrentEpisode);

  const recentEpisodes = episodes.slice(0, 10);
  const featuredEpisodes = episodes.slice(0, 5);
  const activeErrorMessage = errorMessage ?? saveError ?? (rewardMessage ? null : problem?.detail ?? null);
  const searchErrorMessage = resolveSearchErrorMessage(searchState.error);
  const searchActionMessage = resolveSearchActionMessage(searchState.error);
  const activeSearchQuota = searchQuota;
  const greetingMessage = resolveGreetingByLocalHour();
  const trimmedSearchQuery = searchFilters.query.trim();
  const requiresMoreSearchInput =
    trimmedSearchQuery.length > 0 && trimmedSearchQuery.length < SEARCH_MIN_QUERY_LENGTH;
  const canRetrySearch = trimmedSearchQuery.length >= SEARCH_MIN_QUERY_LENGTH && !searchState.loading;
  const remainingGenerationChars = profile?.quota.remainingChars ?? 0;
  const nearGenerationLimit = remainingGenerationChars <= GENERATION_REWARD_NEAR_LIMIT_THRESHOLD_CHARS;
  const hasQuotaReachedError = problem?.code === "quota-char-budget-reached";
  const showGenerationRewardCta = Boolean(profile) && (nearGenerationLimit || (hasQuotaReachedError && !rewardMessage));
  const canWatchRewardAd = showGenerationRewardCta && !rewardLoading && !loading;

  const fetchClientConfig = useCallback(async () => {
    const result = await audioService.getClientConfig();
    if (result.error) {
      return;
    }

    const configMap = new Map<string, unknown>();
    for (const entry of result.data.config) {
      configMap.set(entry.key, entry.value);
    }

    setClientToggles(readClientConfigToggles(configMap));
  }, []);

  const fetchHotStories = useCallback(async () => {
    setIsRefreshingStories(true);
    try {
      const result = await audioService.getHotStories();
      if (result.error) {
        return;
      }

      const mapped = await Promise.all(
        result.data.picks.map(async (pick) => ({
          id: `${pick.rank}-${pick.title}`,
          title: truncateTitle(pick.title),
          subtitle: trimSubredditLabel(pick.subreddit),
          subredditIconUrl: await subredditIconService.getIconUrl(pick.subreddit),
        }))
      );
      setHotStories(mapped);
    } finally {
      setIsRefreshingStories(false);
    }
  }, []);

  const refreshSearchQuota = useCallback(async () => {
    if (!clientToggles.storyIntakeSearchEnabled) {
      return;
    }

    setIsRefreshingSearchQuota(true);
    setSearchQuotaErrorMessage(null);
    const result = await audioService.getSearchQuota();
    setIsRefreshingSearchQuota(false);
    if (result.error) {
      setSearchQuotaErrorMessage(result.error.detail ?? result.error.title);
      return;
    }

    setSearchQuota(result.data.quota);
    setSearchQuotaErrorMessage(null);
  }, [clientToggles.storyIntakeSearchEnabled]);

  useFocusEffect(
    useCallback(() => {
      void refreshLibrary();
      void fetchHotStories();
      void fetchClientConfig();
      void refreshSearchQuota();
    }, [fetchClientConfig, fetchHotStories, refreshLibrary, refreshSearchQuota])
  );

  useEffect(() => {
    if (!clientToggles.storyIntakeSearchEnabled) {
      setSearchResults([]);
      setSearchQuota(null);
      setSearchQuotaErrorMessage(null);
      setSearchState({
        loading: false,
        ready: false,
        error: null,
        requestId: null,
      });
      latestSearchRequestRef.current = null;
      searchCacheRef.current.clear();
      return;
    }

    void refreshSearchQuota();
  }, [clientToggles.storyIntakeSearchEnabled, refreshSearchQuota]);

  const runSearch = useCallback(
    async (queryText: string, subredditText: string, sort: SearchSortMode) => {
      const trimmedQuery = queryText.trim();
      if (trimmedQuery.length < SEARCH_MIN_QUERY_LENGTH) {
        latestSearchRequestRef.current = null;
        setSearchResults([]);
        setSearchState({
          loading: false,
          ready: false,
          error: null,
          requestId: null,
        });
        return;
      }

      const normalizedSubreddit = normalizeSearchSubreddit(subredditText);
      const cacheKey = buildSearchCacheKey(trimmedQuery, normalizedSubreddit, sort);
      const nowMs = Date.now();
      const cachedEntry = searchCacheRef.current.get(cacheKey);
      if (cachedEntry && cachedEntry.expiresAt > nowMs) {
        searchCacheRef.current.delete(cacheKey);
        searchCacheRef.current.set(cacheKey, cachedEntry);
        setSearchResults(cachedEntry.response.candidates);
        setSearchQuota(cachedEntry.response.quota);
        setSearchQuotaErrorMessage(null);
        setSearchState({
          loading: false,
          ready: true,
          error: null,
          requestId: cachedEntry.response.requestId,
        });
        return;
      }

      if (cachedEntry) {
        searchCacheRef.current.delete(cacheKey);
      }

      const requestId = buildSearchRequestId();
      latestSearchRequestRef.current = requestId;

      setSearchState((current) => ({
        ...current,
        loading: true,
        ready: false,
        error: null,
        requestId,
      }));

      const searchRequest: SearchStoryRequest = {
        query: trimmedQuery,
        sort,
        requestId,
      };

      if (normalizedSubreddit.length > 0) {
        searchRequest.subreddit = normalizedSubreddit;
      }

      const result = await audioService.searchStory(searchRequest);
      if (latestSearchRequestRef.current !== requestId) {
        return;
      }

      if (result.error) {
        setSearchState({
          loading: false,
          ready: true,
          error: result.error,
          requestId,
        });
        if (result.error.status === 429) {
          void refreshSearchQuota();
        }
        return;
      }

      writeSearchCache(searchCacheRef.current, cacheKey, result.data);
      setSearchResults(result.data.candidates);
      setSearchQuota(result.data.quota);
      setSearchQuotaErrorMessage(null);
      setSearchState({
        loading: false,
        ready: true,
        error: null,
        requestId: result.data.requestId,
      });
    },
    [refreshSearchQuota]
  );

  useEffect(() => {
    if (!clientToggles.storyIntakeSearchEnabled) {
      return;
    }

    const timeout = setTimeout(() => {
      void runSearch(searchFilters.query, searchFilters.subreddit, searchFilters.sort);
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      clearTimeout(timeout);
    };
  }, [clientToggles.storyIntakeSearchEnabled, runSearch, searchFilters.query, searchFilters.sort, searchFilters.subreddit]);

  const handleRefreshSearchQuota = useCallback(() => {
    void refreshSearchQuota();
  }, [refreshSearchQuota]);

  const handleRetrySearch = useCallback(() => {
    if (!canRetrySearch) {
      return;
    }

    void runSearch(searchFilters.query, searchFilters.subreddit, searchFilters.sort);
  }, [canRetrySearch, runSearch, searchFilters.query, searchFilters.sort, searchFilters.subreddit]);

  const handleWatchRewardAdForCharacters = useCallback(async () => {
    if (!profile || rewardLoading) {
      return;
    }

    setRewardLoading(true);
    setErrorMessage(null);
    setRewardMessage(null);

    const rewardRequestId = buildGenerationRewardRequestId();
    const rewardPlacement = "home-generation-budget";

    await audioService.trackPlaybackAdEvent({
      requestId: rewardRequestId,
      eventName: "generation_reward_ad_requested",
      rewardRequestId,
      rewardChars: GENERATION_REWARD_FALLBACK_CHARS,
      placement: rewardPlacement,
    });

    try {
      const rewardOutcome = await showRewardedAd();
      if (!rewardOutcome.completed) {
        const failureReason = rewardOutcome.errorReason ?? "Rewarded ad did not complete.";
        await audioService.trackPlaybackAdEvent({
          requestId: rewardRequestId,
          eventName: "generation_reward_ad_failed",
          rewardRequestId,
          rewardChars: GENERATION_REWARD_FALLBACK_CHARS,
          adNetwork: rewardOutcome.adNetwork,
          adUnitId: rewardOutcome.adUnitId,
          placement: rewardPlacement,
          reason: failureReason,
        });
        setErrorMessage(failureReason);
        return;
      }

      const rewardResult = await audioService.claimGenerationReward({
        rewardRequestId,
        rewardChars: GENERATION_REWARD_FALLBACK_CHARS,
        adNetwork: rewardOutcome.adNetwork,
        adUnitId: rewardOutcome.adUnitId,
        placement: rewardPlacement,
      });

      if (rewardResult.error) {
        setErrorMessage(rewardResult.error.detail ?? rewardResult.error.title);
        return;
      }

      const updatedQuota = rewardResult.data.quota;
      if (updatedQuota) {
        setProfile({
          ...profile,
          dailyCharsUsed: updatedQuota.charsUsedToday,
          dailyCharLimit: updatedQuota.baseCharLimit,
          adRewardChars: updatedQuota.adRewardChars,
          lastResetAt: updatedQuota.resetAt,
          quota: {
            charsUsedToday: updatedQuota.charsUsedToday,
            baseCharLimit: updatedQuota.baseCharLimit,
            adRewardChars: updatedQuota.adRewardChars,
            totalBudgetChars: updatedQuota.totalBudgetChars,
            remainingChars: updatedQuota.remainingChars,
            resetAt: updatedQuota.resetAt,
          },
        });
      }

      if (rewardResult.data.rewardApplied) {
        setRewardMessage(`Reward applied: +${GENERATION_REWARD_FALLBACK_CHARS.toLocaleString()} characters.`);
      } else {
        setRewardMessage("Reward already applied for this ad view.");
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Unable to apply ad reward right now.");
    } finally {
      setRewardLoading(false);
    }
  }, [profile, rewardLoading, setProfile]);

  const handleGeneratePress = useCallback(async () => {
    const trimmedUrl = sanitizeInput(redditUrl);
    if (trimmedUrl.length === 0) {
      setErrorMessage("Paste a Reddit link, /r/... path, or a post ID to continue.");
      return;
    }

    try {
      normalizeRedditUrl(trimmedUrl);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Invalid Reddit URL.");
      return;
    }

    setErrorMessage(null);
    setRewardMessage(null);
    const success = await generate({
      redditUrl: trimmedUrl,
      voiceId: voicePreference,
      requestId: `mobile-${Date.now()}`,
    });
    if (success) {
      setRedditUrl("");
      router.push("/player");
    }
  }, [generate, redditUrl, voicePreference]);

  const handleGenerateFromSearch = useCallback(
    async (candidate: SearchStoryCandidate) => {
      if (candidate.episode) {
        setCurrentEpisode({
          id: candidate.episode.id,
          redditUrl: candidate.redditUrl,
          redditUrlHash: "",
          subreddit: candidate.episode.subreddit,
          title: candidate.episode.title,
          sourcePostId: candidate.sourcePostId,
          sourceAuthor: null,
          audioUrl: candidate.episode.audioUrl,
          audioMimeType: candidate.episode.audioMimeType,
          durationSeconds: candidate.episode.durationSeconds,
          voiceId: candidate.episode.voiceId,
          generationModel: candidate.episode.generationModel,
          generationPromptVersion: candidate.episode.generationPromptVersion,
          createdAt: candidate.episode.createdAt,
        });
        router.push("/player");
        return;
      }

      const success = await generate({
        redditUrl: candidate.redditUrl,
        voiceId: voicePreference,
        requestId: `search-generate-${Date.now()}`,
      });
      if (success) {
        router.push("/player");
      }
    },
    [generate, setCurrentEpisode, voicePreference]
  );

  const renderHotStoriesSection = () => (
    <>
      <SectionHeader
        title="Hot Stories"
        onPressMore={() => {
          navigateWithLogging("/(tabs)/hot-stories", "home.hot-stories.see-all");
        }}
      />
      <ScrollView horizontal contentContainerStyle={styles.horizontalList} showsHorizontalScrollIndicator={false}>
        {isRefreshingStories ? (
          <View style={styles.loadingBlock}>
            <ActivityIndicator size="small" color={palette.accent} />
            <Text style={styles.blockHint}>Refreshing…</Text>
          </View>
        ) : hotStories.length === 0 ? (
          <Text style={styles.blockHint}>No weekly picks published yet.</Text>
        ) : (
          hotStories.map((story) => (
            <AlbumCard
              key={story.id}
              title={story.title}
              subtitle={story.subtitle}
              imageUrl={story.subredditIconUrl}
              size={128}
              onPress={() => {
                navigateWithLogging("/(tabs)/hot-stories", "home.hot-stories.card");
              }}
            />
          ))
        )}
      </ScrollView>
    </>
  );

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: insets.top + spacing.sm,
            paddingBottom: insets.bottom + 146,
          },
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
      >
        <View style={styles.header}>
          <View>
            <Text style={styles.greeting}>{greetingMessage}</Text>
            <Text style={styles.subGreeting}>
              {isAnonymous ? "Sign in to save playlists and favorites." : "Your stories are synced to your account."}
            </Text>
          </View>
        </View>

        {isAnonymous ? (
          <View style={styles.authCtaSection}>
            <Text style={styles.authCtaTitle}>Sign in to keep your stories synced</Text>
            <Text style={styles.authCtaBody}>Create an account to save playlists and favorites across devices.</Text>
            <View style={styles.authCtaActionRow}>
              <Pressable style={styles.authCtaPrimaryButton} onPress={navigateToAccountFlow}>
                <Text style={styles.authCtaPrimaryButtonLabel}>Sign In</Text>
              </Pressable>
              <Pressable style={styles.authCtaSecondaryButton} onPress={navigateToAccountFlow}>
                <Text style={styles.authCtaSecondaryButtonLabel}>Create Account</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        <View style={styles.createSection}>
          <Text style={styles.createTitle}>Turn Reddit into audio</Text>
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : undefined}
            keyboardVerticalOffset={insets.bottom + 92}
          >
            <View style={styles.inputContainer}>
              <TextInput
                placeholder="Reddit URL, /r/subreddit/s/id, or post ID"
                placeholderTextColor={palette.textMuted}
                style={styles.input}
                value={redditUrl}
                onChangeText={setRedditUrl}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                returnKeyType="go"
                blurOnSubmit={false}
                onSubmitEditing={() => void handleGeneratePress()}
              />
              <Pressable
                style={[styles.goButton, loading ? styles.goButtonDisabled : null]}
                onPress={() => void handleGeneratePress()}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color="#000000" size="small" />
                ) : (
                  <Text style={styles.goButtonText}>Go</Text>
                )}
              </Pressable>
            </View>
          </KeyboardAvoidingView>

          <Text style={styles.inputHint}>
            Works with full links, short `redd.it` links, `/r/.../s/...`, or just the post ID.
          </Text>

            <View style={styles.metaRow}>
              <Text style={styles.metaChip}>Voice {voicePreference}</Text>
              <Text style={styles.metaChip}>
                Chars {profile?.quota.remainingChars ?? 0}/{profile?.quota.totalBudgetChars ?? 20000} left
              </Text>
            </View>

          {statusMessage ? <Text style={styles.statusText}>{statusMessage}</Text> : null}
          {rewardMessage ? <Text style={styles.rewardSuccessText}>{rewardMessage}</Text> : null}
          {activeErrorMessage ? <Text style={styles.errorText}>{activeErrorMessage}</Text> : null}
          {showGenerationRewardCta ? (
            <View style={styles.rewardCtaContainer}>
              <Text style={styles.rewardCtaText}>
                {hasQuotaReachedError
                  ? `You are out of characters for now. Watch a video ad to unlock +${GENERATION_REWARD_FALLBACK_CHARS.toLocaleString()} characters.`
                  : `Only ${remainingGenerationChars.toLocaleString()} characters left. Watch a video ad to add +${GENERATION_REWARD_FALLBACK_CHARS.toLocaleString()} more.`}
              </Text>
              <Pressable
                style={[styles.rewardCtaButton, !canWatchRewardAd ? styles.rewardCtaButtonDisabled : null]}
                onPress={() => {
                  void handleWatchRewardAdForCharacters();
                }}
                disabled={!canWatchRewardAd}
              >
                {rewardLoading ? (
                  <ActivityIndicator size="small" color="#000000" />
                ) : (
                  <Text style={styles.rewardCtaButtonLabel}>
                    Watch video for +{GENERATION_REWARD_FALLBACK_CHARS.toLocaleString()} chars
                  </Text>
                )}
              </Pressable>
            </View>
          ) : null}
        </View>

        {clientToggles.hotStoriesEnabled ? renderHotStoriesSection() : null}

        {clientToggles.storyIntakeSearchEnabled ? (
          <View style={styles.searchSection}>
            <SectionHeader title="Search Stories" />
            <View style={styles.searchControls}>
              <TextInput
                style={styles.searchInput}
                placeholder="Search by story title"
                placeholderTextColor={palette.textMuted}
                value={searchFilters.query}
                onChangeText={(query) => {
                  setSearchFilters((current) => ({
                    ...current,
                    query,
                  }));
                }}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <TextInput
                style={styles.searchInput}
                placeholder="Optional subreddit (e.g. r/technology)"
                placeholderTextColor={palette.textMuted}
                value={searchFilters.subreddit}
                onChangeText={(subreddit) => {
                  setSearchFilters((current) => ({
                    ...current,
                    subreddit,
                  }));
                }}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <View style={styles.sortToggleRow}>
                <Pressable
                  style={[
                    styles.sortToggleButton,
                    searchFilters.sort === "best" ? styles.sortToggleButtonActive : null,
                  ]}
                  onPress={() => {
                    setSearchFilters((current) => ({
                      ...current,
                      sort: "best",
                    }));
                  }}
                >
                  <Text
                    style={[
                      styles.sortToggleLabel,
                      searchFilters.sort === "best" ? styles.sortToggleLabelActive : null,
                    ]}
                  >
                    Best
                  </Text>
                </Pressable>
                <Pressable
                  style={[
                    styles.sortToggleButton,
                    searchFilters.sort === "hot" ? styles.sortToggleButtonActive : null,
                  ]}
                  onPress={() => {
                    setSearchFilters((current) => ({
                      ...current,
                      sort: "hot",
                    }));
                  }}
                >
                  <Text
                    style={[
                      styles.sortToggleLabel,
                      searchFilters.sort === "hot" ? styles.sortToggleLabelActive : null,
                    ]}
                  >
                    Hot
                  </Text>
                </Pressable>
              </View>
            </View>

            <View style={styles.quotaStrip}>
              <View style={styles.quotaHeaderRow}>
                <Text style={styles.quotaTitle}>Search quota</Text>
                <Pressable
                  style={[
                    styles.quotaRefreshButton,
                    isRefreshingSearchQuota ? styles.quotaRefreshButtonDisabled : null,
                  ]}
                  onPress={handleRefreshSearchQuota}
                  disabled={isRefreshingSearchQuota}
                >
                  {isRefreshingSearchQuota ? (
                    <ActivityIndicator size="small" color={palette.accent} />
                  ) : (
                    <Text style={styles.quotaRefreshButtonLabel}>Refresh</Text>
                  )}
                </Pressable>
              </View>
              <Text style={styles.quotaBody}>
                {activeSearchQuota
                  ? `Remaining ${activeSearchQuota.remaining} / ${activeSearchQuota.dailyLimit} · resets ${toResetLabel(activeSearchQuota.resetAt)}`
                  : "Quota unavailable right now. Refresh quota and try again."}
              </Text>
              {searchQuotaErrorMessage ? <Text style={styles.quotaErrorText}>{searchQuotaErrorMessage}</Text> : null}
            </View>

            {searchState.loading ? (
              <View style={styles.loadingBlock}>
                <ActivityIndicator size="small" color={palette.accent} />
                <Text style={styles.blockHint}>Searching…</Text>
              </View>
            ) : null}

            {requiresMoreSearchInput ? (
              <Text style={styles.blockHint}>Type at least {SEARCH_MIN_QUERY_LENGTH} characters to search.</Text>
            ) : null}

            {searchErrorMessage ? <Text style={styles.errorText}>{searchErrorMessage}</Text> : null}
            {searchActionMessage ? <Text style={styles.searchActionText}>{searchActionMessage}</Text> : null}
            {searchErrorMessage && canRetrySearch ? (
              <Pressable style={styles.searchRetryButton} onPress={handleRetrySearch}>
                <Text style={styles.searchRetryButtonLabel}>Retry search</Text>
              </Pressable>
            ) : null}

            {!searchState.loading &&
            searchState.ready &&
            searchResults.length === 0 &&
            !searchErrorMessage &&
            !requiresMoreSearchInput ? (
              <Text style={styles.blockHint}>No stories matched this search yet.</Text>
            ) : null}

            {searchResults.map((candidate) => {
              const listenLabel = candidate.episode ? "Listen" : "Generate";
              return (
                <View key={`${candidate.redditUrl}-${candidate.sourcePostId ?? "no-id"}`} style={styles.searchResultCard}>
                  <View style={styles.searchResultText}>
                    <Text style={styles.searchResultTitle} numberOfLines={2}>
                      {candidate.title}
                    </Text>
                    <Text style={styles.searchResultMeta}>
                      {trimSubredditLabel(candidate.subreddit)} · {candidate.episode ? "Cached audio" : "No cache yet"}
                    </Text>
                  </View>
                  <Pressable
                    style={styles.searchResultAction}
                    onPress={() => {
                      void handleGenerateFromSearch(candidate);
                    }}
                  >
                    <Text style={styles.searchResultActionLabel}>{listenLabel}</Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
        ) : null}

        {currentEpisode ? (
          <View style={styles.nowPlayingCard}>
            <View style={styles.nowPlayingTextWrap}>
              <Text style={styles.nowPlayingLabel}>Now Playing</Text>
              <Text style={styles.nowPlayingTitle} numberOfLines={1}>
                {truncateTitle(currentEpisode.title)}
              </Text>
            </View>
            <View style={styles.nowPlayingActions}>
              <Pressable
                style={styles.nowPlayingButton}
                onPress={() => {
                  navigateWithLogging("/player", "home.now-playing.open");
                }}
              >
                <Text style={styles.nowPlayingButtonText}>Open</Text>
              </Pressable>
              <Pressable
                style={[styles.nowPlayingButton, isSaving ? styles.nowPlayingButtonDisabled : null]}
                onPress={() => {
                  if (isAnonymous) {
                    navigateToAccountFlow();
                    return;
                  }
                  void saveCurrentEpisode(currentEpisode.id);
                }}
                disabled={isSaving}
              >
                <Text style={styles.nowPlayingButtonText}>{isAnonymous ? "Sign in" : isSaving ? "Saving…" : "Save"}</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        <SectionHeader title="Recently Saved" />
        <View style={styles.block}>
          {libraryLoading ? (
            <View style={styles.loadingBlock}>
              <ActivityIndicator size="small" color={palette.accent} />
              <Text style={styles.blockHint}>Loading library…</Text>
            </View>
          ) : recentEpisodes.length === 0 ? (
            <Text style={styles.blockHint}>No saved stories yet.</Text>
          ) : (
            recentEpisodes.slice(0, 6).map((episode) => (
              <HomeTrackRow
                key={episode.id}
                episode={episode}
                onPlay={() => {
                  setCurrentEpisode(episode);
                  router.push("/player");
                }}
              />
            ))
          )}
        </View>

        <SectionHeader title="Featured from your library" />
        <ScrollView horizontal contentContainerStyle={styles.horizontalList} showsHorizontalScrollIndicator={false}>
          {featuredEpisodes.length === 0 ? (
            <Text style={styles.blockHint}>Generate and save an episode to build this section.</Text>
          ) : (
            featuredEpisodes.map((episode) => (
              <HomeAlbumCard
                key={episode.id}
                episode={episode}
                onPress={() => {
                  setCurrentEpisode(episode);
                  router.push("/player");
                }}
              />
            ))
          )}
        </ScrollView>

      </ScrollView>

      {loading && (
        <View style={styles.loadingOverlay}>
          <View style={styles.loadingCard}>
            <ActivityIndicator size="large" color={palette.accent} />
            <Text style={styles.loadingTitle}>Generating Audio</Text>
            <Text style={styles.loadingStatus}>{statusMessage}</Text>
          </View>
        </View>
      )}

      <MiniPlayer bottomInset={insets.bottom} />
    </View>
  );
}

interface HomeTrackRowProps {
  episode: Episode;
  onPlay: () => void;
}

function HomeTrackRow({ episode, onPlay }: HomeTrackRowProps) {
  const [iconUrl, setIconUrl] = useState<string | undefined>(undefined);

  useFocusEffect(
    useCallback(() => {
      let isMounted = true;
      void subredditIconService.getIconUrl(episode.subreddit).then((url) => {
        if (isMounted) {
          setIconUrl(url);
        }
      });
      return () => {
        isMounted = false;
      };
    }, [episode.subreddit])
  );

  return (
    <TrackRow
      title={truncateTitle(episode.title)}
      subtitle={trimSubredditLabel(episode.subreddit)}
      duration={toDurationLabel(episode.durationSeconds)}
      imageUrl={iconUrl}
      onPress={onPlay}
    />
  );
}

interface HomeAlbumCardProps {
  episode: Episode;
  onPress: () => void;
}

function HomeAlbumCard({ episode, onPress }: HomeAlbumCardProps) {
  const [iconUrl, setIconUrl] = useState<string | undefined>(undefined);

  useFocusEffect(
    useCallback(() => {
      let isMounted = true;
      void subredditIconService.getIconUrl(episode.subreddit).then((url) => {
        if (isMounted) {
          setIconUrl(url);
        }
      });
      return () => {
        isMounted = false;
      };
    }, [episode.subreddit])
  );

  return (
    <AlbumCard
      title={truncateTitle(episode.title)}
      subtitle={trimSubredditLabel(episode.subreddit)}
      imageUrl={iconUrl}
      onPress={onPress}
      size={136}
    />
  );
}

const createStyles = (palette: AppPalette) =>
  StyleSheet.create({
    screen: {
      backgroundColor: palette.background,
      flex: 1,
    },
    scrollContent: {
      paddingHorizontal: spacing.md,
    },
    header: {
      alignItems: "center",
      flexDirection: "row",
      justifyContent: "space-between",
      marginBottom: spacing.md,
    },
    greeting: {
      color: palette.textPrimary,
      fontSize: 28,
      fontWeight: "800",
      letterSpacing: -0.6,
    },
    subGreeting: {
      color: palette.textSecondary,
      fontSize: 13,
      marginTop: spacing.xxs,
    },
    authCtaSection: {
      backgroundColor: palette.surface,
      borderRadius: 14,
      marginBottom: spacing.md,
      padding: spacing.md,
    },
    authCtaTitle: {
      color: palette.textPrimary,
      fontSize: 16,
      fontWeight: "700",
    },
    authCtaBody: {
      color: palette.textSecondary,
      fontSize: 13,
      marginTop: spacing.xxs,
    },
    authCtaActionRow: {
      flexDirection: "row",
      gap: spacing.xs,
      marginTop: spacing.sm,
    },
    authCtaPrimaryButton: {
      alignItems: "center",
      backgroundColor: palette.accent,
      borderRadius: 10,
      flex: 1,
      justifyContent: "center",
      minHeight: 40,
      paddingHorizontal: spacing.sm,
    },
    authCtaPrimaryButtonLabel: {
      color: "#000000",
      fontSize: 13,
      fontWeight: "800",
    },
    authCtaSecondaryButton: {
      alignItems: "center",
      backgroundColor: palette.surfaceElevated,
      borderColor: palette.border,
      borderRadius: 10,
      borderWidth: 1,
      flex: 1,
      justifyContent: "center",
      minHeight: 40,
      paddingHorizontal: spacing.sm,
    },
    authCtaSecondaryButtonLabel: {
      color: palette.textPrimary,
      fontSize: 13,
      fontWeight: "700",
    },
    createSection: {
      backgroundColor: palette.surfaceElevated,
      borderRadius: 16,
      marginBottom: spacing.lg,
      padding: spacing.md,
    },
    createTitle: {
      color: palette.textPrimary,
      fontSize: 18,
      fontWeight: "700",
      marginBottom: spacing.sm,
    },
    inputContainer: {
      alignItems: "center",
      backgroundColor: palette.background,
      borderRadius: 12,
      flexDirection: "row",
      padding: spacing.xxs,
    },
    input: {
      color: palette.textPrimary,
      flex: 1,
      fontSize: 14,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.sm,
    },
    goButton: {
      alignItems: "center",
      backgroundColor: palette.accent,
      borderRadius: 10,
      height: 40,
      justifyContent: "center",
      width: 52,
    },
    goButtonDisabled: {
      opacity: 0.55,
    },
    goButtonText: {
      color: "#000000",
      fontSize: 13,
      fontWeight: "800",
      textTransform: "uppercase",
    },
    metaRow: {
      flexDirection: "row",
      gap: spacing.xs,
      marginTop: spacing.sm,
    },
    metaChip: {
      backgroundColor: palette.accentMuted,
      borderRadius: 999,
      color: palette.textPrimary,
      fontSize: 12,
      fontWeight: "700",
      overflow: "hidden",
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xxs,
    },
    statusText: {
      color: palette.textSecondary,
      fontSize: 12,
      marginTop: spacing.sm,
    },
    rewardSuccessText: {
      color: palette.success,
      fontSize: 12,
      marginTop: spacing.xs,
    },
    loadingOverlay: {
      ...StyleSheet.absoluteFillObject,
      alignItems: "center",
      backgroundColor: "rgba(0,0,0,0.5)",
      justifyContent: "center",
      zIndex: 1000,
    },
    loadingCard: {
      alignItems: "center",
      backgroundColor: palette.surface,
      borderRadius: 20,
      gap: spacing.md,
      padding: spacing.xl,
      shadowColor: "#000",
      shadowOffset: { height: 4, width: 0 },
      shadowOpacity: 0.3,
      shadowRadius: 8,
      width: "80%",
    },
    loadingTitle: {
      color: palette.textPrimary,
      fontSize: 18,
      fontWeight: "800",
      textAlign: "center",
    },
    loadingStatus: {
      color: palette.textSecondary,
      fontSize: 14,
      fontWeight: "500",
      textAlign: "center",
    },
    inputHint: {
      color: palette.textMuted,
      fontSize: 12,
      lineHeight: 18,
      marginTop: spacing.xs,
    },
    errorText: {
      color: palette.danger,
      fontSize: 12,
      marginTop: spacing.xs,
    },
    rewardCtaContainer: {
      backgroundColor: palette.accentMuted,
      borderColor: palette.accent,
      borderRadius: 12,
      borderWidth: 1,
      marginTop: spacing.sm,
      padding: spacing.sm,
    },
    rewardCtaText: {
      color: palette.textPrimary,
      fontSize: 12,
      lineHeight: 18,
    },
    rewardCtaButton: {
      alignItems: "center",
      backgroundColor: palette.accent,
      borderRadius: 10,
      justifyContent: "center",
      marginTop: spacing.sm,
      minHeight: 38,
      paddingHorizontal: spacing.sm,
    },
    rewardCtaButtonDisabled: {
      opacity: 0.65,
    },
    rewardCtaButtonLabel: {
      color: "#000000",
      fontSize: 12,
      fontWeight: "800",
      textAlign: "center",
      textTransform: "uppercase",
    },
    searchSection: {
      backgroundColor: palette.surface,
      borderRadius: 16,
      marginBottom: spacing.md,
      paddingBottom: spacing.sm,
      paddingTop: spacing.xs,
    },
    searchControls: {
      gap: spacing.sm,
      paddingHorizontal: spacing.md,
      paddingTop: spacing.xs,
    },
    searchInput: {
      backgroundColor: palette.surfaceElevated,
      borderColor: palette.border,
      borderRadius: 12,
      borderWidth: 1,
      color: palette.textPrimary,
      fontSize: 14,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.sm,
    },
    sortToggleRow: {
      flexDirection: "row",
      gap: spacing.xs,
    },
    sortToggleButton: {
      backgroundColor: palette.surfaceElevated,
      borderColor: palette.border,
      borderRadius: 999,
      borderWidth: 1,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
    },
    sortToggleButtonActive: {
      backgroundColor: palette.accentMuted,
      borderColor: palette.accent,
    },
    sortToggleLabel: {
      color: palette.textSecondary,
      fontSize: 13,
      fontWeight: "700",
      textTransform: "uppercase",
    },
    sortToggleLabelActive: {
      color: palette.textPrimary,
    },
    quotaStrip: {
      backgroundColor: palette.accentMuted,
      borderRadius: 12,
      marginHorizontal: spacing.md,
      marginTop: spacing.sm,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.sm,
    },
    quotaHeaderRow: {
      alignItems: "center",
      flexDirection: "row",
      justifyContent: "space-between",
    },
    quotaRefreshButton: {
      alignItems: "center",
      backgroundColor: palette.surface,
      borderColor: palette.border,
      borderRadius: 999,
      borderWidth: 1,
      justifyContent: "center",
      minHeight: 30,
      minWidth: 88,
      paddingHorizontal: spacing.sm,
    },
    quotaRefreshButtonDisabled: {
      opacity: 0.7,
    },
    quotaRefreshButtonLabel: {
      color: palette.textPrimary,
      fontSize: 11,
      fontWeight: "800",
      textTransform: "uppercase",
    },
    quotaTitle: {
      color: palette.textPrimary,
      fontSize: 12,
      fontWeight: "800",
      textTransform: "uppercase",
    },
    quotaBody: {
      color: palette.textSecondary,
      fontSize: 12,
      marginTop: spacing.xxs,
    },
    quotaErrorText: {
      color: palette.danger,
      fontSize: 12,
      marginTop: spacing.xxs,
    },
    searchActionText: {
      color: palette.textSecondary,
      fontSize: 12,
      marginTop: spacing.xxs,
      paddingHorizontal: spacing.md,
    },
    searchRetryButton: {
      alignItems: "center",
      alignSelf: "flex-start",
      backgroundColor: palette.surfaceElevated,
      borderColor: palette.border,
      borderRadius: 10,
      borderWidth: 1,
      marginTop: spacing.xs,
      marginLeft: spacing.md,
      minHeight: 36,
      paddingHorizontal: spacing.sm,
      justifyContent: "center",
    },
    searchRetryButtonLabel: {
      color: palette.textPrimary,
      fontSize: 12,
      fontWeight: "700",
      textTransform: "uppercase",
    },
    searchResultCard: {
      alignItems: "center",
      borderColor: palette.border,
      borderTopWidth: 1,
      flexDirection: "row",
      gap: spacing.sm,
      marginTop: spacing.xs,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    searchResultText: {
      flex: 1,
      gap: spacing.xxs,
    },
    searchResultTitle: {
      color: palette.textPrimary,
      fontSize: 14,
      fontWeight: "700",
    },
    searchResultMeta: {
      color: palette.textSecondary,
      fontSize: 12,
    },
    searchResultAction: {
      alignItems: "center",
      backgroundColor: palette.accent,
      borderRadius: 10,
      justifyContent: "center",
      minHeight: 36,
      minWidth: 84,
      paddingHorizontal: spacing.sm,
    },
    searchResultActionLabel: {
      color: "#000000",
      fontSize: 12,
      fontWeight: "800",
      textTransform: "uppercase",
    },
    nowPlayingCard: {
      alignItems: "center",
      backgroundColor: palette.surface,
      borderRadius: 14,
      flexDirection: "row",
      justifyContent: "space-between",
      marginBottom: spacing.md,
      padding: spacing.md,
    },
    nowPlayingTextWrap: {
      flex: 1,
      paddingRight: spacing.sm,
    },
    nowPlayingLabel: {
      color: palette.textMuted,
      fontSize: 11,
      fontWeight: "700",
      marginBottom: spacing.xxs,
      textTransform: "uppercase",
    },
    nowPlayingTitle: {
      color: palette.textPrimary,
      fontSize: 15,
      fontWeight: "700",
    },
    nowPlayingActions: {
      flexDirection: "row",
      gap: spacing.xs,
    },
    nowPlayingButton: {
      alignItems: "center",
      backgroundColor: palette.accent,
      borderRadius: 10,
      justifyContent: "center",
      minHeight: 36,
      minWidth: 62,
      paddingHorizontal: spacing.sm,
    },
    nowPlayingButtonDisabled: {
      opacity: 0.6,
    },
    nowPlayingButtonText: {
      color: "#000000",
      fontSize: 12,
      fontWeight: "800",
      textTransform: "uppercase",
    },
    block: {
      backgroundColor: palette.surface,
      borderRadius: 12,
      marginBottom: spacing.sm,
      overflow: "hidden",
      paddingVertical: spacing.xs,
    },
    blockHint: {
      color: palette.textSecondary,
      fontSize: 14,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
    },
    horizontalList: {
      alignItems: "center",
      minHeight: 164,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
    },
    loadingBlock: {
      alignItems: "center",
      flexDirection: "row",
      gap: spacing.sm,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
    },
  });
