import * as Crypto from "expo-crypto";

export type HashAlgorithm = "SHA-256";

export interface UrlHashResult {
  algorithm: HashAlgorithm;
  value: string;
}

export async function hashRedditCanonicalUrl(canonicalUrl: string): Promise<UrlHashResult> {
  const value = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, canonicalUrl);

  return {
    algorithm: "SHA-256",
    value,
  };
}
