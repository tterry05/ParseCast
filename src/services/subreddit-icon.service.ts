import { normalizeSubredditName } from "@/src/utils/reddit-normalization";

const DEFAULT_SUBREDDIT_ICON = "https://www.redditstatic.com/avatars/defaults/v2/avatar_default_7.png";
const CACHE_TTL_MS = 1000 * 60 * 60 * 12;

interface SubredditAboutPayload {
  data?: {
    icon_img?: string | null;
    community_icon?: string | null;
  };
}

interface CachedIconEntry {
  iconUrl: string;
  fetchedAt: number;
}

function sanitizeIconUrl(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }

  const decoded = value.replace(/&amp;/g, "&").trim();
  if (decoded.length === 0) {
    return null;
  }

  return decoded;
}

const DEFAULT_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36";

export class SubredditIconService {
  private readonly cache = new Map<string, CachedIconEntry>();

  getCachedIconUrl(subreddit: string): string | null {
    const normalized = normalizeSubredditName(subreddit);
    if (normalized.length === 0) {
      return DEFAULT_SUBREDDIT_ICON;
    }

    const cached = this.cache.get(normalized);
    if (!cached) {
      return null;
    }

    if (Date.now() - cached.fetchedAt >= CACHE_TTL_MS) {
      this.cache.delete(normalized);
      return null;
    }

    return cached.iconUrl;
  }

  async getIconUrl(subreddit: string): Promise<string> {
    const normalized = normalizeSubredditName(subreddit);
    if (normalized.length === 0) {
      return DEFAULT_SUBREDDIT_ICON;
    }

    const cachedIconUrl = this.getCachedIconUrl(normalized);
    if (cachedIconUrl) {
      return cachedIconUrl;
    }

    try {
      const response = await fetch(`https://www.reddit.com/r/${normalized}/about.json`, {
        headers: {
          "User-Agent": DEFAULT_USER_AGENT,
          Accept: "application/json",
          "Accept-Language": "en-US,en;q=0.9",
        },
      });
      if (!response.ok) {
        throw new Error(`Reddit icon request failed with status ${response.status}.`);
      }

      const payload = (await response.json()) as SubredditAboutPayload;
      const iconUrl =
        sanitizeIconUrl(payload.data?.community_icon) ??
        sanitizeIconUrl(payload.data?.icon_img) ??
        DEFAULT_SUBREDDIT_ICON;

      this.cache.set(normalized, {
        iconUrl,
        fetchedAt: Date.now(),
      });

      return iconUrl;
    } catch {
      this.cache.set(normalized, {
        iconUrl: DEFAULT_SUBREDDIT_ICON,
        fetchedAt: Date.now(),
      });
      return DEFAULT_SUBREDDIT_ICON;
    }
  }
}

export const subredditIconService = new SubredditIconService();
