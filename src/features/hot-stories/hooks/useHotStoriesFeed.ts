import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { audioService, subredditIconService } from "@/src/services";
import { HOT_STORIES_AUTO_REFETCH_COOLDOWN_MS, shouldSkipHotStoriesAutoRefetch } from "@/src/features/hot-stories/refresh";
import type { HotStoriesRequest, HotStoriesResponse, HotStoryItem, ProblemDetails, ToggleEpisodeLikeResponse } from "@/src/types";
import { coerceSubredditLabel } from "@/src/utils/reddit-normalization";
export { deriveHotStoriesFacetOptions, filterHotStoryCards } from "@/src/features/hot-stories/filters";
export type {
  HotStoriesAgeFilter,
  HotStoriesFacetOptions,
  HotStoriesFilterState,
  HotStoriesSortMode,
} from "@/src/features/hot-stories/filters";
export { HOT_STORIES_AUTO_REFETCH_COOLDOWN_MS, shouldSkipHotStoriesAutoRefetch } from "@/src/features/hot-stories/refresh";

export type HotStoriesFetchReason = "mount" | "focus" | "retry" | "manual";
export type HotStoriesLoadState = "idle" | "loading" | "success" | "empty" | "error";

export interface HotStoryCardModel {
  key: string;
  rank: number;
  title: string;
  subreddit: string;
  reason: string;
  cacheHitCount: number;
  likeCount: number;
  playCount: number;
  likedByMe: boolean;
  trendScore: number;
  ageHours: number | null;
  createdAt: string;
  durationSeconds: number | null;
  voiceId: string | null;
  audioMimeType: string | null;
  redditUrlHash: string | null;
  episodeId: string | null;
  redditUrl: string | null;
  sourceAuthor: string | null;
  sourcePostId: string | null;
  iconUrl: string | null;
  audioUrl: string | null | undefined;
  generationMode: "narration" | "podcast";
  podcastHostVoiceId: string | null;
  podcastGuestVoiceId: string | null;
}

interface HotStoriesInternalState {
  status: HotStoriesLoadState;
  feed: HotStoriesResponse | null;
  cards: HotStoryCardModel[];
  error: ProblemDetails | null;
  lastSuccessfulFetchAt: string | null;
  isFetching: boolean;
}

export interface UseHotStoriesFeedResult {
  status: HotStoriesLoadState;
  feed: HotStoriesResponse | null;
  cards: HotStoryCardModel[];
  error: ProblemDetails | null;
  errorMessage: string | null;
  isFetching: boolean;
  hasPicks: boolean;
  lastSuccessfulFetchAt: string | null;
  refetch: (reason?: HotStoriesFetchReason, request?: HotStoriesRequest) => Promise<void>;
  retry: () => Promise<void>;
  toggleLike: (episodeId: string) => Promise<ToggleEpisodeLikeResponse | null>;
}

interface HotStoriesCacheEntry {
  requestKey: string;
  cachedAtMs: number;
  feed: HotStoriesResponse;
  cards: HotStoryCardModel[];
  lastSuccessfulFetchAt: string;
}

const HOT_STORIES_CACHE_TTL_MS = 30 * 60 * 1000;
const hotStoriesCache = new Map<string, HotStoriesCacheEntry>();

function normalizeSubreddit(value: string): string {
  return coerceSubredditLabel(value);
}

function normalizeRequest(request?: HotStoriesRequest): {
  sort: NonNullable<HotStoriesRequest["sort"]>;
  window: NonNullable<HotStoriesRequest["window"]>;
  limit?: number;
} {
  const limit = request?.limit;
  return {
    sort: request?.sort ?? "popular",
    window: request?.window ?? "all",
    ...(typeof limit === "number" ? { limit } : {}),
  };
}

function toRequestKey(request?: HotStoriesRequest): string {
  const normalized = normalizeRequest(request);
  const limitSegment = typeof normalized.limit === "number" ? normalized.limit.toString() : "default";
  return `${normalized.sort}:${normalized.window}:${limitSegment}`;
}

function readFreshCacheEntry(request?: HotStoriesRequest, nowMs = Date.now()): HotStoriesCacheEntry | null {
  const requestKey = toRequestKey(request);
  const cached = hotStoriesCache.get(requestKey);
  if (!cached) {
    return null;
  }

  if (nowMs - cached.cachedAtMs >= HOT_STORIES_CACHE_TTL_MS) {
    hotStoriesCache.delete(requestKey);
    return null;
  }

  return cached;
}

