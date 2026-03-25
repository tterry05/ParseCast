const REDDIT_HOSTS = new Set(["reddit.com", "www.reddit.com", "old.reddit.com"]);

export interface NormalizedRedditUrl {
  canonicalUrl: string;
  subreddit: string | null;
  postId: string | null;
}

export function isRedditHostname(hostname: string): boolean {
  return REDDIT_HOSTS.has(hostname.toLowerCase());
}

function parseSubredditPath(pathSegments: string[]): { subreddit: string | null; postId: string | null } {
  if (pathSegments.length < 4) {
    return { subreddit: null, postId: null };
  }

  const [prefix, subredditName, commentsSegment, postId] = pathSegments;
  if (prefix !== "r" || commentsSegment !== "comments" || !subredditName || !postId) {
    return { subreddit: null, postId: null };
  }

  return {
    subreddit: `r/${subredditName}`,
    postId,
  };
}

export function normalizeRedditUrl(inputUrl: string): NormalizedRedditUrl {
  const parsedUrl = new URL(inputUrl.trim());
  const normalizedHostname = parsedUrl.hostname.toLowerCase();

  if (!isRedditHostname(normalizedHostname)) {
    throw new Error("Only Reddit URLs are supported.");
  }

  const cleanedPath = parsedUrl.pathname.replace(/\/+/g, "/");
  const pathSegments = cleanedPath.split("/").filter(Boolean);
  const { subreddit, postId } = parseSubredditPath(pathSegments);
  const canonicalPath = pathSegments.length > 0 ? `/${pathSegments.join("/")}/` : "/";

  return {
    canonicalUrl: `https://www.reddit.com${canonicalPath}`,
    subreddit,
    postId,
  };
}
