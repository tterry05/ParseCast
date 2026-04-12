import { deriveHotStoriesFacetOptions, filterHotStoryCards, type HotStoriesFilterState } from "@/src/features/hot-stories/filters";
import type { HotStoryCardModel } from "@/src/features/hot-stories/hooks/useHotStoriesFeed";

function makeCard(overrides: Partial<HotStoryCardModel>): HotStoryCardModel {
  const baseCard: HotStoryCardModel = {
    key: "1",
    rank: 1,
    title: "Story",
    subreddit: "r/test",
    reason: "Trending now",
    cacheHitCount: 10,
    likeCount: 4,
    playCount: 12,
    likedByMe: false,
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
    audioUrl: "https://example.com/audio.wav",
    generationMode: "narration",
    podcastHostVoiceId: null,
    podcastGuestVoiceId: null,
    containsSwearing: false,
  };

  return {
    ...baseCard,
    ...overrides,
  };
}

describe("Hot Stories Generation Mode Filter", () => {
  describe("deriveHotStoriesFacetOptions", () => {
    it("includes generation modes in facet options", () => {
      const cards: HotStoryCardModel[] = [
        makeCard({ key: "1", generationMode: "narration" }),
        makeCard({ key: "2", generationMode: "podcast" }),
        makeCard({ key: "3", generationMode: "narration" }),
      ];

      const options = deriveHotStoriesFacetOptions(cards);

      expect(options.generationModes).toContain("narration");
      expect(options.generationModes).toContain("podcast");
      expect(options.generationModes.length).toBe(2);
    });

    it("handles cards with only one generation mode", () => {
      const cards: HotStoryCardModel[] = [
        makeCard({ key: "1", generationMode: "narration" }),
        makeCard({ key: "2", generationMode: "narration" }),
      ];

      const options = deriveHotStoriesFacetOptions(cards);

      expect(options.generationModes).toEqual(["narration"]);
    });

    it("sorts generation modes alphabetically", () => {
      const cards: HotStoryCardModel[] = [
        makeCard({ key: "1", generationMode: "podcast" }),
        makeCard({ key: "2", generationMode: "narration" }),
      ];

      const options = deriveHotStoriesFacetOptions(cards);

      expect(options.generationModes).toEqual(["narration", "podcast"]);
    });

    it("returns empty array when no cards provided", () => {
      const options = deriveHotStoriesFacetOptions([]);

      expect(options.generationModes).toEqual([]);
    });
  });

  describe("filterHotStoryCards - generation mode filtering", () => {
    const cards: HotStoryCardModel[] = [
      makeCard({
        key: "1",
        rank: 1,
        title: "Narration Story",
        subreddit: "r/stories",
        generationMode: "narration",
      }),
      makeCard({
        key: "2",
        rank: 2,
        title: "Podcast Episode",
        subreddit: "r/stories",
        generationMode: "podcast",
      }),
      makeCard({
        key: "3",
        rank: 3,
        title: "Another Narration",
        subreddit: "r/stories",
        generationMode: "narration",
      }),
    ];

    it("filters by narration mode", () => {
      const filters: HotStoriesFilterState = {
        query: "",
        subreddit: "all",
        voiceId: "all",
        generationMode: "narration",
        age: "all",
        sort: "popular",
      };

      const filtered = filterHotStoryCards(cards, filters);

      expect(filtered).toHaveLength(2);
      expect(filtered.every((card) => card.generationMode === "narration")).toBe(true);
      expect(filtered.map((c) => c.key)).toEqual(["1", "3"]);
    });

    it("filters by podcast mode", () => {
      const filters: HotStoriesFilterState = {
        query: "",
        subreddit: "all",
        voiceId: "all",
        generationMode: "podcast",
        age: "all",
        sort: "popular",
      };

      const filtered = filterHotStoryCards(cards, filters);

      expect(filtered).toHaveLength(1);
      expect(filtered[0]?.generationMode).toBe("podcast");
      expect(filtered[0]?.key).toBe("2");
    });

    it("shows all modes when generationMode is 'all'", () => {
      const filters: HotStoriesFilterState = {
        query: "",
        subreddit: "all",
        voiceId: "all",
        generationMode: "all",
        age: "all",
        sort: "popular",
      };

      const filtered = filterHotStoryCards(cards, filters);

      expect(filtered).toHaveLength(3);
    });

    it("combines generation mode filter with other filters", () => {
      const filters: HotStoriesFilterState = {
        query: "Podcast",
        subreddit: "all",
        voiceId: "all",
        generationMode: "podcast",
        age: "all",
        sort: "popular",
      };

      const filtered = filterHotStoryCards(cards, filters);

      expect(filtered).toHaveLength(1);
      expect(filtered[0]?.key).toBe("2");
      expect(filtered[0]?.generationMode).toBe("podcast");
      expect(filtered[0]?.title).toContain("Podcast");
    });

    it("combines generation mode with voice filter", () => {
      const cardsWithDifferentVoices = [
        makeCard({
          key: "1",
          voiceId: "Puck",
          generationMode: "narration",
        }),
        makeCard({
          key: "2",
          voiceId: "Kore",
          generationMode: "narration",
        }),
        makeCard({
          key: "3",
          voiceId: "Puck",
          generationMode: "podcast",
        }),
      ];

      const filters: HotStoriesFilterState = {
        query: "",
        subreddit: "all",
        voiceId: "Puck",
        generationMode: "narration",
        age: "all",
        sort: "popular",
      };

      const filtered = filterHotStoryCards(cardsWithDifferentVoices, filters);

      expect(filtered).toHaveLength(1);
      expect(filtered[0]?.key).toBe("1");
      expect(filtered[0]?.voiceId).toBe("Puck");
      expect(filtered[0]?.generationMode).toBe("narration");
    });

    it("combines generation mode with subreddit filter", () => {
      const cardsWithSubreddits = [
        makeCard({
          key: "1",
          subreddit: "r/stories",
          generationMode: "narration",
        }),
        makeCard({
          key: "2",
          subreddit: "r/nosleep",
          generationMode: "narration",
        }),
        makeCard({
          key: "3",
          subreddit: "r/stories",
          generationMode: "podcast",
        }),
      ];

      const filters: HotStoriesFilterState = {
        query: "",
        subreddit: "r/stories",
        voiceId: "all",
        generationMode: "narration",
        age: "all",
        sort: "popular",
      };

      const filtered = filterHotStoryCards(cardsWithSubreddits, filters);

      expect(filtered).toHaveLength(1);
      expect(filtered[0]?.key).toBe("1");
      expect(filtered[0]?.subreddit).toBe("r/stories");
      expect(filtered[0]?.generationMode).toBe("narration");
    });

    it("returns empty array when mode filter matches no cards", () => {
      const filters: HotStoriesFilterState = {
        query: "",
        subreddit: "all",
        voiceId: "all",
        generationMode: "podcast",
        age: "all",
        sort: "popular",
      };

      const allNarrationCards = [
        makeCard({ key: "1", generationMode: "narration" }),
        makeCard({ key: "2", generationMode: "narration" }),
      ];

      const filtered = filterHotStoryCards(allNarrationCards, filters);

      expect(filtered).toHaveLength(0);
    });

    it("preserves swearing status on cards for external filtering", () => {
      const cardsWithSwearing = [
        makeCard({ key: "1", containsSwearing: false }),
        makeCard({ key: "2", containsSwearing: true }),
      ];

      const filters: HotStoriesFilterState = {
        query: "",
        subreddit: "all",
        voiceId: "all",
        generationMode: "all",
        age: "all",
        sort: "popular",
      };

      const filtered = filterHotStoryCards(cardsWithSwearing, filters);

      // Without filter, all cards pass through
      expect(filtered).toHaveLength(2);
      const nonSwearingCard = filtered.find((card) => card.key === "1");
      const swearingCard = filtered.find((card) => card.key === "2");
      expect(nonSwearingCard?.containsSwearing).toBe(false);
      expect(swearingCard?.containsSwearing).toBe(true);
    });

    it("shows swearing stories by default since swearing filter removed from UI", () => {
      const cardsWithSwearing = [
        makeCard({ key: "1", containsSwearing: false }),
        makeCard({ key: "2", containsSwearing: true }),
      ];

      const filters: HotStoriesFilterState = {
        query: "",
        subreddit: "all",
        voiceId: "all",
        generationMode: "all",
        age: "all",
        sort: "popular",
      };

      const filtered = filterHotStoryCards(cardsWithSwearing, filters);

      expect(filtered).toHaveLength(2);
    });
  });

  describe("filterHotStoryCards - metadata display", () => {
    it("preserves generation mode in filtered results", () => {
      const cards: HotStoryCardModel[] = [
        makeCard({
          key: "1",
          generationMode: "narration",
          title: "A Story",
        }),
        makeCard({
          key: "2",
          generationMode: "podcast",
          title: "B Story",
        }),
      ];

      const filters: HotStoriesFilterState = {
        query: "",
        subreddit: "all",
        voiceId: "all",
        generationMode: "all",
        age: "all",
        sort: "popular",
      };

      const filtered = filterHotStoryCards(cards, filters);

      expect(filtered[0]?.generationMode).toBe("narration");
      expect(filtered[1]?.generationMode).toBe("podcast");
    });

    it("includes subreddit and voice in filtered results", () => {
      const cards: HotStoryCardModel[] = [
        makeCard({
          key: "1",
          subreddit: "r/stories",
          voiceId: "Puck",
          generationMode: "narration",
        }),
      ];

      const filters: HotStoriesFilterState = {
        query: "",
        subreddit: "all",
        voiceId: "all",
        generationMode: "all",
        age: "all",
        sort: "popular",
      };

      const filtered = filterHotStoryCards(cards, filters);

      expect(filtered[0]?.subreddit).toBe("r/stories");
      expect(filtered[0]?.voiceId).toBe("Puck");
      expect(filtered[0]?.generationMode).toBe("narration");
    });
  });
});
