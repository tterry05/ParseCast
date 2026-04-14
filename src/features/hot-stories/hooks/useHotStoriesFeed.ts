import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { audioService, hasActiveSupabaseSession, subredditIconService } from "@/src/services";
import { HOT_STORIES_AUTO_REFETCH_COOLDOWN_MS, shouldSkipHotStoriesAutoRefetch } from "@/src/features/hot-stories/refresh";
import { useAppStore, useUserStore } from "@/src/store";
import type { HotStoriesRequest, HotStoriesResponse, HotStoryItem, ProblemDetails, ToggleEpisodeLikeResponse, VoiceId } from "@/src/types";
import { coerceSubredditLabel } from "@/src/utils/reddit-normalization";
import { createClientLogger } from "@/src/utils/client-logger";
export { deriveHotStoriesFacetOptions, filterHotStoryCards } from "@/src/features/hot-stories/filters";
export type {
  HotStoriesAgeFilter,
  HotStoriesFacetOptions,
  HotStoriesFilterState,
  HotStoriesSortMode,
  HotStoriesGenerationModeFilter,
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
  voiceId: VoiceId | null;
  audioMimeType: string | null;
  redditUrlHash: string | null;
  episodeId: string | null;
  redditUrl: string | null;
  sourceAuthor: string | null;
  sourcePostId: string | null;
  containsSwearing: boolean;
  iconUrl: string | null;
  audioUrl: string | null | undefined;
  generationMode: "narration" | "podcast";
  podcastHostVoiceId: VoiceId | null;
  podcastGuestVoiceId: VoiceId | null;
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
const HOT_STORIES_AUTH_WAIT_BASE_DELAY_MS = 40;
const HOT_STORIES_AUTH_WAIT_JITTER_MS = 80;
const HOT_STORIES_AUTH_WAIT_TIMEOUT_MS = 5000;
const HOT_STORIES_AUTH_RETRY_ATTEMPTS = 1;
const hotStoriesCache = new Map<string, HotStoriesCacheEntry>();
const hotStoriesLogger = createClientLogger("hot-stories-feed");

interface LikeStateSnapshot {
  likedByMe: boolean;
  likeCount: number;
}

function normalizeSubreddit(value: string): string {
  return coerceSubredditLabel(value);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function createAuthWaitDelayMs(): number {
  return HOT_STORIES_AUTH_WAIT_BASE_DELAY_MS + Math.floor(Math.random() * HOT_STORIES_AUTH_WAIT_JITTER_MS);
}

function isJwtValidationError(problem: ProblemDetails | null): boolean {
  if (!problem || problem.status !== 401) {
    return false;
  }

  const normalized = `${problem.title} ${problem.detail}`.trim().toLowerCase();
  return normalized.includes("jwt validation failed") || normalized.includes("missing authorization header");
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
      containsSwearing: Boolean(pick.containsSwearing),
      iconUrl: iconMap.get(normalizedSubreddit.toLowerCase()) ?? null,
      audioUrl: pick.audioUrl,
      generationMode: pick.generationMode,
      podcastHostVoiceId: pick.podcastHostVoiceId,
      podcastGuestVoiceId: pick.podcastGuestVoiceId,
    };
  });
}

function readCachedSubredditIconUrl(subreddit: string): string | null {
  return subredditIconService.getCachedIconUrl(subreddit);
}

