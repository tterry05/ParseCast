import { normalizeRedditUrl } from "./reddit-url.ts";

const REDDIT_COMMENTS_URL_PATTERN = /https:\/\/www\.reddit\.com\/(?:r\/[a-z0-9_]+\/)?comments\/[a-z0-9]+\/?/i;
const ESCAPED_REDDIT_COMMENTS_URL_PATTERN =
  /https:\\\/\\\/www\.reddit\.com\\\/(?:r\\\/[a-z0-9_]+\\\/)?comments\\\/[a-z0-9]+\\\/?/i;
const DEFAULT_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function getBrowserHeaders(userAgent: string, accept: string): Record<string, string> {
  return {
    "User-Agent": userAgent,
    Accept: accept,
    "Accept-Language": "en-US,en;q=0.9",
    "Cache-Control": "max-age=0",
    "Sec-Ch-Ua": '"Not A(Brand";v="99", "Google Chrome";v="121", "Chromium";v="121"',
    "Sec-Ch-Ua-Mobile": "?0",
    "Sec-Ch-Ua-Platform": '"Windows"',
    "Sec-Fetch-Dest": accept.includes("html") ? "document" : "empty",
    "Sec-Fetch-Mode": accept.includes("html") ? "navigate" : "cors",
    "Sec-Fetch-Site": "none",
    "Sec-Fetch-User": accept.includes("html") ? "?1" : "",
    "Upgrade-Insecure-Requests": accept.includes("html") ? "1" : "",
  };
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
  const tokenCandidateUrls = new Set<string>([`https://www.reddit.com/s/${params.postId}/`]);
  if (params.subreddit) {
    tokenCandidateUrls.add(`https://www.reddit.com/${params.subreddit}/s/${params.postId}/`);
    tokenCandidateUrls.add(`https://www.reddit.com/${params.subreddit}/${params.postId}/`);
  }

  const infoCandidateUrls = new Set<string>([
    `https://www.reddit.com/api/info.json?id=t3_${params.postId}`,
    `https://api.reddit.com/api/info.json?id=t3_${params.postId}`,
  ]);
  for (const tokenCandidateUrl of tokenCandidateUrls) {
    infoCandidateUrls.add(`https://www.reddit.com/api/info.json?url=${encodeURIComponent(tokenCandidateUrl)}`);
    infoCandidateUrls.add(`https://api.reddit.com/api/info.json?url=${encodeURIComponent(tokenCandidateUrl)}`);
  }

  const fetchImpl = params.fetchImpl ?? fetch;
  const userAgent = params.userAgent ?? DEFAULT_USER_AGENT;
  for (const infoCandidateUrl of infoCandidateUrls) {
    let response: Response;
    try {
      response = await fetchImpl(infoCandidateUrl, {
        headers: getBrowserHeaders(userAgent, "application/json"),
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

  for (const tokenCandidateUrl of tokenCandidateUrls) {
    let response: Response;
    try {
      response = await fetchImpl(tokenCandidateUrl, {
        headers: getBrowserHeaders(userAgent, "text/html"),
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