function writeCacheEntry(request: HotStoriesRequest | undefined, payload: {
  feed: HotStoriesResponse;
  cards: HotStoryCardModel[];
  lastSuccessfulFetchAt: string;
}, nowMs = Date.now()): void {
  const requestKey = toRequestKey(request);
  hotStoriesCache.set(requestKey, {
    requestKey,
    cachedAtMs: nowMs,
    feed: payload.feed,
    cards: payload.cards,
    lastSuccessfulFetchAt: payload.lastSuccessfulFetchAt,
  });
}

function dedupeHotStoryItems(picks: readonly HotStoryItem[]): HotStoryItem[] {
  const byRank = [...picks].sort((left, right) => left.rank - right.rank);
  const unique: HotStoryItem[] = [];
  const seenRank = new Set<number>();
  const seenIdentity = new Set<string>();

  for (const pick of byRank) {
    const identity = `${pick.episodeId ?? pick.redditUrl ?? ""}|${pick.title.trim().toLowerCase()}|${pick.subreddit
      .trim()
      .toLowerCase()}`;

    if (seenRank.has(pick.rank) || seenIdentity.has(identity)) {
      continue;
    }

    seenRank.add(pick.rank);
    seenIdentity.add(identity);
    unique.push({
      ...pick,
      subreddit: normalizeSubreddit(pick.subreddit),
    });
  }

  return unique;
}

function mapHotStoryCards(
  picks: readonly HotStoryItem[],
  iconMap: ReadonlyMap<string, string>
): HotStoryCardModel[] {
  return picks.map((pick) => {
    const normalizedSubreddit = normalizeSubreddit(pick.subreddit);
    const fallbackIdentity =
      pick.episodeId ??
      pick.redditUrl ??
      `${normalizedSubreddit.toLowerCase()}-${pick.title.trim().toLowerCase()}`;

    return {
      key: `${pick.rank}-${fallbackIdentity}`,
      rank: pick.rank,
      title: pick.title,
      subreddit: normalizedSubreddit,
      reason: pick.reason,
      cacheHitCount: pick.cacheHitCount,
      likeCount: pick.likeCount,
      playCount: pick.playCount,
      likedByMe: pick.likedByMe,
      trendScore: pick.trendScore,
      ageHours: pick.ageHours,
      createdAt: pick.createdAt,
      durationSeconds: pick.durationSeconds,
      voiceId: pick.voiceId,
      audioMimeType: pick.audioMimeType,
      redditUrlHash: pick.redditUrlHash,
      episodeId: pick.episodeId,
      redditUrl: pick.redditUrl,
      sourceAuthor: pick.sourceAuthor,
      sourcePostId: pick.sourcePostId,
      iconUrl: iconMap.get(normalizedSubreddit.toLowerCase()) ?? null,
      audioUrl: pick.audioUrl,
      generationMode: pick.generationMode,
      podcastHostVoiceId: pick.podcastHostVoiceId,
      podcastGuestVoiceId: pick.podcastGuestVoiceId,
    };
  });
}

function resolveErrorMessage(problem: ProblemDetails | null): string | null {
  if (!problem) {
    return null;
  }

  if (problem.status === 429 && typeof problem.retryAfterSeconds === "number") {
    return `${problem.detail ?? problem.title} Retry in ${problem.retryAfterSeconds}s.`;
  }

  return problem.detail ?? problem.title;
}