function applyLikeState(
  current: HotStoriesInternalState,
  episodeId: string,
  snapshot: LikeStateSnapshot
): { changed: boolean; cards: HotStoryCardModel[]; feed: HotStoriesResponse | null } {
  let cardsChanged = false;
  const nextCards = current.cards.map((card) => {
    if (card.episodeId !== episodeId) {
      return card;
    }

    cardsChanged = true;
    return {
      ...card,
      likedByMe: snapshot.likedByMe,
      likeCount: snapshot.likeCount,
    };
  });

  if (!current.feed) {
    return {
      changed: cardsChanged,
      cards: cardsChanged ? nextCards : current.cards,
      feed: null,
    };
  }

  let feedChanged = false;
  const nextFeed: HotStoriesResponse = {
    ...current.feed,
    picks: current.feed.picks.map((pick) => {
      if (pick.episodeId !== episodeId) {
        return pick;
      }

      feedChanged = true;
      return {
        ...pick,
        likedByMe: snapshot.likedByMe,
        likeCount: snapshot.likeCount,
      };
    }),
  };

  return {
    changed: cardsChanged || feedChanged,
    cards: cardsChanged ? nextCards : current.cards,
    feed: feedChanged ? nextFeed : current.feed,
  };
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
  const bootstrapStatus = useAppStore((state) => state.bootstrapStatus);
  const isAnonymous = useUserStore((state) => state.isAnonymous);
  const [state, setState] = useState<HotStoriesInternalState>({
    status: initialCacheEntry ? (initialCacheEntry.cards.length > 0 ? "success" : "empty") : "idle",
    feed: initialCacheEntry?.feed ?? null,
    cards: initialCacheEntry?.cards ?? [],
    error: null,
    lastSuccessfulFetchAt: initialCacheEntry?.lastSuccessfulFetchAt ?? null,
    isFetching: false,
  });

  const isMountedRef = useRef(true);
  const inFlightByRequestKeyRef = useRef(new Map<string, Promise<void>>());
  const requestSequenceRef = useRef(0);
  const activeRequestRef = useRef<HotStoriesRequest | undefined>(undefined);
  const bootstrapSkipWarningKeyRef = useRef<string | null>(null);

  const waitForBootstrapReady = useCallback(async (): Promise<boolean> => {
    const startedAt = Date.now();
    while (Date.now() - startedAt < HOT_STORIES_AUTH_WAIT_TIMEOUT_MS) {
      const currentBootstrapStatus = useAppStore.getState().bootstrapStatus;
      if (currentBootstrapStatus === "ready") {
        return true;
      }
      if (currentBootstrapStatus === "error") {
        return false;
      }
      await delay(createAuthWaitDelayMs());
    }

    return useAppStore.getState().bootstrapStatus === "ready";
  }, []);

  const waitForAuthSessionReady = useCallback(async (): Promise<boolean> => {
    const startedAt = Date.now();
    while (Date.now() - startedAt < HOT_STORIES_AUTH_WAIT_TIMEOUT_MS) {
      const currentBootstrapStatus = useAppStore.getState().bootstrapStatus;
      if (currentBootstrapStatus === "error") {
        return false;
      }

      try {
        const hasSession = await hasActiveSupabaseSession();
        if (hasSession) {
          return true;
        }
      } catch {
        // Continue polling within timeout to avoid surfacing transient auth state races.
      }

      await delay(createAuthWaitDelayMs());
    }

    try {
      return await hasActiveSupabaseSession();
    } catch {
      return false;
    }
  }, []);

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
      const requestKey = toRequestKey(resolvedRequest);
      const nowMs = Date.now();
      const isAutoReason = reason === "mount" || reason === "focus";
      const cachedEntry = readFreshCacheEntry(resolvedRequest, nowMs);
      if (cachedEntry && reason !== "retry") {
        hotStoriesLogger.debug("hot-stories.fetch.cache-hit", {
          reason,
          requestKey,
          cachedAgeMs: Math.max(nowMs - cachedEntry.cachedAtMs, 0),
        });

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

      if (isAutoReason && bootstrapStatus !== "ready") {
        const readyForFetch = await waitForBootstrapReady();
        if (!readyForFetch) {
          const currentBootstrapStatus = useAppStore.getState().bootstrapStatus;
          const warningKey = `${requestKey}:${currentBootstrapStatus}`;
          if (bootstrapSkipWarningKeyRef.current !== warningKey) {
            bootstrapSkipWarningKeyRef.current = warningKey;
            hotStoriesLogger.debug("hot-stories.fetch.skipped.bootstrap-not-ready", {
              reason,
              requestKey,
              bootstrapStatus: currentBootstrapStatus,
            });
          }
          return;
        }
        bootstrapSkipWarningKeyRef.current = null;
      }
      if (isAutoReason && shouldSkipHotStoriesAutoRefetch(state.lastSuccessfulFetchAt, nowMs)) {
        hotStoriesLogger.debug("hot-stories.fetch.skipped.cooldown", {
          reason,
          requestKey,
          lastSuccessfulFetchAt: state.lastSuccessfulFetchAt,
          cooldownMs: HOT_STORIES_AUTO_REFETCH_COOLDOWN_MS,
        });
        return;
      }
      if (isAutoReason) {
        const authSessionReady = await waitForAuthSessionReady();
        if (!authSessionReady) {
          hotStoriesLogger.debug("hot-stories.fetch.auth-session-delay", {
            reason,
            requestKey,
          });
          await delay(createAuthWaitDelayMs());
        }
      }

      const inFlightForRequest = inFlightByRequestKeyRef.current.get(requestKey);
      if (inFlightForRequest) {
        hotStoriesLogger.debug("hot-stories.fetch.join-inflight", {
          reason,
          requestKey,
        });
        await inFlightForRequest;
        return;
      }

      hotStoriesLogger.debug("hot-stories.fetch.start", {
        reason,
        requestKey,
        isAutoReason,
        bootstrapStatus: useAppStore.getState().bootstrapStatus,
      });

      const requestSequence = requestSequenceRef.current + 1;
      requestSequenceRef.current = requestSequence;
      const fetchStartedAtMs = Date.now();

      const fetchPromise = (async () => {
        if (isMountedRef.current) {
          setState((current) => ({
            ...current,
            status: current.cards.length > 0 ? "success" : "loading",
            error: null,
            isFetching: true,
          }));
        }

        let result = await audioService.getHotStories(resolvedRequest);
        if (isAutoReason) {
          let retryCount = 0;
          while (retryCount < HOT_STORIES_AUTH_RETRY_ATTEMPTS && isJwtValidationError(result.error)) {
            retryCount += 1;
            await delay(createAuthWaitDelayMs());
            await waitForAuthSessionReady();
            if (!isMountedRef.current || requestSequence !== requestSequenceRef.current) {
              return;
            }
            result = await audioService.getHotStories(resolvedRequest);
          }
        }
        if (!isMountedRef.current || requestSequence !== requestSequenceRef.current) {
          hotStoriesLogger.debug("hot-stories.fetch.discarded.stale-result", {
            reason,
            requestKey,
          });
          return;
        }

        if (result.error) {
          hotStoriesLogger.warn("hot-stories.fetch.failed", {
            reason,
            requestKey,
            elapsedMs: Date.now() - fetchStartedAtMs,
            status: result.error.status,
            title: result.error.title,
          });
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
        const cachedIconMap = new Map<string, string>();
        const missingSubreddits: string[] = [];
        for (const subreddit of uniqueSubreddits) {
          const cachedIconUrl = readCachedSubredditIconUrl(subreddit);
          if (cachedIconUrl) {
            cachedIconMap.set(subreddit, cachedIconUrl);
            continue;
          }
          missingSubreddits.push(subreddit);
        }

        const normalizedFeed: HotStoriesResponse = {
          fetchedAt: result.data.fetchedAt,
          totalStories: dedupedPicks.length,
          picks: dedupedPicks,
        };

        const lastSuccessfulFetchAt = new Date().toISOString();
        const nextState: HotStoriesInternalState = {
          status: dedupedPicks.length > 0 ? "success" : "empty",
          feed: normalizedFeed,
          cards: mapHotStoryCards(dedupedPicks, cachedIconMap),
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

        hotStoriesLogger.info("hot-stories.fetch.success", {
          reason,
          requestKey,
          elapsedMs: Date.now() - fetchStartedAtMs,
          picksCount: dedupedPicks.length,
          swearingPicksCount: dedupedPicks.filter((pick) => Boolean(pick.containsSwearing)).length,
          uniqueSubredditsCount: uniqueSubreddits.length,
          cachedIconCount: cachedIconMap.size,
          missingIconCount: missingSubreddits.length,
        });

        if (missingSubreddits.length === 0) {
          return;
        }

        hotStoriesLogger.debug("hot-stories.icons.hydration.start", {
          reason,
          requestKey,
          missingIconCount: missingSubreddits.length,
        });

        void Promise.all(
          missingSubreddits.map(
            async (subreddit) => [subreddit, await subredditIconService.getIconUrl(subreddit)] as const
          )
        )
          .then((iconPairs) => {
            if (!isMountedRef.current || requestSequence !== requestSequenceRef.current) {
              return;
            }

            const hydratedIconMap = new Map<string, string>(cachedIconMap);
            let hydratedCount = 0;
            for (const [subreddit, iconUrl] of iconPairs) {
              if (hydratedIconMap.get(subreddit) === iconUrl) {
                continue;
              }
              hydratedIconMap.set(subreddit, iconUrl);
              hydratedCount += 1;
            }

            if (hydratedCount === 0) {
              return;
            }

            setState((current) => {
              if (current.lastSuccessfulFetchAt !== lastSuccessfulFetchAt) {
                return current;
              }

              let cardsChanged = false;
              const hydratedCards = current.cards.map((card) => {
                const normalizedSubreddit = normalizeSubreddit(card.subreddit).toLowerCase();
                const iconUrl = hydratedIconMap.get(normalizedSubreddit) ?? null;
                if (card.iconUrl === iconUrl) {
                  return card;
                }

                cardsChanged = true;
                return {
                  ...card,
                  iconUrl,
                };
              });

              if (!cardsChanged) {
                return current;
              }

              writeCacheEntry(resolvedRequest, {
                feed: current.feed ?? normalizedFeed,
                cards: hydratedCards,
                lastSuccessfulFetchAt: current.lastSuccessfulFetchAt ?? lastSuccessfulFetchAt,
              });

              return {
                ...current,
                cards: hydratedCards,
              };
            });

            hotStoriesLogger.debug("hot-stories.icons.hydration.success", {
              reason,
              requestKey,
              hydratedCount,
            });
          })
          .catch((error: unknown) => {
            hotStoriesLogger.warn("hot-stories.icons.hydration.failed", {
              reason,
              requestKey,
              errorMessage: error instanceof Error ? error.message : "Unknown icon hydration failure",
            });
          });
      })();

      inFlightByRequestKeyRef.current.set(requestKey, fetchPromise);
      try {
        await fetchPromise;
      } finally {
        if (inFlightByRequestKeyRef.current.get(requestKey) === fetchPromise) {
          inFlightByRequestKeyRef.current.delete(requestKey);
        }
      }
    },
    [bootstrapStatus, state.lastSuccessfulFetchAt, waitForAuthSessionReady, waitForBootstrapReady]
  );

  const retry = useCallback(async () => {
    await refetch("retry");
  }, [refetch]);

  const toggleLike = useCallback(
    async (episodeId: string): Promise<ToggleEpisodeLikeResponse | null> => {
      if (isAnonymous) {
        return null;
      }

      const previousCard = state.cards.find((card) => card.episodeId === episodeId) ?? null;
      const previousSnapshot: LikeStateSnapshot | null = previousCard
        ? {
            likedByMe: previousCard.likedByMe,
            likeCount: previousCard.likeCount,
          }
        : null;

      if (previousSnapshot) {
        const optimisticSnapshot: LikeStateSnapshot = {
          likedByMe: !previousSnapshot.likedByMe,
          likeCount: Math.max(0, previousSnapshot.likeCount + (previousSnapshot.likedByMe ? -1 : 1)),
        };

        setState((current) => {
          const next = applyLikeState(current, episodeId, optimisticSnapshot);
          if (next.changed && next.feed) {
            writeCacheEntry(activeRequestRef.current, {
              feed: next.feed,
              cards: next.cards,
              lastSuccessfulFetchAt: current.lastSuccessfulFetchAt ?? new Date().toISOString(),
            });
          }

          return {
            ...current,
            cards: next.cards,
            feed: next.feed,
            error: null,
          };
        });
      }

      const result = await audioService.toggleEpisodeLike({ episodeId });
      if (result.error) {
        setState((current) => {
          if (!previousSnapshot) {
            return {
              ...current,
              error: result.error,
            };
          }

          const reverted = applyLikeState(current, episodeId, previousSnapshot);
          if (reverted.changed && reverted.feed) {
            writeCacheEntry(activeRequestRef.current, {
              feed: reverted.feed,
              cards: reverted.cards,
              lastSuccessfulFetchAt: current.lastSuccessfulFetchAt ?? new Date().toISOString(),
            });
          }

          return {
            ...current,
            cards: reverted.cards,
            feed: reverted.feed,
            error: result.error,
          };
        });
        return null;
      }

      setState((current) => {
        const next = applyLikeState(current, result.data.episodeId, {
          likedByMe: result.data.liked,
          likeCount: result.data.likeCount,
        });

        if (next.changed && next.feed) {
          writeCacheEntry(activeRequestRef.current, {
            feed: next.feed,
            cards: next.cards,
            lastSuccessfulFetchAt: current.lastSuccessfulFetchAt ?? new Date().toISOString(),
          });
        }

        return {
          ...current,
          cards: next.cards,
          feed: next.feed,
          error: null,
        };
      });
      return result.data;
    },
    [isAnonymous, state.cards]
  );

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

