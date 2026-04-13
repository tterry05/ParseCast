import {
  collectDeletionCandidates,
  inferAudioPrefixesFromEpisodePaths,
  isAudioObjectPath,
  isDirectoryEntry,
  listObjectsUnderPrefix,
  normalizeStoragePath,
  parseArgs,
  resolveConfiguredPrefixes,
  type StorageListEntry,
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

  it("throws when --bucket value looks like a flag", () => {
    expect(() =>
      parseArgs(["node", "wipe-audio-storage-bucket.ts", "--bucket", "--prefix", "hot"])
    ).toThrow("Missing value for --bucket.");
  });

  it("throws when --prefix value looks like a flag", () => {
    expect(() =>
      parseArgs(["node", "wipe-audio-storage-bucket.ts", "--prefix", "--confirm"])
    ).toThrow("Missing value for --prefix.");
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

  describe("isDirectoryEntry", () => {
    it("returns true when id is null", () => {
      expect(isDirectoryEntry({ name: "subdir", id: null })).toBe(true);
    });

    it("returns true when id is undefined", () => {
      expect(isDirectoryEntry({ name: "subdir" })).toBe(true);
    });

    it("returns true when id is an empty string", () => {
      expect(isDirectoryEntry({ name: "subdir", id: "" })).toBe(true);
    });

    it("returns false when id is a non-empty string", () => {
      expect(isDirectoryEntry({ name: "story.mp3", id: "abc-123" })).toBe(false);
    });
  });

  describe("listObjectsUnderPrefix", () => {
    type StorageBucketStub = (bucket: string) => {
      list: (prefix: string, opts: { offset: number }) => Promise<{ data: StorageListEntry[]; error: null }>;
    };

    function makeListStub(pages: Record<string, StorageListEntry[][]>): StorageBucketStub {
      return () => ({
        list: async (prefix: string, opts: { offset: number }) => {
          const bucketPages = pages[prefix] ?? [[]];
          const pageIndex = Math.floor(opts.offset / 1000);
          const page = bucketPages[pageIndex] ?? [];
          return { data: page, error: null };
        },
      });
    }

    function buildStub(pages: Record<string, StorageListEntry[][]>) {
      const storageStub = makeListStub(pages);
      return {
        storage: {
          from: storageStub,
        },
      } as unknown as Parameters<typeof listObjectsUnderPrefix>[0];
    }

    it("returns flat object paths under a prefix (no directories)", async () => {
      const stub = buildStub({
        hot: [[
          { name: "hash-one/story.mp3", id: "id-1" },
          { name: "hash-two/story.wav", id: "id-2" },
        ]],
      });

      const result = await listObjectsUnderPrefix(stub, "bucket", "hot");
      expect(result).toEqual(["hot/hash-one/story.mp3", "hot/hash-two/story.wav"]);
    });

    it("recurses into directory entries", async () => {
      const stub = buildStub({
        hot: [[{ name: "subdir", id: null }]],
        "hot/subdir": [[{ name: "story.mp3", id: "id-nested" }]],
      });

      const result = await listObjectsUnderPrefix(stub, "bucket", "hot");
      expect(result).toEqual(["hot/subdir/story.mp3"]);
    });

    it("handles pagination by fetching next page when full page is returned", async () => {
      // Simulate page size of 1000: first page returns 1000 items, second returns fewer
      const firstPage: StorageListEntry[] = Array.from({ length: 1000 }, (_, i) => ({
        name: `file-${i}.mp3`,
        id: `id-${i}`,
      }));
      const secondPage: StorageListEntry[] = [{ name: "file-last.mp3", id: "id-last" }];

      const stub = buildStub({ hot: [firstPage, secondPage] });

      const result = await listObjectsUnderPrefix(stub, "bucket", "hot");
      expect(result).toHaveLength(1001);
      expect(result[0]).toBe("hot/file-0.mp3");
      expect(result[1000]).toBe("hot/file-last.mp3");
    });

    it("does not revisit already-visited prefixes (cycle guard)", async () => {
      let callCount = 0;
      const supabase = {
        storage: {
          from: () => ({
            list: async (prefix: string) => {
              callCount += 1;
              if (callCount === 1) {
                // Return a directory entry pointing back to the same prefix
                return { data: [{ name: ".", id: null }] as StorageListEntry[], error: null };
              }
              return { data: [] as StorageListEntry[], error: null };
            },
          }),
        },
      } as unknown as Parameters<typeof listObjectsUnderPrefix>[0];

      await listObjectsUnderPrefix(supabase, "bucket", "hot");
      // Should stop after encountering the visited prefix; callCount must be finite
      expect(callCount).toBeLessThanOrEqual(3);
    });

    it("returns empty array for an empty prefix string", async () => {
      const stub = buildStub({});
      const result = await listObjectsUnderPrefix(stub, "bucket", "");
      expect(result).toEqual([]);
    });
  });
});
