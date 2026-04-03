import { filterSeedFixtureEpisodes, type SeedFilterEpisodeRow } from "../../../../supabase/functions/hot-stories-current/seed-filter";

function createRow(overrides: Partial<SeedFilterEpisodeRow> = {}): SeedFilterEpisodeRow {
  return {
    title: "A real community story",
    subreddit: "r/reactnative",
    source_author: "authentic-user",
    generation_model: "gemini-3.1-flash-lite-preview+gemini-2.5-flash-preview-tts",
    generation_prompt_version: "v2",
    audio_url: "https://rlusbqxbsmueiwlfancr.supabase.co/storage/v1/object/public/audio_cache/story-a.wav",
    storage_path: "audio_cache/story-a.wav",
    ...overrides,
  };
}

describe("supabase/functions/hot-stories-current seed fixture filtering", () => {
  it("filters seed fixture episodes with multiple known seed markers", () => {
    const seedRow = createRow({
      title: "Seed Story 1",
      subreddit: "r/postcast",
      source_author: "seed-author",
      generation_model: "seed-model",
      generation_prompt_version: "v1",
      audio_url: "https://example.com/audio/seed-1.wav",
      storage_path: null,
    });
    const realRow = createRow();

    const filtered = filterSeedFixtureEpisodes([seedRow, realRow]);

    expect(filtered).toEqual([realRow]);
  });

  it("keeps generated episodes that do not match seed fixture signature", () => {
    const generatedRow = createRow({
      title: "RN performance tricks from a production app",
      subreddit: "reactnative",
      source_author: "u/devtools-fan",
      generation_prompt_version: "v2",
      audio_url: "https://rlusbqxbsmueiwlfancr.supabase.co/storage/v1/object/public/audio_cache/generated.wav",
      storage_path: "audio_cache/generated.wav",
    });

    const filtered = filterSeedFixtureEpisodes([generatedRow]);

    expect(filtered).toEqual([generatedRow]);
  });

  it("does not filter rows with only one legacy marker", () => {
    const legacyRealRow = createRow({
      generation_prompt_version: "v1",
    });

    const filtered = filterSeedFixtureEpisodes([legacyRealRow]);

    expect(filtered).toEqual([legacyRealRow]);
  });

  it("filters borderline rows once four seed markers are present", () => {
    const borderlineSeed = createRow({
      title: "Seed Story 42",
      subreddit: "r/postcast",
      generation_prompt_version: "v1",
      storage_path: null,
      source_author: "legit-user",
      generation_model: "gemini-real-model",
      audio_url: "https://cdn.parsecast.app/audio/seed-like.wav",
    });

    const filtered = filterSeedFixtureEpisodes([borderlineSeed]);

    expect(filtered).toEqual([]);
  });
});
