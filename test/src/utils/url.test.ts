import * as hashUtils from "@/src/utils/hash";
import * as redditUrlUtils from "@/src/utils/reddit-url";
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
});
