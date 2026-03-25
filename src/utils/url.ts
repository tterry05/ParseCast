import { hashRedditCanonicalUrl, type UrlHashResult } from "@/src/utils/hash";
import { normalizeRedditUrl, type NormalizedRedditUrl } from "@/src/utils/reddit-url";

export interface CanonicalRedditInput {
  normalized: NormalizedRedditUrl;
  hash: UrlHashResult;
}

export async function canonicalizeAndHashRedditUrl(inputUrl: string): Promise<CanonicalRedditInput> {
  const normalized = normalizeRedditUrl(inputUrl);
  const hash = await hashRedditCanonicalUrl(normalized.canonicalUrl);

  return { normalized, hash };
}
