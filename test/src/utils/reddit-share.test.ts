import {
  looksLikeRedditShareToken,
  resolveRedditShareUrlToCanonicalPostUrl,
} from "@/src/utils/reddit-share";

function createHtmlResponse(url: string, html: string): Response {
  return new Response(html, {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
    },
  });
}

describe("looksLikeRedditShareToken", () => {
  it.each(["ZN33IMTBqa", "AbCdEf1234", "LongShareToken123"])("returns true for share-like token %s", (token) => {
    expect(looksLikeRedditShareToken(token)).toBe(true);
  });

  it.each(["abc123", "xyz789", "qwe12"])("returns false for normal post id token %s", (token) => {
    expect(looksLikeRedditShareToken(token)).toBe(false);
  });
});

describe("resolveRedditShareUrlToCanonicalPostUrl", () => {
  it("handles LP-21 sample shortener token and probes /s/ candidate URLs", async () => {
    const fetchCalls: string[] = [];
    const fetchImpl: typeof fetch = jest.fn(async (url: URL | RequestInfo) => {
      const href = typeof url === "string" ? url : url instanceof URL ? url.href : url.url;
      fetchCalls.push(href);
      return new Response("not found", { status: 404 });
    }) as unknown as typeof fetch;

    const resolved = await resolveRedditShareUrlToCanonicalPostUrl({
      postId: "lcVghEfmgc",
      subreddit: null,
      fetchImpl,
    });

    expect(resolved).toBeNull();
    expect(fetchCalls.some((href) => href.includes("www.reddit.com/s/lcVghEfmgc/"))).toBe(true);
  });

  it("handles IMP-14 sample token and probes subreddit-specific /s/ candidate URLs", async () => {
    const fetchCalls: string[] = [];
    const fetchImpl: typeof fetch = jest.fn(async (url: URL | RequestInfo) => {
      const href = typeof url === "string" ? url : url instanceof URL ? url.href : url.url;
      fetchCalls.push(href);
      return new Response("not found", { status: 404 });
    }) as unknown as typeof fetch;

    const resolved = await resolveRedditShareUrlToCanonicalPostUrl({
      postId: "e9RVCJOaNR",
      subreddit: "r/crimsondesert",
      fetchImpl,
    });

    expect(resolved).toBeNull();
    expect(fetchCalls.some((href) => href.includes("www.reddit.com/r/crimsondesert/s/e9RVCJOaNR/"))).toBe(true);
  });

  it("probes subreddit direct token URLs for csharp-style share variants", async () => {
    const fetchCalls: string[] = [];
    const fetchImpl: typeof fetch = jest.fn(async (url: URL | RequestInfo) => {
      const href = typeof url === "string" ? url : url instanceof URL ? url.href : url.url;
      fetchCalls.push(href);
      return new Response("not found", { status: 404 });
    }) as unknown as typeof fetch;

    const resolved = await resolveRedditShareUrlToCanonicalPostUrl({
      postId: "cLUgowmPzu",
      subreddit: "r/csharp",
      fetchImpl,
    });

    expect(resolved).toBeNull();
    expect(fetchCalls.some((href) => href.includes("www.reddit.com/r/csharp/cLUgowmPzu/"))).toBe(true);
  });

  it("extracts canonical URL from api/info JSON payload", async () => {
    const infoPayload = {
      kind: "Listing",
      data: {
        children: [
          {
            data: {
              id: "abc123",
              subreddit_name_prefixed: "r/ClaudeCode",
              permalink: "/r/ClaudeCode/comments/abc123/thread-title/",
            },
          },
        ],
      },
    };
    const fetchImpl: typeof fetch = jest.fn(async (url: URL | RequestInfo) => {
      if (typeof url === "string" && url.includes("/api/info.json")) {
        return new Response(JSON.stringify(infoPayload), {
          status: 200,
          headers: { "content-type": "application/json; charset=utf-8" },
        });
      }
      return new Response("not found", { status: 404 });
    }) as unknown as typeof fetch;

    const resolved = await resolveRedditShareUrlToCanonicalPostUrl({
      postId: "ZN33IMTBqa",
      subreddit: "r/claudecode",
      fetchImpl,
    });

    expect(resolved).toBe("https://www.reddit.com/r/claudecode/comments/abc123/");
  });

  it("extracts canonical comments URL from escaped HTML payload", async () => {
    const fetchImpl: typeof fetch = jest.fn(async () =>
      createHtmlResponse(
        "https://www.reddit.com/s/ZN33IMTBqa/",
        '<html><body>{"canonical":"https:\\/\\/www.reddit.com\\/r\\/ClaudeCode\\/comments\\/abc123\\/thread-title\\/"}</body></html>'
      )
    ) as unknown as typeof fetch;

    const resolved = await resolveRedditShareUrlToCanonicalPostUrl({
      postId: "ZN33IMTBqa",
      subreddit: "r/claudecode",
      fetchImpl,
    });

    expect(resolved).toBe("https://www.reddit.com/r/claudecode/comments/abc123/");
  });

  it("extracts canonical URL from share HTML when response URL remains /s path", async () => {
    const fetchImpl: typeof fetch = jest.fn(async () =>
      createHtmlResponse(
        "https://www.reddit.com/s/ZN33IMTBqa/",
        '<html><head><link rel="canonical" href="https://www.reddit.com/r/ClaudeCode/comments/def456/some-title/" /></head></html>'
      )
    ) as unknown as typeof fetch;

    const resolved = await resolveRedditShareUrlToCanonicalPostUrl({
      postId: "ZN33IMTBqa",
      subreddit: "r/claudecode",
      fetchImpl,
    });

    expect(resolved).toBe("https://www.reddit.com/r/claudecode/comments/def456/");
  });

  it("returns null when no share candidate yields canonical comments URL", async () => {
    const fetchImpl: typeof fetch = jest.fn(async () => new Response("not found", { status: 404 })) as unknown as typeof fetch;

    const resolved = await resolveRedditShareUrlToCanonicalPostUrl({
      postId: "ZN33IMTBqa",
      subreddit: "r/claudecode",
      fetchImpl,
    });

    expect(resolved).toBeNull();
  });
});
