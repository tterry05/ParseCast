import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";

import { createClient } from "@supabase/supabase-js";

type GenerationJobStatus = "pending" | "in_progress" | "succeeded" | "failed";

interface NormalizedRedditUrl {
  canonicalUrl: string;
  hashCanonicalUrl: string;
  subreddit: string | null;
  postId: string;
}

interface InlineRedditPayload {
  canonicalUrl: string;
  title: string;
  body: string;
  author?: string;
  subreddit?: string;
  sourcePostId?: string;
  mediaHints?: {
    mediaType?: "self" | "image" | "video" | "link" | "gallery" | "unknown";
    hasMedia?: boolean;
    hasImage?: boolean;
    hasVideo?: boolean;
    isNsfw?: boolean;
    domain?: string;
    outboundUrl?: string;
  };
}

interface GenerationJobQueuedResponse {
  requestId: string;
  accepted: true;
  outcome: "queued";
  job: {
    id: string;
    status: GenerationJobStatus;
    generationMode: string;
    requestedVoiceId: string;
    podcastHostVoiceId: string | null;
    podcastGuestVoiceId: string | null;
    createdAt: string;
  };
}

interface GenerationJobCacheReusedResponse {
  requestId: string;
  accepted: false;
  outcome: "cache_reused";
  detail?: string;
  resolvedReddit: {
    canonicalUrl: string;
    redditUrlHash: string;
  };
  episode: {
    id: string;
    voiceId: string;
  };
}

interface GenerationJobVoiceVariantRequiredResponse {
  requestId: string;
  accepted: false;
  outcome: "voice_variant_confirmation_required";
  detail?: string;
  resolvedReddit: {
    canonicalUrl: string;
    redditUrlHash: string;
  };
  requestedVoiceId: string;
  existingVoices: string[];
  existingEpisode: {
    id: string;
  };
}

type GenerationJobSubmitResponse =
  | GenerationJobQueuedResponse
  | GenerationJobCacheReusedResponse
  | GenerationJobVoiceVariantRequiredResponse;

interface GenerationJobListItem {
  id: string;
  status: GenerationJobStatus;
  generationMode: string;
  requestedVoiceId: string;
  podcastHostVoiceId: string | null;
  podcastGuestVoiceId: string | null;
  canonicalUrl: string;
  redditUrlHash: string;
  triggerSource: string;
  requestId: string | null;
  episodeId: string | null;
  errorMessage: string | null;
  retryable: boolean;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
}

interface GenerationJobListResponse {
  fetchedAt: string;
  jobs: GenerationJobListItem[];
}

interface EpisodeVerificationRow {
  id: string;
  reddit_url_hash: string;
  generation_mode: string;
  voice_id: string;
  generation_model: string;
  generation_prompt_version: string;
  storage_bucket: string;
  storage_path: string | null;
  audio_mime_type: string;
  created_at: string;
}

interface AuthSession {
  accessToken: string;
  userId: string;
  authMode: "user" | "anonymous";
  anonymousDeviceId: string | null;
  cleanup: (() => Promise<void>) | null;
}

interface CliOptions {
  redditUrl: string | null;
  maxCandidates: number;
  minBodyChars: number;
  timeoutMs: number;
  pollStartMs: number;
  voiceId: string;
  local: boolean;
  subreddits: string[];
}

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36";
const DEFAULT_SUBREDDITS = [
  "AmItheAsshole",
  "relationship_advice",
  "tifu",
  "offmychest",
  "confessions",
];
const DEFAULT_MAX_CANDIDATES = 12;
const DEFAULT_MIN_BODY_CHARS = 500;
const DEFAULT_TIMEOUT_MS = 18 * 60 * 1000;
const DEFAULT_POLL_START_MS = 8_000;

function parseDotEnvValue(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith("\"") && trimmed.endsWith("\"")) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed.replace(/\s+#.*$/, "").trim();
}

function loadDotEnvFile(filePath: string): void {
  if (!fs.existsSync(filePath)) {
    return;
  }
  const source = fs.readFileSync(filePath, "utf8");
  const lines = source.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim().replace(/^export\s+/, "");
    if (trimmed.length === 0 || trimmed.startsWith("#")) {
      continue;
    }
    const separatorIndex = trimmed.indexOf("=");
    if (separatorIndex <= 0) {
      continue;
    }
    const key = trimmed.slice(0, separatorIndex).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
      continue;
    }
    const value = parseDotEnvValue(trimmed.slice(separatorIndex + 1));
    if (!Object.prototype.hasOwnProperty.call(process.env, key)) {
      process.env[key] = value;
    }
  }
}

