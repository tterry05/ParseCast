import {
  collectDeletionCandidates,
  inferAudioPrefixesFromEpisodePaths,
  isAudioObjectPath,
  normalizeStoragePath,
  parseArgs,
  resolveConfiguredPrefixes,
} from "../../../scripts/wipe-audio-storage-bucket";

describe("wipe-audio-storage-bucket helpers", () => {
  it("parses destructive flags with bucket and prefix overrides", () => {
    const parsed = parseArgs([
      "node",
      "wipe-audio-storage-bucket.ts",
      "--confirm",
      "--dry-run",
      "--bucket",
      "audio_cache",
      "--prefix",
      "hot,legacy",
      "--prefix=archive",
    ]);

    expect(parsed.confirm).toBe(true);
    expect(parsed.dryRun).toBe(true);
    expect(parsed.bucketOverride).toBe("audio_cache");
    expect(parsed.prefixOverrides).toEqual(["archive", "hot", "legacy"]);
  });

  it("throws on unknown arguments", () => {
    expect(() => parseArgs(["node", "wipe-audio-storage-bucket.ts", "--unknown"])).toThrow(
      "Unknown argument: --unknown"
    );
  });

  it("resolves configured prefixes from overrides, env, then defaults", () => {
    expect(resolveConfiguredPrefixes(["legacy", "hot"], "archive")).toEqual(["hot", "legacy"]);
    expect(resolveConfiguredPrefixes([], "legacy,archive")).toEqual(["archive", "legacy"]);
    expect(resolveConfiguredPrefixes([], "")).toEqual(["hot"]);
  });

  it("detects generated audio object paths by extension", () => {
    expect(isAudioObjectPath("hot/hash/story.mp3")).toBe(true);
    expect(isAudioObjectPath("hot/hash/story.WAV")).toBe(true);
    expect(isAudioObjectPath("hot/hash/story.ogg")).toBe(true);
    expect(isAudioObjectPath("hot/hash/story.txt")).toBe(false);
  });

  it("infers storage prefixes from episode storage paths", () => {
    const inferred = inferAudioPrefixesFromEpisodePaths([
      "hot/hash-one/story.mp3",
      "/archive/hash-two/story.wav/",
      "hot/hash-three/story.ogg",
    ]);

    expect(inferred).toEqual(["archive", "hot"]);
  });

  it("collects deletion candidates scoped to audio objects in target prefixes", () => {
    const candidates = collectDeletionCandidates({
      targetPrefixes: ["hot", "archive"],
      episodePaths: [
        "hot/hash-one/story.mp3",
        "hot/hash-one/readme.txt",
        "archive/hash-two/story.wav",
        "other/hash-three/story.mp3",
      ],
      listedObjectPaths: [
        "hot/hash-one/story.mp3",
        "hot/hash-one/banner.png",
        "archive/hash-two/story.wav",
        "archive/hash-two/notes.md",
      ],
    });

    expect(candidates).toEqual(["archive/hash-two/story.wav", "hot/hash-one/story.mp3"]);
  });

  it("normalizes leading/trailing slashes in storage paths", () => {
    expect(normalizeStoragePath("/hot/hash/story.mp3/")).toBe("hot/hash/story.mp3");
  });
});
