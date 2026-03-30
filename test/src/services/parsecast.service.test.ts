jest.mock("@/src/services/supabase", () => ({
  supabase: {
    auth: {},
    from: jest.fn(),
    functions: {
      invoke: jest.fn(),
    },
  },
}));

jest.mock("@/src/services/anonymous-device.service", () => ({
  buildAnonymousDeviceHeader: jest.fn(async () => ({})),
}));

import { getSupportedVoices, mapEpisodeRow, mapProfileRow } from "../../../src/services/parsecast.service";
import type { EpisodeRow, ProfileRow } from "../../../src/types/supabase";

function createEpisodeRow(overrides: Partial<EpisodeRow> = {}): EpisodeRow {
  return {
    id: "episode-1",
    reddit_url: "https://www.reddit.com/r/reactnative/comments/abc123/post/",
    reddit_url_hash: "hash-abc123",
    subreddit: "r/reactnative",
    title: "Great React Native Post",
    source_post_id: "abc123",
    source_author: "author_1",
    audio_url: "https://example.com/audio/episode-1.mp3",
    audio_mime_type: "audio/mpeg",
    duration_seconds: 215,
    voice_id: "Puck",
    generation_model: "gemini-2.5-flash-preview-tts",
    generation_prompt_version: "v1",
    content_fingerprint: "fingerprint-1",
    cache_hit_count: 3,
    created_at: "2026-01-05T00:00:00.000Z",
    ...overrides,
  };
}

function createProfileRow(overrides: Partial<ProfileRow> = {}): ProfileRow {
  return {
    id: "user-1",
    role: "user",
    plan_tier: "free",
    daily_count: 2,
    daily_limit: 5,
    daily_chars_used: 4000,
    daily_char_limit: 20000,
    ad_reward_chars: 0,
    ad_reward_counter: 0,
    last_reset_at: "2026-01-05T00:00:00.000Z",
    ads_impression_count: 0,
    interstitial_counter: 0,
    library_item_count: 7,
    total_downloads_bytes: 1024,
    preferred_voice: null,
    preferred_playback_speed: null,
    preferred_audio_quality: null,
    download_quota_bytes: 50_000_000,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-05T00:00:00.000Z",
    ...overrides,
  };
}

describe("mapEpisodeRow", () => {
  it("maps episode rows from database shape to domain shape", () => {
    const row = createEpisodeRow({
      source_post_id: null,
      duration_seconds: null,
    });

    const mapped = mapEpisodeRow(row);

    expect(mapped).toEqual({
      id: row.id,
      redditUrl: row.reddit_url,
      redditUrlHash: row.reddit_url_hash,
      subreddit: row.subreddit,
      title: row.title,
      sourcePostId: row.source_post_id,
      sourceAuthor: row.source_author,
      audioUrl: row.audio_url,
      audioMimeType: row.audio_mime_type,
      durationSeconds: row.duration_seconds,
      voiceId: row.voice_id,
      generationModel: row.generation_model,
      generationPromptVersion: row.generation_prompt_version,
      createdAt: row.created_at,
    });
  });
});

describe("mapProfileRow", () => {
  it("maps profile rows and computes quota fields", () => {
    const row = createProfileRow({
      role: "admin",
      daily_count: 3,
      daily_limit: 10,
      daily_chars_used: 9_000,
      daily_char_limit: 20_000,
      ad_reward_chars: 8_000,
      ad_reward_counter: 1,
      preferred_voice: "Nova",
      preferred_playback_speed: 1.25,
      preferred_audio_quality: "high",
    });

    const mapped = mapProfileRow(row);

    expect(mapped).toMatchObject({
      id: row.id,
      role: "admin",
      planTier: row.plan_tier,
      dailyCount: row.daily_count,
      dailyLimit: row.daily_limit,
      dailyCharsUsed: row.daily_chars_used,
      dailyCharLimit: row.daily_char_limit,
      adRewardChars: row.ad_reward_chars,
      adRewardCounter: row.ad_reward_counter,
      lastResetAt: row.last_reset_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      libraryItemCount: row.library_item_count,
      totalDownloadsBytes: row.total_downloads_bytes,
      preferredVoice: row.preferred_voice,
      preferredPlaybackSpeed: 1.25,
      preferredAudioQuality: "high",
      downloadQuotaBytes: row.download_quota_bytes,
      quota: {
        charsUsedToday: row.daily_chars_used,
        baseCharLimit: row.daily_char_limit,
        adRewardChars: row.ad_reward_chars,
        totalBudgetChars: row.daily_char_limit + row.ad_reward_chars,
        remainingChars: row.daily_char_limit + row.ad_reward_chars - row.daily_chars_used,
        resetAt: row.last_reset_at,
      },
    });
  });

  it.each(["owner", "admin"] as const)("keeps privileged role mapping for %s", (role) => {
    const row = createProfileRow({ role });

    expect(mapProfileRow(row).role).toBe(role);
  });

  it("falls back unknown roles to user for runtime safety", () => {
    const rowWithUnknownRole = {
      ...createProfileRow(),
      role: "super-admin",
    } as unknown as ProfileRow;

    expect(mapProfileRow(rowWithUnknownRole).role).toBe("user");
  });

  it("clamps quota remaining to zero when usage exceeds limit", () => {
    const row = createProfileRow({
      daily_chars_used: 30_000,
      daily_char_limit: 20_000,
      ad_reward_chars: 5_000,
    });

    expect(mapProfileRow(row).quota.remainingChars).toBe(0);
  });

  it("applies defaults when nullable preference columns are unset", () => {
    const row = createProfileRow({
      preferred_playback_speed: null,
      preferred_audio_quality: null,
    });

    const mapped = mapProfileRow(row);
    expect(mapped.preferredPlaybackSpeed).toBe(1);
    expect(mapped.preferredAudioQuality).toBe("standard");
  });
});

describe("getSupportedVoices", () => {
  it("returns the supported product voice ids", () => {
    expect(getSupportedVoices()).toEqual(["Puck", "Kore", "Lapetus", "Sulafat", "Umbriel"]);
  });
});
