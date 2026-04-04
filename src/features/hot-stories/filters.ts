import type { HotStoryCardModel } from "@/src/features/hot-stories/hooks/useHotStoriesFeed";

export type HotStoriesSortMode = "popular" | "most_liked" | "trending" | "newest";
export type HotStoriesAgeFilter = "all" | "24h" | "3d" | "7d";

export interface HotStoriesFilterState {
  query: string;
  subreddit: string;
  voiceId: string;
  age: HotStoriesAgeFilter;
  sort: HotStoriesSortMode;
}

export interface HotStoriesFacetOptions {
  subreddits: string[];
  voices: string[];
}

function parseIsoTimestamp(value: string): number {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function matchesAgeFilter(ageHours: number | null, ageFilter: HotStoriesAgeFilter): boolean {
  if (ageFilter === "all") {
    return true;
  }

  if (ageHours === null || !Number.isFinite(ageHours)) {
    return false;
  }

  switch (ageFilter) {
    case "24h":
      return ageHours <= 24;
    case "3d":
      return ageHours <= 72;
    case "7d":
      return ageHours <= 168;
    default:
      return true;
  }
}

function normalizeFilterValue(value: string): string {
  return value.trim().toLowerCase();
}

export function deriveHotStoriesFacetOptions(cards: readonly HotStoryCardModel[]): HotStoriesFacetOptions {
  const subredditSet = new Set<string>();
  const voiceSet = new Set<string>();

  for (const card of cards) {
    const subreddit = card.subreddit.trim();
    if (subreddit.length > 0) {
      subredditSet.add(subreddit);
    }

    const voice = (card.voiceId ?? "Unknown").trim();
    if (voice.length > 0) {
      voiceSet.add(voice);
    }
  }

  return {
    subreddits: [...subredditSet].sort((left, right) => left.localeCompare(right)),
    voices: [...voiceSet].sort((left, right) => left.localeCompare(right)),
  };
}

export function filterHotStoryCards(
  cards: readonly HotStoryCardModel[],
  filters: Readonly<HotStoriesFilterState>
): HotStoryCardModel[] {
  const normalizedQuery = filters.query.trim().toLowerCase();
  const normalizedSubredditFilter = normalizeFilterValue(filters.subreddit);
  const normalizedVoiceFilter = normalizeFilterValue(filters.voiceId);

  const filtered = cards.filter((card) => {
    if (normalizedSubredditFilter !== "all" && !card.subreddit.trim().toLowerCase().includes(normalizedSubredditFilter)) {
      return false;
    }

    const normalizedCardVoice = (card.voiceId ?? "Unknown").trim().toLowerCase();
    if (normalizedVoiceFilter !== "all" && normalizedCardVoice !== normalizedVoiceFilter) {
      return false;
    }

    if (!matchesAgeFilter(card.ageHours, filters.age)) {
      return false;
    }

    if (normalizedQuery.length === 0) {
      return true;
    }

    const searchBlob = `${card.title}\n${card.subreddit}\n${card.reason}\n${card.sourceAuthor ?? ""}`.toLowerCase();
    return searchBlob.includes(normalizedQuery);
  });

  const withOrder = [...filtered];
  withOrder.sort((left, right) => {
    if (filters.sort === "trending") {
      if (right.trendScore !== left.trendScore) {
        return right.trendScore - left.trendScore;
      }
      if (right.likeCount !== left.likeCount) {
        return right.likeCount - left.likeCount;
      }
      if (right.cacheHitCount !== left.cacheHitCount) {
        return right.cacheHitCount - left.cacheHitCount;
      }
      return left.rank - right.rank;
    }

    if (filters.sort === "most_liked") {
      if (right.likeCount !== left.likeCount) {
        return right.likeCount - left.likeCount;
      }
      if (right.playCount !== left.playCount) {
        return right.playCount - left.playCount;
      }
      if (right.cacheHitCount !== left.cacheHitCount) {
        return right.cacheHitCount - left.cacheHitCount;
      }
      return left.rank - right.rank;
    }

    if (filters.sort === "newest") {
      const rightTime = parseIsoTimestamp(right.createdAt);
      const leftTime = parseIsoTimestamp(left.createdAt);
      if (rightTime !== leftTime) {
        return rightTime - leftTime;
      }
      return left.rank - right.rank;
    }

    if (left.rank !== right.rank) {
      return left.rank - right.rank;
    }
    return parseIsoTimestamp(right.createdAt) - parseIsoTimestamp(left.createdAt);
  });

  return withOrder;
}
