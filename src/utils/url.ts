import { hashRedditCanonicalUrl, type UrlHashResult } from "@/src/utils/hash";
import { normalizeRedditUrl, type NormalizedRedditUrl } from "@/src/utils/reddit-url";
import { looksLikeRedditShareToken, resolveRedditShareUrlToCanonicalPostUrl } from "@/src/utils/reddit-share";

export interface CanonicalRedditInput {
  normalized: NormalizedRedditUrl;
  hash: UrlHashResult;
}

export async function canonicalizeAndHashRedditUrl(inputUrl: string): Promise<CanonicalRedditInput> {
  const normalized = normalizeRedditUrl(inputUrl);
  let resolvedNormalized = normalized;
  const shouldAttemptShareResolution = Boolean(
    normalized.postId && (normalized.isShareLink || looksLikeRedditShareToken(normalized.postId))
  );
  if (shouldAttemptShareResolution && normalized.postId) {
    const resolvedCanonicalUrl = await resolveRedditShareUrlToCanonicalPostUrl({
      postId: normalized.postId,
      subreddit: normalized.subreddit,
    });
    if (resolvedCanonicalUrl) {
      resolvedNormalized = normalizeRedditUrl(resolvedCanonicalUrl);
    }
  }

  const hash = await hashRedditCanonicalUrl(resolvedNormalized.canonicalUrl);

  return { normalized: resolvedNormalized, hash };
}
