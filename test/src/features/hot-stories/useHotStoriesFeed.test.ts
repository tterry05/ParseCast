import {
  deriveHotStoriesFacetOptions,
  filterHotStoryCards,
  type HotStoriesFilterState,
} from "@/src/features/hot-stories/filters";
import type { HotStoryCardModel } from "@/src/features/hot-stories/hooks/useHotStoriesFeed";

function makeCard(overrides: Partial<HotStoryCardModel>): HotStoryCardModel {
  return {
    key: "1",
    rank: 1,
    title: "Story",
    subreddit: "r/test",
    reason: "Trending now",
    cacheHitCount: 10,
    trendScore: 10,
    ageHours: 2,
    createdAt: "2026-04-02T12:00:00.000Z",
    durationSeconds: 120,
    voiceId: "Puck",
    audioMimeType: "audio/wav",
    redditUrlHash: "abc123",
    episodeId: "ep1",
    redditUrl: "https://www.reddit.com/comments/abc123/",
    sourceAuthor: "alice",
    sourcePostId: "abc123",
    iconUrl: null,
    ...overrides,
  };
}

const defaultFilters: HotStoriesFilterState = {
  query: "",
  subreddit: "all",
  voiceId: "all",
  age: "all",
  sort: "popular",
};

describe("hot stories filtering helpers", () => {
  const cards: HotStoryCardModel[] = [
    makeCard({
      key: "1",
      rank: 1,
      title: "TypeScript tips from power users",
      subreddit: "r/typescript",
      voiceId: "Puck",
      cacheHitCount: 140,
      trendScore: 82,
      ageHours: 9,
      createdAt: "2026-04-02T10:00:00.000Z",
      sourceAuthor: "alice",
    }),
    makeCard({
      key: "2",
      rank: 2,
      title: "React Native debugging checklist",
      subreddit: "r/reactnative",
      voiceId: "Kore",
      cacheHitCount: 98,
      trendScore: 91,
      ageHours: 36,
      createdAt: "2026-04-01T10:00:00.000Z",
      sourceAuthor: "bob",
    }),
    makeCard({
      key: "3",
      rank: 3,
      title: "Expo Router launch recap",
      subreddit: "r/expo",
      voiceId: "Umbriel",
      cacheHitCount: 20,
      trendScore: 34,
      ageHours: 120,
      createdAt: "2026-03-28T10:00:00.000Z",
      sourceAuthor: "carol",
    }),
  ];

  it("builds facet options from available card metadata", () => {
    expect(deriveHotStoriesFacetOptions(cards)).toEqual({
      subreddits: ["r/expo", "r/reactnative", "r/typescript"],
      voices: ["Kore", "Puck", "Umbriel"],
    });
  });

  it("filters by query, subreddit, voice, and age", () => {
    const filtered = filterHotStoryCards(cards, {
      ...defaultFilters,
      query: "debugging",
      subreddit: "r/reactnative",
      voiceId: "Kore",
      age: "3d",
    });

    expect(filtered).toHaveLength(1);
    expect(filtered[0]?.key).toBe("2");
  });

  it("sorts by trending and newest as expected", () => {
    const trending = filterHotStoryCards(cards, {
      ...defaultFilters,
      sort: "trending",
    });
    expect(trending.map((card) => card.key)).toEqual(["2", "1", "3"]);

    const newest = filterHotStoryCards(cards, {
      ...defaultFilters,
      sort: "newest",
    });
    expect(newest.map((card) => card.key)).toEqual(["1", "2", "3"]);
  });
});
