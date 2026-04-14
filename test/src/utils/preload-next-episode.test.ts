import type { Episode } from "@/src/types/episode";
import { preloadNextEpisodeAudio, resetPreloadState } from "@/src/utils/preload-next-episode";

const baseEpisode: Episode = {
  id: "episode-1",
  redditUrl: "https://www.reddit.com/r/reactnative/comments/abc123/first/",
  redditUrlHash: "hash-1",
  subreddit: "r/reactnative",
  title: "Episode One",
  sourcePostId: "abc123",
  sourceAuthor: "author-1",
  audioUrl: "https://cdn.example.com/audio/episode-1.mp3",
  audioMimeType: "audio/mpeg",
  durationSeconds: 120,
  voiceId: "Puck",
  generationMode: "narration",
  podcastHostVoiceId: null,
  podcastGuestVoiceId: null,
  generationModel: "gemini-2.5-flash",
  generationPromptVersion: "v1",
  createdAt: "2026-01-01T00:00:00.000Z",
};

describe("preload-next-episode", () => {
  const originalFetch = global.fetch;
  const fetchMock = jest.fn();

  beforeEach(() => {
    resetPreloadState();
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({
      ok: true,
      status: 206,
    } as Response);
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("preloads the next remote episode while playback is active", async () => {
    const nextEpisode: Episode = {
      ...baseEpisode,
      id: "episode-2",
      audioUrl: "https://cdn.example.com/audio/episode-2.mp3",
    };

    await preloadNextEpisodeAudio({
      currentEpisodeId: baseEpisode.id,
      nextEpisode,
      isPlaying: true,
    });

    expect(fetchMock).toHaveBeenCalledWith(nextEpisode.audioUrl, {
      method: "GET",
      headers: { Range: "bytes=0-65535" },
    });
  });

  it("does not preload when playback is paused", async () => {
    const nextEpisode: Episode = {
      ...baseEpisode,
      id: "episode-2",
    };

    await preloadNextEpisodeAudio({
      currentEpisodeId: baseEpisode.id,
      nextEpisode,
      isPlaying: false,
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not preload local file URIs", async () => {
    const nextEpisode: Episode = {
      ...baseEpisode,
      id: "episode-local",
      audioUrl: "file:///offline/episode-local.mp3",
    };

    await preloadNextEpisodeAudio({
      currentEpisodeId: baseEpisode.id,
      nextEpisode,
      isPlaying: true,
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("deduplicates preload requests for the same next episode", async () => {
    const nextEpisode: Episode = {
      ...baseEpisode,
      id: "episode-2",
      audioUrl: "https://cdn.example.com/audio/episode-2.mp3",
    };

    await preloadNextEpisodeAudio({
      currentEpisodeId: baseEpisode.id,
      nextEpisode,
      isPlaying: true,
    });
    await preloadNextEpisodeAudio({
      currentEpisodeId: baseEpisode.id,
      nextEpisode,
      isPlaying: true,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