export function useHotStoriesFeed(): UseHotStoriesFeedResult {
  const initialCacheEntry = readFreshCacheEntry(undefined);
  const [state, setState] = useState<HotStoriesInternalState>({
    status: initialCacheEntry ? (initialCacheEntry.cards.length > 0 ? "success" : "empty") : "idle",
    feed: initialCacheEntry?.feed ?? null,
    cards: initialCacheEntry?.cards ?? [],
    error: null,
    lastSuccessfulFetchAt: initialCacheEntry?.lastSuccessfulFetchAt ?? null,
    isFetching: false,
  });

  const isMountedRef = useRef(true);
  const inFlightRef = useRef<Promise<void> | null>(null);
  const requestSequenceRef = useRef(0);
  const activeRequestRef = useRef<HotStoriesRequest | undefined>(undefined);

  useEffect(() => {
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const refetch = useCallback(
    async (reason: HotStoriesFetchReason = "manual", request?: HotStoriesRequest) => {
      if (request) {
        activeRequestRef.current = request;
      }

      const resolvedRequest = request ?? activeRequestRef.current;
      const nowMs = Date.now();
      const isAutoReason = reason === "mount" || reason === "focus";
      if (isAutoReason && shouldSkipHotStoriesAutoRefetch(state.lastSuccessfulFetchAt, nowMs)) {
        return;
      }

      const cachedEntry = readFreshCacheEntry(resolvedRequest, nowMs);
      if (cachedEntry && reason !== "retry") {
        if (isMountedRef.current) {
          setState({
            status: cachedEntry.cards.length > 0 ? "success" : "empty",
            feed: cachedEntry.feed,
            cards: cachedEntry.cards,
            error: null,
            lastSuccessfulFetchAt: cachedEntry.lastSuccessfulFetchAt,
            isFetching: false,
          });
        }
        return;
      }

      if (inFlightRef.current) {
        await inFlightRef.current;
        return;
      }

      const requestSequence = requestSequenceRef.current + 1;
      requestSequenceRef.current = requestSequence;

      const fetchPromise = (async () => {
        if (isMountedRef.current) {
          setState((current) => ({
            ...current,
            status: current.cards.length > 0 ? "success" : "loading",
            error: null,
            isFetching: true,
          }));
        }

        const result = await audioService.getHotStories(resolvedRequest);
        if (!isMountedRef.current || requestSequence !== requestSequenceRef.current) {
          return;
        }

        if (result.error) {
          setState((current) => ({
            ...current,
            status: current.cards.length > 0 ? "success" : "error",
            error: result.error,
            isFetching: false,
          }));
          return;
        }

        const dedupedPicks = dedupeHotStoryItems(result.data.picks);
        const uniqueSubreddits = [...new Set(dedupedPicks.map((pick) => normalizeSubreddit(pick.subreddit).toLowerCase()))];

        const iconPairs = await Promise.all(
          uniqueSubreddits.map(
            async (subreddit) => [subreddit, await subredditIconService.getIconUrl(subreddit)] as const
          )
        );

        if (!isMountedRef.current || requestSequence !== requestSequenceRef.current) {
          return;
        }

        const iconMap = new Map<string, string>(iconPairs);
        const normalizedFeed: HotStoriesResponse = {
          fetchedAt: result.data.fetchedAt,
          totalStories: dedupedPicks.length,
          picks: dedupedPicks,
        };

        const lastSuccessfulFetchAt = new Date().toISOString();
        const nextState: HotStoriesInternalState = {
          status: dedupedPicks.length > 0 ? "success" : "empty",
          feed: normalizedFeed,
          cards: mapHotStoryCards(dedupedPicks, iconMap),
          error: null,
          lastSuccessfulFetchAt,
          isFetching: false,
        };

        writeCacheEntry(resolvedRequest, {
          feed: nextState.feed ?? normalizedFeed,
          cards: nextState.cards,
          lastSuccessfulFetchAt,
        });

        setState(nextState);
      })();

      inFlightRef.current = fetchPromise;
      try {
        await fetchPromise;
      } finally {
        if (inFlightRef.current === fetchPromise) {
          inFlightRef.current = null;
        }
      }
    },
    [state.lastSuccessfulFetchAt]
  );

  const retry = useCallback(async () => {
    await refetch("retry");
  }, [refetch]);

  const toggleLike = useCallback(async (episodeId: string): Promise<ToggleEpisodeLikeResponse | null> => {
    const result = await audioService.toggleEpisodeLike({ episodeId });
    if (result.error) {
      setState((current) => ({
        ...current,
        error: result.error,
      }));
      return null;
    }

    setState((current) => {
      const nextCards = current.cards.map((card) =>
        card.episodeId === result.data.episodeId
          ? {
              ...card,
              likedByMe: result.data.liked,
              likeCount: result.data.likeCount,
            }
          : card
      );

      if (current.feed) {
        writeCacheEntry(activeRequestRef.current, {
          feed: {
            ...current.feed,
            picks: current.feed.picks.map((pick) =>
              pick.episodeId === result.data.episodeId
                ? {
                    ...pick,
                    likedByMe: result.data.liked,
                    likeCount: result.data.likeCount,
                  }
                : pick
            ),
          },
          cards: nextCards,
          lastSuccessfulFetchAt: current.lastSuccessfulFetchAt ?? new Date().toISOString(),
        });
      }

      return {
        ...current,
        cards: nextCards,
      };
    });
    return result.data;
  }, []);

  return useMemo(
    () => ({
      status: state.status,
      feed: state.feed,
      cards: state.cards,
      error: state.error,
      errorMessage: resolveErrorMessage(state.error),
      isFetching: state.isFetching,
      hasPicks: state.cards.length > 0,
      lastSuccessfulFetchAt: state.lastSuccessfulFetchAt,
      refetch,
      retry,
      toggleLike,
    }),
    [refetch, retry, state.cards, state.error, state.feed, state.isFetching, state.lastSuccessfulFetchAt, state.status, toggleLike]
  );
}

