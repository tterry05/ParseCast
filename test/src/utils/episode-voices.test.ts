import { describe, it, expect } from "@jest/globals";

import type { Episode } from "@/src/types";
import {
  getAvailableVoicesFromEpisode,
  hasMultipleVoices,
  getVoiceRoleLabel,
  formatAvailableVoices,
} from "@/src/utils/episode-voices";

describe("episode-voices utilities", () => {
  describe("getAvailableVoicesFromEpisode", () => {
    it("should return single voice for narration episodes", () => {
      const episode: Episode = {
        id: "ep1",
        redditUrl: "https://reddit.com/r/test/comments/123",
        redditUrlHash: "abc123",
        subreddit: "r/test",
        title: "Test Story",
        sourcePostId: "123",
        sourceAuthor: "author",
        audioUrl: "https://example.com/audio.wav",
        audioMimeType: "audio/wav",
        durationSeconds: 100,
        voiceId: "Puck",
        generationMode: "narration",
        podcastHostVoiceId: null,
        podcastGuestVoiceId: null,
        generationModel: "test",
        generationPromptVersion: "v1",
        createdAt: "2024-01-01T00:00:00Z",
      };

      const voices = getAvailableVoicesFromEpisode(episode);

      expect(voices).toHaveLength(1);
      expect(voices[0]?.voiceId).toBe("Puck");
      expect(voices[0]?.role).toBe("narration");
    });

    it("should handle null podcast host voice with fallback to voiceId", () => {
      const episode: Episode = {
        id: "ep-null-host",
        redditUrl: "https://reddit.com/r/test/comments/null-host",
        redditUrlHash: "null-host-hash",
        subreddit: "r/test",
        title: "Podcast with Null Host",
        sourcePostId: "null-host",
        sourceAuthor: "author",
        audioUrl: "https://example.com/audio.wav",
        audioMimeType: "audio/wav",
        durationSeconds: 200,
        voiceId: "Puck",
        generationMode: "podcast",
        podcastHostVoiceId: null,
        podcastGuestVoiceId: "Kore",
        generationModel: "test",
        generationPromptVersion: "v2-podcast",
        createdAt: "2024-01-02T00:00:00Z",
      };

      const voices = getAvailableVoicesFromEpisode(episode);

      expect(voices).toHaveLength(2);
      expect(voices[0]?.voiceId).toBe("Puck");
      expect(voices[0]?.role).toBe("host");
      expect(voices[1]?.voiceId).toBe("Kore");
      expect(voices[1]?.role).toBe("guest");
    });

    it("should handle null podcast guest voice with fallback to voiceId", () => {
      const episode: Episode = {
        id: "ep-null-guest",
        redditUrl: "https://reddit.com/r/test/comments/null-guest",
        redditUrlHash: "null-guest-hash",
        subreddit: "r/test",
        title: "Podcast with Null Guest",
        sourcePostId: "null-guest",
        sourceAuthor: "author",
        audioUrl: "https://example.com/audio.wav",
        audioMimeType: "audio/wav",
        durationSeconds: 200,
        voiceId: "Puck",
        generationMode: "podcast",
        podcastHostVoiceId: "Kore",
        podcastGuestVoiceId: null,
        generationModel: "test",
        generationPromptVersion: "v2-podcast",
        createdAt: "2024-01-02T00:00:00Z",
      };

      const voices = getAvailableVoicesFromEpisode(episode);

      expect(voices).toHaveLength(2);
      expect(voices[0]?.voiceId).toBe("Kore");
      expect(voices[0]?.role).toBe("host");
      expect(voices[1]?.voiceId).toBe("Puck");
      expect(voices[1]?.role).toBe("guest");
    });

    it("should handle both null podcast voices with fallback to voiceId (single voice result)", () => {
      const episode: Episode = {
        id: "ep-both-null",
        redditUrl: "https://reddit.com/r/test/comments/both-null",
        redditUrlHash: "both-null-hash",
        subreddit: "r/test",
        title: "Podcast with Both Null Voices",
        sourcePostId: "both-null",
        sourceAuthor: "author",
        audioUrl: "https://example.com/audio.wav",
        audioMimeType: "audio/wav",
        durationSeconds: 200,
        voiceId: "Puck",
        generationMode: "podcast",
        podcastHostVoiceId: null,
        podcastGuestVoiceId: null,
        generationModel: "test",
        generationPromptVersion: "v2-podcast",
        createdAt: "2024-01-02T00:00:00Z",
      };

      const voices = getAvailableVoicesFromEpisode(episode);

      // Should return only host voice since guest would be same
      expect(voices).toHaveLength(1);
      expect(voices[0]?.voiceId).toBe("Puck");
      expect(voices[0]?.role).toBe("host");
    });
  });

  describe("hasMultipleVoices", () => {
    it("should return false for narration episodes", () => {
      const episode: Episode = {
        id: "ep1",
        redditUrl: "https://reddit.com/r/test/comments/123",
        redditUrlHash: "abc123",
        subreddit: "r/test",
        title: "Test Story",
        sourcePostId: "123",
        sourceAuthor: "author",
        audioUrl: "https://example.com/audio.wav",
        audioMimeType: "audio/wav",
        durationSeconds: 100,
        voiceId: "Puck",
        generationMode: "narration",
        podcastHostVoiceId: null,
        podcastGuestVoiceId: null,
        generationModel: "test",
        generationPromptVersion: "v1",
        createdAt: "2024-01-01T00:00:00Z",
      };

      expect(hasMultipleVoices(episode)).toBe(false);
    });

    it("should return true for podcast episodes with different host and guest voices", () => {
      const episode: Episode = {
        id: "ep2",
        redditUrl: "https://reddit.com/r/test/comments/456",
        redditUrlHash: "def456",
        subreddit: "r/test",
        title: "Test Podcast",
        sourcePostId: "456",
        sourceAuthor: "author2",
        audioUrl: "https://example.com/audio2.wav",
        audioMimeType: "audio/wav",
        durationSeconds: 200,
        voiceId: "Puck",
        generationMode: "podcast",
        podcastHostVoiceId: "Puck",
        podcastGuestVoiceId: "Kore",
        generationModel: "test",
        generationPromptVersion: "v2-podcast",
        createdAt: "2024-01-02T00:00:00Z",
      };

      expect(hasMultipleVoices(episode)).toBe(true);
    });

    it("should return false for podcast episodes with same host and guest voices", () => {
      const episode: Episode = {
        id: "ep3",
        redditUrl: "https://reddit.com/r/test/comments/789",
        redditUrlHash: "ghi789",
        subreddit: "r/test",
        title: "Test Podcast Single Voice",
        sourcePostId: "789",
        sourceAuthor: "author3",
        audioUrl: "https://example.com/audio3.wav",
        audioMimeType: "audio/wav",
        durationSeconds: 150,
        voiceId: "Puck",
        generationMode: "podcast",
        podcastHostVoiceId: "Puck",
        podcastGuestVoiceId: "Puck",
        generationModel: "test",
        generationPromptVersion: "v2-podcast",
        createdAt: "2024-01-03T00:00:00Z",
      };

      expect(hasMultipleVoices(episode)).toBe(false);
    });

    it("should return true for podcast with null host but different guest voice (fallback case)", () => {
      const episode: Episode = {
        id: "ep-null-host-multi",
        redditUrl: "https://reddit.com/r/test/comments/null-host-multi",
        redditUrlHash: "null-host-multi-hash",
        subreddit: "r/test",
        title: "Podcast with Null Host, Different Guest",
        sourcePostId: "null-host-multi",
        sourceAuthor: "author",
        audioUrl: "https://example.com/audio.wav",
        audioMimeType: "audio/wav",
        durationSeconds: 200,
        voiceId: "Puck",
        generationMode: "podcast",
        podcastHostVoiceId: null,
        podcastGuestVoiceId: "Kore",
        generationModel: "test",
        generationPromptVersion: "v2-podcast",
        createdAt: "2024-01-02T00:00:00Z",
      };

      expect(hasMultipleVoices(episode)).toBe(true);
    });

    it("should return false for podcast with both null voices (fallback to same voiceId)", () => {
      const episode: Episode = {
        id: "ep-both-null-single",
        redditUrl: "https://reddit.com/r/test/comments/both-null-single",
        redditUrlHash: "both-null-single-hash",
        subreddit: "r/test",
        title: "Podcast with Both Null, Fallback to Single",
        sourcePostId: "both-null-single",
        sourceAuthor: "author",
        audioUrl: "https://example.com/audio.wav",
        audioMimeType: "audio/wav",
        durationSeconds: 200,
        voiceId: "Puck",
        generationMode: "podcast",
        podcastHostVoiceId: null,
        podcastGuestVoiceId: null,
        generationModel: "test",
        generationPromptVersion: "v2-podcast",
        createdAt: "2024-01-02T00:00:00Z",
      };

      expect(hasMultipleVoices(episode)).toBe(false);
    });
  });

  describe("getVoiceRoleLabel", () => {
    it("should return appropriate labels for each role", () => {
      expect(getVoiceRoleLabel("narration")).toBe("Narrator");
      expect(getVoiceRoleLabel("host")).toBe("Host");
      expect(getVoiceRoleLabel("guest")).toBe("Guest");
    });
  });

  describe("formatAvailableVoices", () => {
    it("should format single narration voice", () => {
      const episode: Episode = {
        id: "ep1",
        redditUrl: "https://reddit.com/r/test/comments/123",
        redditUrlHash: "abc123",
        subreddit: "r/test",
        title: "Test Story",
        sourcePostId: "123",
        sourceAuthor: "author",
        audioUrl: "https://example.com/audio.wav",
        audioMimeType: "audio/wav",
        durationSeconds: 100,
        voiceId: "Puck",
        generationMode: "narration",
        podcastHostVoiceId: null,
        podcastGuestVoiceId: null,
        generationModel: "test",
        generationPromptVersion: "v1",
        createdAt: "2024-01-01T00:00:00Z",
      };

      expect(formatAvailableVoices(episode)).toBe("Puck");
    });

    it("should format multi-voice podcast episodes", () => {
      const episode: Episode = {
        id: "ep2",
        redditUrl: "https://reddit.com/r/test/comments/456",
        redditUrlHash: "def456",
        subreddit: "r/test",
        title: "Test Podcast",
        sourcePostId: "456",
        sourceAuthor: "author2",
        audioUrl: "https://example.com/audio2.wav",
        audioMimeType: "audio/wav",
        durationSeconds: 200,
        voiceId: "Puck",
        generationMode: "podcast",
        podcastHostVoiceId: "Puck",
        podcastGuestVoiceId: "Kore",
        generationModel: "test",
        generationPromptVersion: "v2-podcast",
        createdAt: "2024-01-02T00:00:00Z",
      };

      expect(formatAvailableVoices(episode)).toBe("Puck & Kore");
    });
  });
});
