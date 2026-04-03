const SUBREDDIT_PATTERN = /^[a-z0-9_]{2,32}$/i;
const POST_ID_PATTERN = /^[a-z0-9]{3,32}$/i;

export const UNKNOWN_SUBREDDIT_LABEL = "r/unknown";

export function normalizeSubredditLabel(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") {
    return null;
  }

  const cleaned = raw.trim().replace(/^r\//i, "");
  if (!SUBREDDIT_PATTERN.test(cleaned)) {
    return null;
  }

  return `r/${cleaned.toLowerCase()}`;
}

export function coerceSubredditLabel(raw: string, fallback = UNKNOWN_SUBREDDIT_LABEL): string {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return fallback;
  }

  const normalized = normalizeSubredditLabel(trimmed);
  if (normalized) {
    return normalized;
  }

  return trimmed.toLowerCase().startsWith("r/") ? trimmed : `r/${trimmed}`;
}

export function normalizeSubredditName(raw: string): string {
  const normalizedLabel = coerceSubredditLabel(raw, "");
  if (normalizedLabel.length === 0) {
    return "";
  }

  return normalizedLabel.replace(/^r\//i, "").toLowerCase();
}

export function normalizeRedditPostId(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") {
    return null;
  }

  const trimmed = raw.trim();
  if (trimmed.length === 0 || /\s/.test(trimmed)) {
    return null;
  }

  const cleaned = trimmed.replace(/^t3_/i, "");
  if (!POST_ID_PATTERN.test(cleaned)) {
    return null;
  }

  return cleaned;
}