function parseArgs(args: string[]): CliOptions {
  let redditUrl: string | null = null;
  let maxCandidates = DEFAULT_MAX_CANDIDATES;
  let minBodyChars = DEFAULT_MIN_BODY_CHARS;
  let timeoutMs = DEFAULT_TIMEOUT_MS;
  let pollStartMs = DEFAULT_POLL_START_MS;
  let voiceId = "Heart";
  let local = false;
  let subreddits = [...DEFAULT_SUBREDDITS];

  for (let index = 0; index < args.length; index += 1) {
    const token = args[index];
    if (!token) {
      continue;
    }
    if (token === "--local") {
      local = true;
      continue;
    }
    if (token === "--help" || token === "-h") {
      printUsage();
      process.exit(0);
    }

    const [flag, maybeInlineValue] = token.split("=", 2);
    const nextValue = maybeInlineValue ?? args[index + 1] ?? null;
    const consumeNext = maybeInlineValue === undefined && nextValue !== null;

    if (flag === "--reddit-url" && nextValue) {
      redditUrl = nextValue;
      if (consumeNext) {
        index += 1;
      }
      continue;
    }
    if (flag === "--voice-id" && nextValue) {
      voiceId = nextValue.trim();
      if (consumeNext) {
        index += 1;
      }
      continue;
    }
    if (flag === "--max-candidates" && nextValue) {
      maxCandidates = parsePositiveInteger(nextValue, "--max-candidates");
      if (consumeNext) {
        index += 1;
      }
      continue;
    }
    if (flag === "--min-body-chars" && nextValue) {
      minBodyChars = parsePositiveInteger(nextValue, "--min-body-chars");
      if (consumeNext) {
        index += 1;
      }
      continue;
    }
    if (flag === "--timeout-ms" && nextValue) {
      timeoutMs = parsePositiveInteger(nextValue, "--timeout-ms");
      if (consumeNext) {
        index += 1;
      }
      continue;
    }
    if (flag === "--poll-ms" && nextValue) {
      pollStartMs = parsePositiveInteger(nextValue, "--poll-ms");
      if (consumeNext) {
        index += 1;
      }
      continue;
    }
    if (flag === "--subreddits" && nextValue) {
      subreddits = parseSubreddits(nextValue);
      if (consumeNext) {
        index += 1;
      }
      continue;
    }
  }

  return {
    redditUrl,
    maxCandidates,
    minBodyChars,
    timeoutMs,
    pollStartMs,
    voiceId,
    local,
    subreddits,
  };
}

function printUsage(): void {
  process.stdout.write(
    [
      "Lemonfox generation-jobs critical E2E runner",
      "",
      "Usage:",
      "  npx tsx scripts/lemonfox-generation-jobs-e2e.ts [options]",
      "",
      "Options:",
      "  --reddit-url <url>       Use this Reddit URL instead of auto-discovery",
      "  --voice-id <voiceId>     Voice id to request (default: Heart)",
      `  --max-candidates <n>     Max auto-discovered candidate URLs (default: ${DEFAULT_MAX_CANDIDATES})`,
      `  --min-body-chars <n>     Min Reddit selftext chars for discovery (default: ${DEFAULT_MIN_BODY_CHARS})`,
      `  --timeout-ms <n>         Max job wait time in ms (default: ${DEFAULT_TIMEOUT_MS})`,
      `  --poll-ms <n>            Initial polling delay in ms (default: ${DEFAULT_POLL_START_MS})`,
      "  --subreddits <csv>       Discovery source subreddits",
      "  --local                  Target local Supabase URL (default uses remote URL from env)",
      "  -h, --help               Show help",
      "",
      "Env required:",
      "  EXPO_PUBLIC_SUPABASE_URL or SUPABASE_URL",
      "  EXPO_PUBLIC_SUPABASE_ANON_KEY or SUPABASE_ANON_KEY",
      "  SUPABASE_SECRET_KEY, SERVICE_ROLE_KEY, or SUPABASE_SERVICE_ROLE_KEY (for DB/storage verification)",
      "",
      "Optional auth env:",
      "  UAT_USER_EMAIL + UAT_USER_PASSWORD (uses password login)",
      "  UAT_ALLOW_EPHEMERAL_USER=1 enables seeded-user fallback if anonymous auth is unsuitable",
      "  UAT_PREFER_EPHEMERAL_USER=1 forces seeded-user fallback (requires UAT_ALLOW_EPHEMERAL_USER=1)",
      "  Otherwise anonymous sign-in is used with x-parsecast-anonymous-device-id.",
      "",
    ].join("\n")
  );
}

function parsePositiveInteger(raw: string, flag: string): number {
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`${flag} must be a positive integer.`);
  }
  return parsed;
}

