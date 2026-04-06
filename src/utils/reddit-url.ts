import { normalizeRedditPostId, normalizeSubredditLabel } from "@/src/utils/reddit-normalization";

const REDDIT_HOSTS = new Set(["reddit.com", "www.reddit.com", "old.reddit.com", "m.reddit.com", "new.reddit.com"]);
const REDDIT_SHORT_HOSTS = new Set(["redd.it", "www.redd.it"]);

export interface NormalizedRedditUrl {
  canonicalUrl: string;
  subreddit: string | null;
  postId: string | null;
  isShareLink: boolean;
}

interface ParsedPath {
  subreddit: string | null;
  postId: string | null;
  isShareLink: boolean;
}

export function isRedditHostname(hostname: string): boolean {
  const normalized = hostname.toLowerCase();
  return REDDIT_HOSTS.has(normalized) || REDDIT_SHORT_HOSTS.has(normalized);
}

function decodePathSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

function toPathSegments(pathname: string): string[] {
  return pathname
    .replace(/\/+/g, "/")
    .split("/")
    .map((segment) => decodePathSegment(segment).trim())
    .filter((segment) => segment.length > 0);
}

function normalizePostIdToken(token: string): string | null {
  return normalizeRedditPostId(token);
}

function normalizeSubredditToken(token: string): string | null {
  const normalizedLabel = normalizeSubredditLabel(token);
  if (!normalizedLabel) {
    return null;
  }

  return normalizedLabel.slice(2);
}

function parseRedditPath(pathSegments: string[]): ParsedPath {
  if (pathSegments.length === 0) {
    return { subreddit: null, postId: null, isShareLink: false };
  }

  const lower = pathSegments.map((segment) => segment.toLowerCase());
  
  // Handle /r/subreddit/...
  if (lower[0] === "r") {
    const subreddit = normalizeSubredditToken(pathSegments[1] ?? "");
    if (!subreddit) {
      return { subreddit: null, postId: null, isShareLink: false };
    }

    // /r/subreddit/comments/id/...
    if (lower[2] === "comments") {
      return {
        subreddit: `r/${subreddit}`,
        postId: normalizePostIdToken(pathSegments[3] ?? ""),
        isShareLink: false,
      };
    }

    // /r/subreddit/s/id
    if (lower[2] === "s") {
      return {
        subreddit: `r/${subreddit}`,
        postId: normalizePostIdToken(pathSegments[3] ?? ""),
        isShareLink: true,
      };
    }

    // /r/subreddit/id (direct)
    const directId = normalizePostIdToken(pathSegments[2] ?? "");
    if (directId) {
      return {
        subreddit: `r/${subreddit}`,
        postId: directId,
        isShareLink: false,
      };
    }

    return {
      subreddit: `r/${subreddit}`,
      postId: null,
      isShareLink: false,
    };
  }

  // Handle /comments/id/...
  if (lower[0] === "comments") {
    return {
      subreddit: null,
      postId: normalizePostIdToken(pathSegments[1] ?? ""),
      isShareLink: false,
    };
  }

  // Handle /s/id
  if (lower[0] === "s") {
    return {
      subreddit: null,
      postId: normalizePostIdToken(pathSegments[1] ?? ""),
      isShareLink: true,
    };
  }

  // Handle /id (single segment)
  if (pathSegments.length === 1) {
    const onlySegment = pathSegments[0] ?? "";
    return {
      subreddit: null,
      postId: normalizePostIdToken(onlySegment),
      isShareLink: false,
    };
  }

  return { subreddit: null, postId: null, isShareLink: false };
}

function looksLikeRedditHostInput(input: string): boolean {
  const lower = input.toLowerCase();
  return (
    lower.startsWith("reddit.com") ||
    lower.startsWith("www.reddit.com") ||
    lower.startsWith("old.reddit.com") ||
    lower.startsWith("m.reddit.com") ||
    lower.startsWith("new.reddit.com") ||
    lower.startsWith("redd.it") ||
    lower.startsWith("www.redd.it")
  );
}

function tryParseInputUrl(input: string): URL | null {
  const withProtocol = input.includes("://") ? input : looksLikeRedditHostInput(input) ? `https://${input}` : null;
  if (!withProtocol) {
    return null;
  }

  try {
    return new URL(withProtocol);
  } catch {
    return null;
  }
}

function buildCanonicalUrl(subreddit: string | null, postId: string): string {
  const canonicalPostId = postId.toLowerCase();
  if (subreddit) {
    return `https://www.reddit.com/${subreddit}/comments/${canonicalPostId}/`;
  }
  return `https://www.reddit.com/comments/${canonicalPostId}/`;
}

export function normalizeRedditUrl(inputUrl: string): NormalizedRedditUrl {
  const trimmedInput = inputUrl.trim();
  if (trimmedInput.length === 0) {
    throw new Error("Paste a Reddit link, /r/... path, or a post ID.");
  }

  let subreddit: string | null = null;
  let postId: string | null = null;
  let isShareLink = false;
  const parsedUrl = tryParseInputUrl(trimmedInput);

  if (parsedUrl) {
    const normalizedHostname = parsedUrl.hostname.toLowerCase();
    if (!isRedditHostname(normalizedHostname)) {
      throw new Error("Only Reddit links are supported.");
    }

    if (REDDIT_SHORT_HOSTS.has(normalizedHostname)) {
      const shortSegments = toPathSegments(parsedUrl.pathname);
      postId = normalizePostIdToken(shortSegments[0] ?? "");
      isShareLink = false; // redd.it/id is a direct alias for reddit.com/comments/id
    } else {
      const parsedPath = parseRedditPath(toPathSegments(parsedUrl.pathname));
      subreddit = parsedPath.subreddit;
      postId = parsedPath.postId;
      isShareLink = parsedPath.isShareLink;
    }
  } else {
    const withoutQuery = (trimmedInput.split(/[?#]/, 1)[0] ?? "").trim();
    const looksLikePathInput =
      withoutQuery.startsWith("/") ||
      withoutQuery.toLowerCase().startsWith("r/") ||
      withoutQuery.toLowerCase().startsWith("comments/");

    if (looksLikePathInput) {
      const parsedPath = parseRedditPath(toPathSegments(withoutQuery));
      subreddit = parsedPath.subreddit;
      postId = parsedPath.postId;
      isShareLink = parsedPath.isShareLink;
    }

    if (!postId) {
      postId = normalizePostIdToken(withoutQuery);
    }
  }

  if (!postId) {
    throw new Error("Use a Reddit post link, /r/{subreddit}/s/{id}, or just the post ID.");
  }

  return {
    canonicalUrl: buildCanonicalUrl(subreddit, postId),
    subreddit,
    postId,
    isShareLink,
  };
}
