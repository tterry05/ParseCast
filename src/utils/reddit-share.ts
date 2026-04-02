import { normalizeRedditUrl } from "@/src/utils/reddit-url";

const REDDIT_COMMENTS_URL_PATTERN = /https:\/\/www\.reddit\.com\/(?:r\/[a-z0-9_]+\/)?comments\/[a-z0-9]+\/?/i;
const ESCAPED_REDDIT_COMMENTS_URL_PATTERN =
  /https:\\\/\\\/www\.reddit\.com\\\/(?:r\\\/[a-z0-9_]+\\\/)?comments\\\/[a-z0-9]+\\\/?/i;
const DEFAULT_USER_AGENT = "ParseCast/1.0";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function normalizeSubredditLabel(raw: string | null): string | null {
  if (!raw) {
    return null;
  }

  const cleaned = raw.trim().replace(/^r\//i, "");
  if (!/^[a-z0-9_]{2,32}$/i.test(cleaned)) {
    return null;
  }

  return `r/${cleaned.toLowerCase()}`;
}

function normalizeSourcePostId(raw: string | null): string | null {
  if (!raw) {
    return null;
  }

  const cleaned = raw.trim().replace(/^t3_/i, "");
  if (!/^[a-z0-9]{3,32}$/i.test(cleaned)) {
    return null;
  }

  return cleaned;
}

function normalizeCanonicalPostUrlCandidate(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (trimmed.length === 0) {
    return null;
  }

  const decoded = trimmed.replace(/\\\//g, "/");
  try {
    const normalized = normalizeRedditUrl(decoded);
    if (!normalized.postId || normalized.isShareLink) {
      return null;
    }
    return normalized.canonicalUrl;
  } catch {
    return null;
  }
}

function extractCanonicalPostUrlFromShareHtml(html: string): string | null {
  const canonicalMatch = html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)/i);
  if (canonicalMatch?.[1]) {
    const canonicalUrl = normalizeCanonicalPostUrlCandidate(canonicalMatch[1]);
    if (canonicalUrl) {
      return canonicalUrl;
    }
  }

  const commentsMatch = html.match(REDDIT_COMMENTS_URL_PATTERN);
  if (commentsMatch?.[0]) {
    const commentsUrl = normalizeCanonicalPostUrlCandidate(commentsMatch[0]);
    if (commentsUrl) {
      return commentsUrl;
    }
  }

  const escapedCommentsMatch = html.match(ESCAPED_REDDIT_COMMENTS_URL_PATTERN);
  if (escapedCommentsMatch?.[0]) {
    const escapedCommentsUrl = normalizeCanonicalPostUrlCandidate(escapedCommentsMatch[0]);
    if (escapedCommentsUrl) {
      return escapedCommentsUrl;
    }
  }

  return null;
}

function extractCanonicalPostUrlFromInfoPayload(payload: unknown): string | null {
  if (!isRecord(payload) || !isRecord(payload.data) || !Array.isArray(payload.data.children)) {
    return null;
  }

  for (const child of payload.data.children) {
    if (!isRecord(child) || !isRecord(child.data)) {
      continue;
    }

    const permalink = typeof child.data.permalink === "string" ? child.data.permalink : null;
    if (permalink) {
      const canonicalFromPermalink = normalizeCanonicalPostUrlCandidate(`https://www.reddit.com${permalink}`);
      if (canonicalFromPermalink) {
        return canonicalFromPermalink;
      }
    }

    const url = typeof child.data.url === "string" ? child.data.url : null;
    if (url) {
      const canonicalFromUrl = normalizeCanonicalPostUrlCandidate(url);
      if (canonicalFromUrl) {
        return canonicalFromUrl;
      }
    }

    const sourcePostId = normalizeSourcePostId(typeof child.data.id === "string" ? child.data.id : null);
    if (!sourcePostId) {
      continue;
    }

    const subreddit =
      normalizeSubredditLabel(
        typeof child.data.subreddit_name_prefixed === "string" ? child.data.subreddit_name_prefixed : null
      ) ?? normalizeSubredditLabel(typeof child.data.subreddit === "string" ? child.data.subreddit : null);
    const canonicalFromFields = normalizeCanonicalPostUrlCandidate(
      subreddit
        ? `https://www.reddit.com/${subreddit}/comments/${sourcePostId}/`
        : `https://www.reddit.com/comments/${sourcePostId}/`
    );
    if (canonicalFromFields) {
      return canonicalFromFields;
    }
  }

  return null;
}

export function looksLikeRedditShareToken(postId: string): boolean {
  return /[A-Z]/.test(postId) || postId.length > 8;
}

interface ResolveRedditShareUrlParams {
  postId: string;
  subreddit: string | null;
  fetchImpl?: typeof fetch;
  userAgent?: string;
}

export async function resolveRedditShareUrlToCanonicalPostUrl(
  params: ResolveRedditShareUrlParams
): Promise<string | null> {
  const shareCandidateUrls = new Set<string>([`https://www.reddit.com/s/${params.postId}/`]);
  if (params.subreddit) {
    shareCandidateUrls.add(`https://www.reddit.com/${params.subreddit}/s/${params.postId}/`);
  }

  const infoCandidateUrls = new Set<string>([
    `https://www.reddit.com/api/info.json?id=t3_${params.postId}`,
    `https://api.reddit.com/api/info.json?id=t3_${params.postId}`,
  ]);
  for (const shareCandidateUrl of shareCandidateUrls) {
    infoCandidateUrls.add(`https://www.reddit.com/api/info.json?url=${encodeURIComponent(shareCandidateUrl)}`);
    infoCandidateUrls.add(`https://api.reddit.com/api/info.json?url=${encodeURIComponent(shareCandidateUrl)}`);
  }

  const fetchImpl = params.fetchImpl ?? fetch;
  const userAgent = params.userAgent ?? DEFAULT_USER_AGENT;
  for (const infoCandidateUrl of infoCandidateUrls) {
    let response: Response;
    try {
      response = await fetchImpl(infoCandidateUrl, {
        headers: {
          Accept: "application/json",
          "User-Agent": userAgent,
        },
      });
    } catch {
      continue;
    }

    if (!response.ok) {
      continue;
    }

    try {
      const payload = await response.json();
      const canonicalFromInfo = extractCanonicalPostUrlFromInfoPayload(payload);
      if (canonicalFromInfo) {
        return canonicalFromInfo;
      }
    } catch {
      continue;
    }
  }

  for (const shareCandidateUrl of shareCandidateUrls) {
    let response: Response;
    try {
      response = await fetchImpl(shareCandidateUrl, {
        headers: {
          Accept: "text/html",
          "User-Agent": userAgent,
        },
      });
    } catch {
      continue;
    }

    if (!response.ok) {
      continue;
    }

    const redirectedCanonicalUrl = normalizeCanonicalPostUrlCandidate(response.url);
    if (redirectedCanonicalUrl) {
      return redirectedCanonicalUrl;
    }

    try {
      const html = await response.text();
      const canonicalFromHtml = extractCanonicalPostUrlFromShareHtml(html);
      if (canonicalFromHtml) {
        return canonicalFromHtml;
      }
    } catch {
      continue;
    }
  }

  return null;
}
