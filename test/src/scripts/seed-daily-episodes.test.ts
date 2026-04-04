import {
  buildSeedEpisodePlan,
  type RedditSeedCandidate,
  type SeedPlanningConfig,
} from "../../../scripts/seed-daily-episodes";
import type { VoiceId } from "@/src/types/episode";

const supportedVoices = ["Puck", "Kore", "Iapetus", "Sulafat", "Umbriel", "Laomedeia", "Leda", "Pulcherrima", "Zephyr"] as const;

function createCandidate(
  id: string,
  bodyWordCount: number,
  score: number,
): RedditSeedCandidate {
  return {
    canonicalUrl: `https://www.reddit.com/r/test/comments/${id}/story/`,
    redditUrlHash: `hash-${id}`,
    title: `Story ${id}`,
    body: `Body for ${id}`,
    bodyWordCount,
    estimatedMinutes: bodyWordCount / 150,
    author: `author-${id}`,
    subreddit: "r/test",
    sourcePostId: id,
    mediaHints: {
      mediaType: "self",
      hasMedia: false,
      hasImage: false,
      hasVideo: false,
      isNsfw: false,
    },
    score,
  };
}

function createPlanConfig(
  overrides: Partial<SeedPlanningConfig> = {},
): SeedPlanningConfig {
  return {
    totalLimit: 10,
    podcastModeEnabled: false,
    podcastEpisodeCount: 0,
    storyMinWordCount: 1500,
    storyMaxWordCount: 2500,
    ...overrides,
  };
}

function createRng(values: number[]): () => number {
  let index = 0;
  return () => {
    const value = values[index % values.length];
    if (value === undefined) {
      throw new Error("RNG sequence must not be empty.");
    }
    index += 1;
    return value;
  };
}

describe("seed-daily-episodes planning", () => {
  it("filters out short posts and chooses the longer eligible stories first", () => {
    const candidates = [
      createCandidate("short", 1200, 999),
      createCandidate("medium", 1800, 10),
      createCandidate("long", 2400, 5),
    ];

    const plan = buildSeedEpisodePlan(
      candidates,
      createPlanConfig({ totalLimit: 3 }),
      createRng([0]),
    );

    expect(plan.map((item) => item.candidate.redditUrlHash)).toEqual([
      "hash-long",
      "hash-medium",
    ]);

    const supportedVoicesSet: ReadonlySet<VoiceId> = new Set(supportedVoices);
    expect(
      plan.every((item) => supportedVoicesSet.has(item.voiceSelection.voiceId)),
    ).toBe(true);
  });

  it("splits the batch into podcast and narration episodes with distinct podcast voices", () => {
    const candidates = Array.from({ length: 10 }, (_, index) =>
      createCandidate(`post-${index + 1}`, 2000, 100 - index),
    );

    const plan = buildSeedEpisodePlan(
      candidates,
      createPlanConfig({
        podcastModeEnabled: true,
        podcastEpisodeCount: 4,
      }),
      createRng([0, 0.25, 0.5, 0.75, 0.9]),
    );

    expect(plan).toHaveLength(10);
    expect(plan.slice(0, 4).every((item) => item.mode === "podcast")).toBe(true);
    expect(plan.slice(4).every((item) => item.mode === "narration")).toBe(true);

    const supportedVoicesSet: ReadonlySet<VoiceId> = new Set(supportedVoices);
    for (const episode of plan) {
      expect(supportedVoicesSet.has(episode.voiceSelection.voiceId)).toBe(true);
      if (episode.mode === "podcast") {
        expect(episode.voiceSelection.podcastHostVoiceId).toBeTruthy();
        expect(episode.voiceSelection.podcastGuestVoiceId).toBeTruthy();
        expect(episode.voiceSelection.podcastHostVoiceId).not.toBe(
          episode.voiceSelection.podcastGuestVoiceId,
        );
        expect(
          supportedVoicesSet.has(episode.voiceSelection.podcastHostVoiceId!),
        ).toBe(true);
        expect(
          supportedVoicesSet.has(episode.voiceSelection.podcastGuestVoiceId!),
        ).toBe(true);
      } else {
        expect(episode.voiceSelection.podcastHostVoiceId).toBeNull();
        expect(episode.voiceSelection.podcastGuestVoiceId).toBeNull();
      }
    }
  });
});
