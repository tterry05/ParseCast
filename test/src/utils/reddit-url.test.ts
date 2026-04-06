import { isRedditHostname, normalizeRedditUrl, type NormalizedRedditUrl } from "@/src/utils/reddit-url";

interface NormalizationCase {
  input: string;
  expected: NormalizedRedditUrl;
}

describe("isRedditHostname", () => {
  it.each([
    "reddit.com",
    "www.reddit.com",
    "old.reddit.com",
    "m.reddit.com",
    "new.reddit.com",
    "redd.it",
    "www.redd.it",
    "REDDIT.COM",
    "WWW.REDD.IT",
  ])("accepts %s", (hostname) => {
    expect(isRedditHostname(hostname)).toBe(true);
  });

  it.each(["api.reddit.com", "example.com", "notreddit.com", "reddit.co"])("rejects %s", (hostname) => {
    expect(isRedditHostname(hostname)).toBe(false);
  });
});

describe("normalizeRedditUrl", () => {
  it.each<NormalizationCase>([
    {
      input: "https://old.reddit.com/r/ReactNative/comments/AbC123/example-title/?utm_source=share#fragment",
      expected: {
        canonicalUrl: "https://www.reddit.com/r/reactnative/comments/abc123/",
        subreddit: "r/reactnative",
        postId: "AbC123",
        isShareLink: false,
      },
    },
    {
      input: "m.reddit.com/comments/Def456/?utm=1",
      expected: {
        canonicalUrl: "https://www.reddit.com/comments/def456/",
        subreddit: null,
        postId: "Def456",
        isShareLink: false,
      },
    },
    {
      input: "/r/typescript/comments/ghi789/something",
      expected: {
        canonicalUrl: "https://www.reddit.com/r/typescript/comments/ghi789/",
        subreddit: "r/typescript",
        postId: "ghi789",
        isShareLink: false,
      },
    },
    {
      input: "r/Expo/s/ZxY321?share=1",
      expected: {
        canonicalUrl: "https://www.reddit.com/r/expo/comments/zxy321/",
        subreddit: "r/expo",
        postId: "ZxY321",
        isShareLink: true,
      },
    },
    {
      input: "reddit.com/r/ClaudeCode/s/ZN33IMTBqa",
      expected: {
        canonicalUrl: "https://www.reddit.com/r/claudecode/comments/zn33imtbqa/",
        subreddit: "r/claudecode",
        postId: "ZN33IMTBqa",
        isShareLink: true,
      },
    },
    {
      input: "https://www.reddit.com/s/Qwe987?utm=share",
      expected: {
        canonicalUrl: "https://www.reddit.com/comments/qwe987/",
        subreddit: null,
        postId: "Qwe987",
        isShareLink: true,
      },
    },
    {
      input: "https://redd.it/abc123?utm_source=share",
      expected: {
        canonicalUrl: "https://www.reddit.com/comments/abc123/",
        subreddit: null,
        postId: "abc123",
        isShareLink: false,
      },
    },
    {
      input: "www.redd.it/AbC123",
      expected: {
        canonicalUrl: "https://www.reddit.com/comments/abc123/",
        subreddit: null,
        postId: "AbC123",
        isShareLink: false,
      },
    },
    {
      input: "t3_A1b2C3",
      expected: {
        canonicalUrl: "https://www.reddit.com/comments/a1b2c3/",
        subreddit: null,
        postId: "A1b2C3",
        isShareLink: false,
      },
    },
    {
      input: "/r/javascript/AbC456",
      expected: {
        canonicalUrl: "https://www.reddit.com/r/javascript/comments/abc456/",
        subreddit: "r/javascript",
        postId: "AbC456",
        isShareLink: false,
      },
    },
    {
      input: "/s/KlM654",
      expected: {
        canonicalUrl: "https://www.reddit.com/comments/klm654/",
        subreddit: null,
        postId: "KlM654",
        isShareLink: true,
      },
    },
    {
      input: "/s/lcVghEfmgc",
      expected: {
        canonicalUrl: "https://www.reddit.com/comments/lcvghefmgc/",
        subreddit: null,
        postId: "lcVghEfmgc",
        isShareLink: true,
      },
    },
    {
      input: "https://www.reddit.com/r/CrimsonDesert/s/e9RVCJOaNR",
      expected: {
        canonicalUrl: "https://www.reddit.com/r/crimsondesert/comments/e9rvcjoanr/",
        subreddit: "r/crimsondesert",
        postId: "e9RVCJOaNR",
        isShareLink: true,
      },
    },
    {
      input: "https://www.reddit.com/r/csharp/s/PCqjxlzHdl",
      expected: {
        canonicalUrl: "https://www.reddit.com/r/csharp/comments/pcqjxlzhdl/",
        subreddit: "r/csharp",
        postId: "PCqjxlzHdl",
        isShareLink: true,
      },
    },
    {
      input: "www.reddit.com/r/csharp/cLUgowmPzu",
      expected: {
        canonicalUrl: "https://www.reddit.com/r/csharp/comments/clugowmpzu/",
        subreddit: "r/csharp",
        postId: "cLUgowmPzu",
        isShareLink: false,
      },
    },
  ])("normalizes $input", ({ input, expected }) => {
    expect(normalizeRedditUrl(input)).toEqual(expected);
  });

  it.each([
    "https://reddit.com/comments/abc123/",
    "https://www.reddit.com/comments/abc123/",
    "https://old.reddit.com/comments/abc123/",
    "https://m.reddit.com/comments/abc123/",
    "https://new.reddit.com/comments/abc123/",
  ])("normalizes supported reddit host variant %s to canonical host", (input) => {
    expect(normalizeRedditUrl(input).canonicalUrl).toBe("https://www.reddit.com/comments/abc123/");
  });

  it("throws a clear error for empty input", () => {
    expect(() => normalizeRedditUrl("   ")).toThrow("Paste a Reddit link");
  });

  it("throws for non-reddit domains", () => {
    expect(() => normalizeRedditUrl("https://example.com/r/reactnative/comments/abc123/")).toThrow(
      "Only Reddit links are supported."
    );
  });

  it.each(["https://www.reddit.com/r/reactnative/", "/r/reactnative/comments/ab/", "abc 123", "https://redd.it/abc-123", "/r/react-native/comments/abc123/"])(
    "throws invalid-input error for malformed reddit patterns: %s",
    (input) => {
      expect(() => normalizeRedditUrl(input)).toThrow("Use a Reddit post link");
    }
  );

  it("throws host-validation error for unsupported reddit subdomain", () => {
    expect(() => normalizeRedditUrl("https://api.reddit.com/comments/abc123/")).toThrow("Only Reddit links are supported.");
  });

  it("throws invalid-input error for bare share path missing slash prefix", () => {
    expect(() => normalizeRedditUrl("s/abc123")).toThrow("Use a Reddit post link");
  });

  it.each(["/r/reactnative/comments/%E0%A4%A", "https://www.reddit.com/r/reactnative/comments/ab%20cd/"])(
    "handles malformed/encoded segments that cannot produce post ids: %s",
    (input) => {
    expect(() => normalizeRedditUrl(input)).toThrow("Use a Reddit post link");
    }
  );
});
