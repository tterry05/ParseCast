import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { audioService, subredditIconService } from "@/src/services";
import { HOT_STORIES_AUTO_REFETCH_COOLDOWN_MS, shouldSkipHotStoriesAutoRefetch } from "@/src/features/hot-stories/refresh";
import type { HotStoriesResponse, HotStoryItem, ProblemDetails } from "@/src/types";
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
  refetch: (reason?: HotStoriesFetchReason) => Promise<void>;
  retry: () => Promise<void>;
}

function normalizeSubreddit(value: string): string {
  return coerceSubredditLabel(value);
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
  const [state, setState] = useState<HotStoriesInternalState>({
    status: "idle",
    feed: null,
    cards: [],
    error: null,
    lastSuccessfulFetchAt: null,
    isFetching: false,
  });

  const isMountedRef = useRef(true);
  const inFlightRef = useRef<Promise<void> | null>(null);
  const requestSequenceRef = useRef(0);

  useEffect(() => {
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const refetch = useCallback(
    async (reason: HotStoriesFetchReason = "manual") => {
      const nowMs = Date.now();
      const isAutoReason = reason === "mount" || reason === "focus";
      if (isAutoReason && shouldSkipHotStoriesAutoRefetch(state.lastSuccessfulFetchAt, nowMs)) {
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

        const result = await audioService.getHotStories();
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

        setState({
          status: dedupedPicks.length > 0 ? "success" : "empty",
          feed: normalizedFeed,
          cards: mapHotStoryCards(dedupedPicks, iconMap),
          error: null,
          lastSuccessfulFetchAt: new Date().toISOString(),
          isFetching: false,
        });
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
    }),
    [refetch, retry, state.cards, state.error, state.feed, state.isFetching, state.lastSuccessfulFetchAt, state.status]
  );
}

