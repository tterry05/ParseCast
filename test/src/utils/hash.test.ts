import * as Crypto from "expo-crypto";
import { hashRedditCanonicalUrl } from "@/src/utils/hash";

describe("hashRedditCanonicalUrl", () => {
  it("calls expo-crypto SHA256 with canonical url", async () => {
    const digestStringAsyncMock = Crypto.digestStringAsync as jest.MockedFunction<typeof Crypto.digestStringAsync>;
    digestStringAsyncMock.mockResolvedValueOnce("deadbeef");

    const canonicalUrl = "https://www.reddit.com/comments/abc123/";
    const result = await hashRedditCanonicalUrl(canonicalUrl);

    expect(digestStringAsyncMock).toHaveBeenCalledTimes(1);
    expect(digestStringAsyncMock).toHaveBeenCalledWith(Crypto.CryptoDigestAlgorithm.SHA256, canonicalUrl);
    expect(result).toEqual({
      algorithm: "SHA-256",
      value: "deadbeef",
    });
  });

  it("returns a stable shape with algorithm and hash value", async () => {
    const digestStringAsyncMock = Crypto.digestStringAsync as jest.MockedFunction<typeof Crypto.digestStringAsync>;
    digestStringAsyncMock.mockResolvedValueOnce("abc123hash");

    const result = await hashRedditCanonicalUrl("https://www.reddit.com/r/reactnative/comments/xyz987/");

    expect(result.algorithm).toBe("SHA-256");
    expect(result.value).toBe("abc123hash");
  });
});