function parseSubreddits(raw: string): string[] {
  const parsed = raw
    .split(",")
    .map((entry) => entry.trim().replace(/^r\//i, ""))
    .filter((entry) => /^[A-Za-z0-9_]{2,32}$/.test(entry));
  if (parsed.length === 0) {
    throw new Error("--subreddits produced no valid subreddit names.");
  }
  return [...new Set(parsed)];
}

function readEnvValue(names: string[]): string | null {
  for (const name of names) {
    const value = process.env[name];
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  }
  return null;
}

function isTruthyEnvValue(value: string | null): boolean {
  if (!value) {
    return false;
  }
  const normalized = value.trim().toLowerCase();
  return normalized === "1" || normalized === "true" || normalized === "yes" || normalized === "on";
}

function requireEnvValue(names: string[], label: string): string {
  const value = readEnvValue(names);
  if (!value) {
    throw new Error(`Missing ${label}. Checked: ${names.join(", ")}`);
  }
  return value;
}

function ensureAbsoluteUrl(input: string): URL {
  const trimmed = input.trim();
  if (trimmed.startsWith("/")) {
    return new URL(`https://www.reddit.com${trimmed}`);
  }
  if (/^(r\/|comments\/)/i.test(trimmed)) {
    return new URL(`https://www.reddit.com/${trimmed.replace(/^\/+/, "")}`);
  }
  const withProtocol =
    trimmed.includes("://")
      ? trimmed
      : trimmed.startsWith("reddit.com") ||
          trimmed.startsWith("www.reddit.com") ||
          trimmed.startsWith("old.reddit.com") ||
          trimmed.startsWith("m.reddit.com") ||
          trimmed.startsWith("new.reddit.com") ||
          trimmed.startsWith("redd.it") ||
          trimmed.startsWith("www.redd.it")
        ? `https://${trimmed}`
        : trimmed;
  return new URL(withProtocol);
}

function normalizeSubredditToken(raw: string): string | null {
  const cleaned = raw.trim().replace(/^r\//i, "");
  if (!/^[a-z0-9_]{2,32}$/i.test(cleaned)) {
    return null;
  }
  return cleaned.toLowerCase();
}

function normalizePostIdToken(raw: string): string | null {
  const cleaned = raw.trim().replace(/^t3_/i, "");
  if (!/^[a-z0-9]{3,32}$/i.test(cleaned)) {
    return null;
  }
  return cleaned.toLowerCase();
}

function normalizeRedditUrl(input: string): NormalizedRedditUrl {
  const barePostId = normalizePostIdToken(input.trim());
  if (barePostId) {
    return {
      canonicalUrl: `https://www.reddit.com/comments/${barePostId}/`,
      hashCanonicalUrl: `https://www.reddit.com/comments/${barePostId}/`,
      subreddit: null,
      postId: barePostId,
    };
  }

  const parsed = ensureAbsoluteUrl(input);
  const hostname = parsed.hostname.toLowerCase();
  const isShort = hostname === "redd.it" || hostname === "www.redd.it";
  const isRedditHost =
    isShort ||
    hostname === "reddit.com" ||
    hostname === "www.reddit.com" ||
    hostname === "old.reddit.com" ||
    hostname === "m.reddit.com" ||
    hostname === "new.reddit.com";

  if (!isRedditHost) {
    throw new Error("Only reddit.com or redd.it URLs are supported.");
  }

  const segments = parsed.pathname
    .split("/")
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0);
  const lowerSegments = segments.map((segment) => segment.toLowerCase());

  let subreddit: string | null = null;
  let postId: string | null = null;

  if (isShort) {
    postId = normalizePostIdToken(segments[0] ?? "");
  } else if (lowerSegments[0] === "r") {
    const parsedSubreddit = normalizeSubredditToken(segments[1] ?? "");
    if (parsedSubreddit) {
      subreddit = parsedSubreddit;
    }
    if (lowerSegments[2] === "comments") {
      postId = normalizePostIdToken(segments[3] ?? "");
    } else if (segments.length >= 3) {
      postId = normalizePostIdToken(segments[2] ?? "");
    }
  } else if (lowerSegments[0] === "comments") {
    postId = normalizePostIdToken(segments[1] ?? "");
  } else if (segments.length === 1) {
    postId = normalizePostIdToken(segments[0] ?? "");
  }

  if (!postId) {
    throw new Error("Could not extract a Reddit post id from the input URL.");
  }

  const canonicalUrl = subreddit
    ? `https://www.reddit.com/r/${subreddit}/comments/${postId}/`
    : `https://www.reddit.com/comments/${postId}/`;
  const hashCanonicalUrl = `https://www.reddit.com/comments/${postId}/`;

  return {
    canonicalUrl,
    hashCanonicalUrl,
    subreddit: subreddit ? `r/${subreddit}` : null,
    postId,
  };
}

function sha256Hex(input: string): string {
  return createHash("sha256").update(input).digest("hex");
}

function trimTrailingSlash(input: string): string {
  return input.endsWith("/") ? input.slice(0, -1) : input;
}

function browserHeaders(accept: string): Record<string, string> {
  return {
    "User-Agent": USER_AGENT,
    Accept: accept,
    "Accept-Language": "en-US,en;q=0.9",
    "Cache-Control": "max-age=0",
    "Sec-Ch-Ua":
      '"Not A(Brand";v="99", "Google Chrome";v="121", "Chromium";v="121"',
    "Sec-Ch-Ua-Mobile": "?0",
    "Sec-Ch-Ua-Platform": '"Windows"',
    "Sec-Fetch-Dest": accept.includes("html") ? "document" : "empty",
    "Sec-Fetch-Mode": accept.includes("html") ? "navigate" : "cors",
    "Sec-Fetch-Site": "none",
  };
}

async function fetchJson(url: string): Promise<unknown> {
  const response = await fetch(url, {
    method: "GET",
    headers: browserHeaders("application/json"),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} from ${url}`);
  }
  return response.json();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object";
}

function readString(record: Record<string, unknown>, key: string): string | null {
  const value = record[key];
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function readBoolean(record: Record<string, unknown>, key: string): boolean | null {
  const value = record[key];
  return typeof value === "boolean" ? value : null;
}

function readRecord(record: Record<string, unknown>, key: string): Record<string, unknown> | null {
  const value = record[key];
  return isRecord(value) ? value : null;
}

function extractListingPostRecords(payload: unknown): Array<Record<string, unknown>> {
  if (!isRecord(payload)) {
    return [];
  }
  const data = readRecord(payload, "data");
  if (!data) {
    return [];
  }
  const children = data.children;
  if (!Array.isArray(children)) {
    return [];
  }
  const records: Array<Record<string, unknown>> = [];
  for (const child of children) {
    if (!isRecord(child)) {
      continue;
    }
    const childData = readRecord(child, "data");
    if (childData) {
      records.push(childData);
    }
  }
  return records;
}

function extractFirstRedditPostData(payload: unknown): Record<string, unknown> | null {
  if (Array.isArray(payload)) {
    return extractListingPostRecords(payload[0])[0] ?? null;
  }
  return extractListingPostRecords(payload)[0] ?? null;
}

function parseInlineMediaHints(post: Record<string, unknown>): NonNullable<InlineRedditPayload["mediaHints"]> {
  const isSelf = readBoolean(post, "is_self") ?? false;
  const isVideo = readBoolean(post, "is_video") ?? false;
  const isGallery = readBoolean(post, "is_gallery") ?? false;
  const postHint = readString(post, "post_hint")?.toLowerCase() ?? null;
  const outboundUrl = readString(post, "url_overridden_by_dest") ?? readString(post, "url");
  const domain = readString(post, "domain") ?? undefined;

  const preview = readRecord(post, "preview");
  const previewImages = preview?.images;
  const hasPreviewImage = Array.isArray(previewImages) && previewImages.length > 0;

  const mediaMetadata = readRecord(post, "media_metadata");
  const hasMediaMetadata = Boolean(mediaMetadata && Object.keys(mediaMetadata).length > 0);

  const hasImage = postHint === "image" || hasPreviewImage || hasMediaMetadata;
  const hasVideo = isVideo || postHint === "hosted:video" || postHint === "rich:video";
  const hasGallery = isGallery || hasMediaMetadata;
  const isNsfw = readBoolean(post, "over_18") ?? false;

  if (isSelf) {
    return {
      mediaType: "self",
      hasMedia: false,
      hasImage: false,
      hasVideo: false,
      isNsfw,
      domain,
      outboundUrl: outboundUrl ?? undefined,
    };
  }
  if (hasVideo) {
    return {
      mediaType: "video",
      hasMedia: true,
      hasImage,
      hasVideo: true,
      isNsfw,
      domain,
      outboundUrl: outboundUrl ?? undefined,
    };
  }
  if (hasGallery) {
    return {
      mediaType: "gallery",
      hasMedia: true,
      hasImage: true,
      hasVideo: false,
      isNsfw,
      domain,
      outboundUrl: outboundUrl ?? undefined,
    };
  }
  if (hasImage) {
    return {
      mediaType: "image",
      hasMedia: true,
      hasImage: true,
      hasVideo: false,
      isNsfw,
      domain,
      outboundUrl: outboundUrl ?? undefined,
    };
  }
  if (postHint === "link" || Boolean(outboundUrl)) {
    return {
      mediaType: "link",
      hasMedia: true,
      hasImage: false,
      hasVideo: false,
      isNsfw,
      domain,
      outboundUrl: outboundUrl ?? undefined,
    };
  }

  return {
    mediaType: "unknown",
    hasMedia: Boolean(outboundUrl),
    hasImage: false,
    hasVideo: false,
    isNsfw,
    domain,
    outboundUrl: outboundUrl ?? undefined,
  };
}

async function fetchInlineRedditPayload(
  redditUrl: string
): Promise<{ normalized: NormalizedRedditUrl; payload: InlineRedditPayload }> {
  const normalized = normalizeRedditUrl(redditUrl);
  const redditJsonUrl = `${trimTrailingSlash(normalized.canonicalUrl)}.json?raw_json=1`;
  const rawPayload = await fetchJson(redditJsonUrl);
  const post = extractFirstRedditPostData(rawPayload);
  if (!post) {
    throw new Error(`Could not parse Reddit post JSON payload for ${normalized.canonicalUrl}`);
  }

  const title = readString(post, "title") ?? "Untitled Reddit post";
  const body = readString(post, "selftext") ?? title;
  const author = readString(post, "author") ?? "unknown";
  const sourcePostId = normalizePostIdToken(readString(post, "id") ?? normalized.postId) ?? normalized.postId;
  const subreddit =
    (() => {
      const fromPrefixed = normalizeSubredditToken(readString(post, "subreddit_name_prefixed") ?? "");
      if (fromPrefixed) {
        return `r/${fromPrefixed}`;
      }
      const fromRaw = normalizeSubredditToken(readString(post, "subreddit") ?? "");
      if (fromRaw) {
        return `r/${fromRaw}`;
      }
      return normalized.subreddit ?? "r/unknown";
    })();

  return {
    normalized,
    payload: {
      canonicalUrl: normalized.canonicalUrl,
      title,
      body,
      author,
      subreddit,
      sourcePostId,
      mediaHints: parseInlineMediaHints(post),
    },
  };
}

async function discoverRedditCandidates(
  subreddits: string[],
  maxCandidates: number,
  minBodyChars: number
): Promise<string[]> {
  const seenPostIds = new Set<string>();
  const candidates: string[] = [];

  for (const subreddit of subreddits) {
    if (candidates.length >= maxCandidates) {
      break;
    }
    const listingUrl = new URL(`https://www.reddit.com/r/${subreddit}/new.json`);
    listingUrl.searchParams.set("limit", "35");
    listingUrl.searchParams.set("raw_json", "1");

    let payload: unknown;
    try {
      payload = await fetchJson(listingUrl.toString());
    } catch (err) {
      const detail = err instanceof Error ? err.message : "Unknown error";
      process.stdout.write(`  [discovery] skipping r/${subreddit}: ${detail}\n`);
      continue;
    }

    const posts = extractListingPostRecords(payload);
    for (const post of posts) {
      if (candidates.length >= maxCandidates) {
        break;
      }
      if ((readBoolean(post, "over_18") ?? false) === true) {
        continue;
      }
      const selfText = readString(post, "selftext") ?? "";
      if (selfText.length < minBodyChars) {
        continue;
      }
      const permalink = readString(post, "permalink");
      if (!permalink) {
        continue;
      }
      const sourcePostId = normalizePostIdToken(readString(post, "id") ?? "");
      if (!sourcePostId || seenPostIds.has(sourcePostId)) {
        continue;
      }

      const candidateUrl = `https://www.reddit.com${permalink.startsWith("/") ? permalink : `/${permalink}`}`;
      try {
        normalizeRedditUrl(candidateUrl);
      } catch {
        continue;
      }

      seenPostIds.add(sourcePostId);
      candidates.push(candidateUrl);
    }
  }

  if (candidates.length === 0) {
    throw new Error(
      "No Reddit discovery candidates met the filters. Use --reddit-url or lower --min-body-chars."
    );
  }

  return candidates.slice(0, maxCandidates);
}

async function createEphemeralUserSession(params: {
  supabaseUrl: string;
  supabaseAnonKey: string;
  serviceRoleKey: string;
  deviceId: string;
}): Promise<AuthSession> {
  const authClient = createClient(params.supabaseUrl, params.supabaseAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  const adminClient = createClient(params.supabaseUrl, params.serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  const generatedEmail = `lemonfox-e2e-${Date.now()}-${randomUUID().slice(0, 8)}@parsecast.test`;
  const generatedPassword = `Pc!${randomUUID()}Aa1`;
  const { data: createdUserData, error: createUserError } = await adminClient.auth.admin.createUser({
    email: generatedEmail,
    password: generatedPassword,
    email_confirm: true,
  });
  const createdUser = createdUserData.user;
  if (createUserError || !createdUser) {
    throw new Error(
      `Failed to create ephemeral UAT user: ${createUserError?.message ?? "unknown error"}`
    );
  }

  const { error: ensureProfileError } = await adminClient.from("profiles").upsert(
    {
      id: createdUser.id,
      role: "user",
      is_premium: true,
      plan_tier: "pro",
      subscription_credits: 75,
      trial_generations_remaining: 0,
      premium_expires_at: "2099-01-01T00:00:00.000Z",
    },
    { onConflict: "id" }
  );
  if (ensureProfileError) {
    throw new Error(`Failed to ensure profile row for ephemeral user: ${ensureProfileError.message}`);
  }

  const { error: ensureQuotaError } = await adminClient.rpc("ensure_user_quota_row", {
    p_user_id: createdUser.id,
  });
  if (ensureQuotaError) {
    throw new Error(`Failed to ensure user_quotas row for ephemeral user: ${ensureQuotaError.message}`);
  }

  const { error: setQuotaError } = await adminClient
    .from("user_quotas")
    .update({
      subscription_credits: 75,
      trial_generations_remaining: 75,
      credit_balance: 75,
      pro_generations_used: 0,
    })
    .eq("user_id", createdUser.id);
  if (setQuotaError) {
    throw new Error(`Failed to grant quota to ephemeral user: ${setQuotaError.message}`);
  }

  const { data, error } = await authClient.auth.signInWithPassword({
    email: generatedEmail,
    password: generatedPassword,
  });
  if (error || !data.session || !data.user) {
    throw new Error(`Ephemeral user sign-in failed: ${error?.message ?? "unknown error"}`);
  }
  return {
    accessToken: data.session.access_token,
    userId: data.user.id,
    authMode: "user",
    anonymousDeviceId: params.deviceId,
    cleanup: async () => {
      await adminClient.auth.admin.deleteUser(createdUser.id);
    },
  };
}

async function createAuthSession(params: {
  supabaseUrl: string;
  supabaseAnonKey: string;
  serviceRoleKey: string;
}): Promise<AuthSession> {
  const authClient = createClient(params.supabaseUrl, params.supabaseAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  const deviceId = readEnvValue(["UAT_DEVICE_ID", "UAT_ANON_DEVICE_ID"]) ?? randomUUID();
  const email = readEnvValue(["UAT_USER_EMAIL"]);
  const password = readEnvValue(["UAT_USER_PASSWORD"]);
  if (email && password) {
    const { data, error } = await authClient.auth.signInWithPassword({ email, password });
    if (error || !data.session || !data.user) {
      throw new Error(`UAT user sign-in failed: ${error?.message ?? "unknown error"}`);
    }
    return {
      accessToken: data.session.access_token,
      userId: data.user.id,
      authMode: "user",
      anonymousDeviceId: deviceId,
      cleanup: null,
    };
  }

  const allowEphemeralFallback = isTruthyEnvValue(readEnvValue(["UAT_ALLOW_EPHEMERAL_USER"]));
  const preferEphemeralFallback = isTruthyEnvValue(readEnvValue(["UAT_PREFER_EPHEMERAL_USER"]));

  if (!preferEphemeralFallback) {
    const { data, error } = await authClient.auth.signInAnonymously();
    if (!error && data.session && data.user) {
      return {
        accessToken: data.session.access_token,
        userId: data.user.id,
        authMode: "anonymous",
        anonymousDeviceId: deviceId,
        cleanup: null,
      };
    }

    if (!allowEphemeralFallback) {
      throw new Error(
        `Anonymous sign-in failed: ${error?.message ?? "unknown error"}. Set UAT_ALLOW_EPHEMERAL_USER=1 to allow an ephemeral user fallback.`
      );
    }
  } else if (!allowEphemeralFallback) {
    throw new Error(
      "UAT_PREFER_EPHEMERAL_USER=1 requires UAT_ALLOW_EPHEMERAL_USER=1."
    );
  }

  return createEphemeralUserSession({
    supabaseUrl: params.supabaseUrl,
    supabaseAnonKey: params.supabaseAnonKey,
    serviceRoleKey: params.serviceRoleKey,
    deviceId,
  });
}

function parseJson(text: string): unknown {
  if (text.trim().length === 0) {
    return null;
  }
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function describeErrorPayload(payload: unknown): string {
  if (!payload) {
    return "No response payload.";
  }
  if (typeof payload === "string") {
    return payload;
  }
  if (isRecord(payload)) {
    const detail = readString(payload, "detail");
    const title = readString(payload, "title");
    if (title && detail) {
      return `${title}: ${detail}`;
    }
    return title ?? detail ?? JSON.stringify(payload);
  }
  return JSON.stringify(payload);
}

async function callGenerationJobs<T>(params: {
  supabaseUrl: string;
  accessToken: string;
  anonymousDeviceId: string | null;
  body: Record<string, unknown>;
}): Promise<T> {
  const response = await fetch(`${trimTrailingSlash(params.supabaseUrl)}/functions/v1/generation-jobs`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      "Content-Type": "application/json",
      ...(params.anonymousDeviceId ? { "x-parsecast-anonymous-device-id": params.anonymousDeviceId } : {}),
    },
    body: JSON.stringify(params.body),
    signal: AbortSignal.timeout(30_000),
  });

  const raw = await response.text();
  const parsed = parseJson(raw);
  if (!response.ok) {
    throw new Error(`generation-jobs returned ${response.status}: ${describeErrorPayload(parsed)}`);
  }
  return parsed as T;
}

async function pollForJobCompletion(params: {
  supabaseUrl: string;
  accessToken: string;
  anonymousDeviceId: string | null;
  jobId: string;
  timeoutMs: number;
  pollStartMs: number;
}): Promise<GenerationJobListItem> {
  const startedAt = Date.now();
  const timeoutAt = startedAt + params.timeoutMs;
  let nextPollMs = params.pollStartMs;
  let polls = 0;

  while (Date.now() < timeoutAt) {
    polls += 1;
    const listResponse = await callGenerationJobs<GenerationJobListResponse>({
      supabaseUrl: params.supabaseUrl,
      accessToken: params.accessToken,
      anonymousDeviceId: params.anonymousDeviceId,
      body: {
        mode: "list",
        statuses: ["pending", "in_progress", "succeeded", "failed"],
        limit: 50,
      },
    });

    const job = listResponse.jobs.find((item) => item.id === params.jobId);
    if (job?.status === "failed") {
      throw new Error(
        `Job ${params.jobId} failed${job.errorMessage ? `: ${job.errorMessage}` : "."}`
      );
    }
    if (job?.status === "succeeded") {
      if (!job.episodeId) {
        throw new Error(`Job ${params.jobId} succeeded without an episodeId.`);
      }
      process.stdout.write(
        `[poll ${polls}] succeeded job=${job.id} episode=${job.episodeId} elapsedMs=${Date.now() - startedAt}\n`
      );
      return job;
    }

    process.stdout.write(
      `[poll ${polls}] waiting job=${params.jobId} status=${job?.status ?? "missing"} elapsedMs=${Date.now() - startedAt}\n`
    );
    await new Promise<void>((resolve) => {
      setTimeout(resolve, nextPollMs);
    });
    nextPollMs = Math.min(Math.floor(nextPollMs * 1.35), 30_000);
  }

  throw new Error(`Timed out waiting for job ${params.jobId} after ${params.timeoutMs}ms.`);
}

async function verifyEpisodeAndStorage(params: {
  serviceClient: ReturnType<typeof createClient>;
  episodeId: string;
  expectedVoiceId: string;
  expectedHash: string;
}): Promise<{ episode: EpisodeVerificationRow; audioBytes: number }> {
  const { data: episode, error: episodeError } = await params.serviceClient
    .from("episodes")
    .select(
      "id, reddit_url_hash, generation_mode, voice_id, generation_model, generation_prompt_version, storage_bucket, storage_path, audio_mime_type, created_at"
    )
    .eq("id", params.episodeId)
    .limit(1)
    .maybeSingle<EpisodeVerificationRow>();

  if (episodeError) {
    throw new Error(`Failed to query episodes row: ${episodeError.message}`);
  }
  if (!episode) {
    throw new Error(`No episode row found for id ${params.episodeId}.`);
  }
  if (episode.generation_mode !== "narration") {
    throw new Error(`Expected generation_mode narration, got ${episode.generation_mode}.`);
  }
  if (episode.voice_id !== params.expectedVoiceId) {
    throw new Error(`Expected voice_id ${params.expectedVoiceId}, got ${episode.voice_id}.`);
  }
  if (episode.reddit_url_hash !== params.expectedHash) {
    throw new Error(
      `Expected reddit_url_hash ${params.expectedHash}, got ${episode.reddit_url_hash}.`
    );
  }
  if (!episode.generation_model || !episode.generation_prompt_version) {
    throw new Error("Episode row missing generation model or prompt version metadata.");
  }
  if (!episode.storage_bucket || !episode.storage_path) {
    throw new Error("Episode row missing storage bucket/path metadata.");
  }

  const { data: audioBlob, error: audioError } = await params.serviceClient.storage
    .from(episode.storage_bucket)
    .download(episode.storage_path);

  if (audioError) {
    throw new Error(`Failed to download audio object: ${audioError.message}`);
  }
  const audioBytes = (await audioBlob.arrayBuffer()).byteLength;
  if (audioBytes <= 0) {
    throw new Error("Audio object is empty (0 bytes).");
  }

  return { episode, audioBytes };
}

async function run(): Promise<void> {
  loadDotEnvFile(path.resolve(process.cwd(), ".env.local"));
  loadDotEnvFile(path.resolve(process.cwd(), ".env"));

  const options = parseArgs(process.argv.slice(2));

  const supabaseUrl = options.local
    ? readEnvValue(["SUPABASE_URL", "EXPO_PUBLIC_SUPABASE_URL"]) ?? "http://127.0.0.1:54321"
    : requireEnvValue(["SUPABASE_URL", "EXPO_PUBLIC_SUPABASE_URL"], "Supabase URL");
  const supabaseAnonKey = requireEnvValue(
    ["SUPABASE_ANON_KEY", "EXPO_PUBLIC_SUPABASE_ANON_KEY"],
    "Supabase anon key"
  );
  const serviceRoleKey = requireEnvValue(
    ["SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEY", "SERVICE_ROLE_KEY"],
    "Supabase service role key"
  );

  const authSession = await createAuthSession({ supabaseUrl, supabaseAnonKey, serviceRoleKey });
  const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  try {
    const redditCandidates =
      options.redditUrl !== null
        ? [options.redditUrl]
        : await discoverRedditCandidates(
            options.subreddits,
            options.maxCandidates,
            options.minBodyChars
          );

    process.stdout.write(
      [
        "Starting Lemonfox critical generation-jobs E2E run",
        `  target: ${options.local ? "local" : "remote"} (${supabaseUrl})`,
        `  authMode: ${authSession.authMode}`,
        `  userId: ${authSession.userId}`,
        `  voiceId: ${options.voiceId}`,
        `  candidateCount: ${redditCandidates.length}`,
        "",
      ].join("\n")
    );

    const skipped: string[] = [];

    for (let index = 0; index < redditCandidates.length; index += 1) {
      const redditUrl = redditCandidates[index];
      if (!redditUrl) {
        continue;
      }
      const requestId = `lemonfox-e2e-${Date.now()}-${index + 1}`;
      process.stdout.write(`\n[candidate ${index + 1}/${redditCandidates.length}] ${redditUrl}\n`);

      let inlineData: Awaited<ReturnType<typeof fetchInlineRedditPayload>>;
      try {
        inlineData = await fetchInlineRedditPayload(redditUrl);
      } catch (error) {
        const detail = error instanceof Error ? error.message : "Unknown Reddit payload error.";
        skipped.push(`${redditUrl} -> reddit-payload-error: ${detail}`);
        process.stdout.write(`  skip: ${detail}\n`);
        continue;
      }

      const expectedHash = sha256Hex(inlineData.normalized.hashCanonicalUrl);
      const submitBody = {
        mode: "submit",
        redditUrl,
        voiceId: options.voiceId,
        generationMode: "narration",
        triggerSource: "home",
        requestId,
        reddit: inlineData.payload,
      };

      let submitResponse: GenerationJobSubmitResponse;
      try {
        submitResponse = await callGenerationJobs<GenerationJobSubmitResponse>({
          supabaseUrl,
          accessToken: authSession.accessToken,
          anonymousDeviceId: authSession.anonymousDeviceId,
          body: submitBody,
        });
      } catch (error) {
        const detail = error instanceof Error ? error.message : "Unknown submit failure.";
        skipped.push(`${redditUrl} -> submit-error: ${detail}`);
        process.stdout.write(`  skip: ${detail}\n`);
        continue;
      }

      if (submitResponse.outcome === "cache_reused") {
        const detail = submitResponse.detail ?? "cache_reused";
        skipped.push(`${redditUrl} -> cache_reused: ${detail}`);
        process.stdout.write(`  skip: cache_reused (${detail})\n`);
        continue;
      }
      if (submitResponse.outcome === "voice_variant_confirmation_required") {
        const detail = submitResponse.detail ?? "voice_variant_confirmation_required";
        skipped.push(`${redditUrl} -> voice_variant_confirmation_required: ${detail}`);
        process.stdout.write(`  skip: voice variant confirmation required (${detail})\n`);
        continue;
      }

      process.stdout.write(
        `  queued: job=${submitResponse.job.id} requestId=${submitResponse.requestId}\n`
      );

      const completedJob = await pollForJobCompletion({
        supabaseUrl,
        accessToken: authSession.accessToken,
        anonymousDeviceId: authSession.anonymousDeviceId,
        jobId: submitResponse.job.id,
        timeoutMs: options.timeoutMs,
        pollStartMs: options.pollStartMs,
      });

      const verified = await verifyEpisodeAndStorage({
        serviceClient,
        episodeId: completedJob.episodeId as string,
        expectedVoiceId: options.voiceId,
        expectedHash,
      });

      process.stdout.write(
        `\nPASS: Lemonfox critical E2E succeeded for ${redditUrl}\n`
      );
      process.stdout.write(
        `${JSON.stringify(
          {
            requestId: submitResponse.requestId,
            redditUrl,
            canonicalUrl: inlineData.normalized.canonicalUrl,
            canonicalHashUrl: inlineData.normalized.hashCanonicalUrl,
            expectedRedditHash: expectedHash,
            jobId: completedJob.id,
            jobStatus: completedJob.status,
            episodeId: completedJob.episodeId,
            episode: {
              generationMode: verified.episode.generation_mode,
              voiceId: verified.episode.voice_id,
              generationModel: verified.episode.generation_model,
              generationPromptVersion: verified.episode.generation_prompt_version,
              storageBucket: verified.episode.storage_bucket,
              storagePath: verified.episode.storage_path,
              audioMimeType: verified.episode.audio_mime_type,
              createdAt: verified.episode.created_at,
            },
            storageAudioBytes: verified.audioBytes,
            authMode: authSession.authMode,
            anonymousDeviceIdUsed: authSession.anonymousDeviceId,
          },
          null,
          2
        )}\n`
      );
      return;
    }

    throw new Error(
      [
        "No candidate produced a newly queued Lemonfox narration episode.",
        skipped.length > 0 ? "Attempts:" : "",
        ...skipped.map((line) => `- ${line}`),
      ]
        .filter((line) => line.length > 0)
        .join("\n")
    );
  } finally {
    if (authSession.cleanup) {
      await authSession.cleanup();
    }
  }
}

void run().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`\nFAIL: ${message}\n`);
  process.exit(1);
});
