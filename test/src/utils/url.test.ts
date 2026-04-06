import * as hashUtils from "@/src/utils/hash";
import * as redditUrlUtils from "@/src/utils/reddit-url";
import * as redditShareUtils from "@/src/utils/reddit-share";
import { canonicalizeAndHashRedditUrl } from "@/src/utils/url";

describe("canonicalizeAndHashRedditUrl", () => {
  it("composes normalization and hashing with canonical url", async () => {
    const normalized: redditUrlUtils.NormalizedRedditUrl = {
      canonicalUrl: "https://www.reddit.com/r/reactnative/comments/abc123/",
      subreddit: "r/reactnative",
      postId: "abc123",
      isShareLink: false,
    };
    const hashResult: hashUtils.UrlHashResult = {
      algorithm: "SHA-256",
      value: "hash-123",
    };

    const normalizeSpy = jest.spyOn(redditUrlUtils, "normalizeRedditUrl").mockReturnValueOnce(normalized);
    const hashSpy = jest.spyOn(hashUtils, "hashRedditCanonicalUrl").mockResolvedValueOnce(hashResult);

    const result = await canonicalizeAndHashRedditUrl("https://old.reddit.com/r/reactnative/comments/abc123/title");

    expect(normalizeSpy).toHaveBeenCalledTimes(1);
    expect(normalizeSpy).toHaveBeenCalledWith("https://old.reddit.com/r/reactnative/comments/abc123/title");
    expect(hashSpy).toHaveBeenCalledTimes(1);
    expect(hashSpy).toHaveBeenCalledWith(normalized.canonicalUrl);
    expect(result).toEqual({
      normalized,
      hash: hashResult,
    });
  });

  it("rejects when normalization throws and does not hash", async () => {
    const normalizeSpy = jest.spyOn(redditUrlUtils, "normalizeRedditUrl").mockImplementationOnce(() => {
      throw new Error("bad input");
    });
    const hashSpy = jest.spyOn(hashUtils, "hashRedditCanonicalUrl");

    await expect(canonicalizeAndHashRedditUrl("not-a-reddit-link")).rejects.toThrow("bad input");
    expect(normalizeSpy).toHaveBeenCalledTimes(1);
    expect(hashSpy).not.toHaveBeenCalled();
  });

  it("rejects when hashing fails after successful normalization", async () => {
    const normalized: redditUrlUtils.NormalizedRedditUrl = {
      canonicalUrl: "https://www.reddit.com/comments/xyz789/",
      subreddit: null,
      postId: "xyz789",
      isShareLink: false,
    };

    jest.spyOn(redditUrlUtils, "normalizeRedditUrl").mockReturnValueOnce(normalized);
    const hashSpy = jest.spyOn(hashUtils, "hashRedditCanonicalUrl").mockRejectedValueOnce(new Error("hash failed"));

    await expect(canonicalizeAndHashRedditUrl("xyz789")).rejects.toThrow("hash failed");
    expect(hashSpy).toHaveBeenCalledTimes(1);
    expect(hashSpy).toHaveBeenCalledWith(normalized.canonicalUrl);
  });

  it("resolves share-token canonical url before hashing when share URL can be expanded", async () => {
    const normalizedShare: redditUrlUtils.NormalizedRedditUrl = {
      canonicalUrl: "https://www.reddit.com/r/claudecode/comments/ZN33IMTBqa/",
      subreddit: "r/claudecode",
      postId: "ZN33IMTBqa",
      isShareLink: true,
    };
    const normalizedResolved: redditUrlUtils.NormalizedRedditUrl = {
      canonicalUrl: "https://www.reddit.com/r/claudecode/comments/abc123/",
      subreddit: "r/claudecode",
      postId: "abc123",
      isShareLink: false,
    };
    const hashResult: hashUtils.UrlHashResult = {
      algorithm: "SHA-256",
      value: "hash-resolved-123",
    };

    const normalizeSpy = jest
      .spyOn(redditUrlUtils, "normalizeRedditUrl")
      .mockReturnValueOnce(normalizedShare)
      .mockReturnValueOnce(normalizedResolved);
    const shareResolveSpy = jest
      .spyOn(redditShareUtils, "resolveRedditShareUrlToCanonicalPostUrl")
      .mockResolvedValueOnce("https://www.reddit.com/r/claudecode/comments/abc123/");
    const hashSpy = jest.spyOn(hashUtils, "hashRedditCanonicalUrl").mockResolvedValueOnce(hashResult);

    const result = await canonicalizeAndHashRedditUrl("reddit.com/r/ClaudeCode/s/ZN33IMTBqa");

    expect(normalizeSpy).toHaveBeenCalledTimes(2);
    expect(shareResolveSpy).toHaveBeenCalledTimes(1);
    expect(shareResolveSpy).toHaveBeenCalledWith({
      postId: "ZN33IMTBqa",
      subreddit: "r/claudecode",
    });
    expect(hashSpy).toHaveBeenCalledTimes(1);
    expect(hashSpy).toHaveBeenCalledWith(normalizedResolved.canonicalUrl);
    expect(result).toEqual({
      normalized: normalizedResolved,
      hash: hashResult,
    });
  });

  it("falls back to share-derived canonical url when share URL cannot be expanded", async () => {
    const normalizedShare: redditUrlUtils.NormalizedRedditUrl = {
      canonicalUrl: "https://www.reddit.com/r/claudecode/comments/ZN33IMTBqa/",
      subreddit: "r/claudecode",
      postId: "ZN33IMTBqa",
      isShareLink: true,
    };
    const hashResult: hashUtils.UrlHashResult = {
      algorithm: "SHA-256",
      value: "hash-share-fallback",
    };

    const normalizeSpy = jest.spyOn(redditUrlUtils, "normalizeRedditUrl").mockReturnValueOnce(normalizedShare);
    const shareResolveSpy = jest.spyOn(redditShareUtils, "resolveRedditShareUrlToCanonicalPostUrl").mockResolvedValueOnce(null);
    const hashSpy = jest.spyOn(hashUtils, "hashRedditCanonicalUrl").mockResolvedValueOnce(hashResult);

    const result = await canonicalizeAndHashRedditUrl("reddit.com/r/ClaudeCode/s/ZN33IMTBqa");

    expect(normalizeSpy).toHaveBeenCalledTimes(1);
    expect(shareResolveSpy).toHaveBeenCalledTimes(1);
    expect(shareResolveSpy).toHaveBeenCalledWith({
      postId: "ZN33IMTBqa",
      subreddit: "r/claudecode",
    });
    expect(hashSpy).toHaveBeenCalledTimes(1);
    expect(hashSpy).toHaveBeenCalledWith(normalizedShare.canonicalUrl);
    expect(result).toEqual({
      normalized: normalizedShare,
      hash: hashResult,
    });
  });

  it("resolves csharp-style direct token URLs before hashing", async () => {
    const normalizedTokenPath: redditUrlUtils.NormalizedRedditUrl = {
      canonicalUrl: "https://www.reddit.com/r/csharp/comments/clugowmpzu/",
      subreddit: "r/csharp",
      postId: "cLUgowmPzu",
      isShareLink: false,
    };
    const normalizedResolved: redditUrlUtils.NormalizedRedditUrl = {
      canonicalUrl: "https://www.reddit.com/r/csharp/comments/1sdydbv/",
      subreddit: "r/csharp",
      postId: "1sdydbv",
      isShareLink: false,
    };
    const hashResult: hashUtils.UrlHashResult = {
      algorithm: "SHA-256",
      value: "hash-csharp-resolved",
    };

    const normalizeSpy = jest
      .spyOn(redditUrlUtils, "normalizeRedditUrl")
      .mockReturnValueOnce(normalizedTokenPath)
      .mockReturnValueOnce(normalizedResolved);
    const shareResolveSpy = jest
      .spyOn(redditShareUtils, "resolveRedditShareUrlToCanonicalPostUrl")
      .mockResolvedValueOnce("https://www.reddit.com/r/csharp/comments/1sdydbv/");
    const hashSpy = jest.spyOn(hashUtils, "hashRedditCanonicalUrl").mockResolvedValueOnce(hashResult);

    const result = await canonicalizeAndHashRedditUrl("www.reddit.com/r/csharp/cLUgowmPzu");

    expect(normalizeSpy).toHaveBeenCalledTimes(2);
    expect(shareResolveSpy).toHaveBeenCalledTimes(1);
    expect(shareResolveSpy).toHaveBeenCalledWith({
      postId: "cLUgowmPzu",
      subreddit: "r/csharp",
    });
    expect(hashSpy).toHaveBeenCalledTimes(1);
    expect(hashSpy).toHaveBeenCalledWith(normalizedResolved.canonicalUrl);
    expect(result).toEqual({
      normalized: normalizedResolved,
      hash: hashResult,
    });
  });
});
