import { createStore } from "zustand/vanilla";

import { createAudioSlice } from "../../../src/store/audioSlice";
import type { AppStore } from "../../../src/store/store.types";
import { createUserSlice } from "../../../src/store/userSlice";
import { createSystemSlice } from "../../../src/store/systemSlice";
import type { Episode } from "../../../src/types/episode";

const createTestStore = () =>
  createStore<AppStore>()((...args) => ({
    ...createAudioSlice(...args),
    ...createUserSlice(...args),
    ...createSystemSlice(...args),
  }));

const episodeFixture: Episode = {
  id: "episode-1",
  redditUrl:
    "https://www.reddit.com/r/reactnative/comments/abc123/example_post/",
  redditUrlHash: "hash-abc123",
  subreddit: "r/reactnative",
  title: "Example post",
  sourcePostId: "abc123",
  sourceAuthor: "author-1",
  audioUrl: "https://cdn.example.com/audio/episode-1.mp3",
  audioMimeType: "audio/mpeg",
  durationSeconds: 185,
  voiceId: "Puck",
  generationMode: "narration",
  podcastHostVoiceId: null,
  podcastGuestVoiceId: null,
  generationModel: "gemini-2.5-flash",
  generationPromptVersion: "v1",
  createdAt: "2026-01-01T00:00:00.000Z",
};

const secondEpisodeFixture: Episode = {
  ...episodeFixture,
  id: "episode-2",
  redditUrl:
    "https://www.reddit.com/r/reactnative/comments/def456/another_example_post/",
  redditUrlHash: "hash-def456",
  sourcePostId: "def456",
  sourceAuthor: "author-2",
  title: "Another example post",
  audioUrl: "https://cdn.example.com/audio/episode-2.mp3",
};

describe("audioSlice", () => {
  it("tracks status, current episode, progress, and background playback settings", () => {
    const store = createTestStore();

    expect(store.getState().status).toBe("idle");
    expect(store.getState().currentEpisode).toBeNull();
    expect(store.getState().progress).toEqual({
      positionMillis: 0,
      durationMillis: 0,
    });
    expect(store.getState().isBackgroundEnabled).toBe(true);

    store.getState().setStatus("loading");
    store.getState().setCurrentEpisode(episodeFixture);
    store
      .getState()
      .setProgress({ positionMillis: 12_500, durationMillis: 240_000 });
    store.getState().setBackgroundEnabled(false);

    const state = store.getState();
    expect(state.status).toBe("loading");
    expect(state.currentEpisode).toEqual(episodeFixture);
    expect(state.progress).toEqual({
      positionMillis: 12_500,
      durationMillis: 240_000,
    });
    expect(state.isBackgroundEnabled).toBe(false);
  });

  it("transitions to error on audio failure and preserves status when clearing errors", () => {
    const store = createTestStore();

    store.getState().setStatus("playing");
    store.getState().setAudioError("Failed to load track");

    expect(store.getState().status).toBe("error");
    expect(store.getState().errorMessage).toBe("Failed to load track");

    store.getState().setAudioError(null);
    expect(store.getState().status).toBe("error");
    expect(store.getState().errorMessage).toBeNull();

    store.getState().setStatus("paused");
    store.getState().setAudioError(null);

    expect(store.getState().status).toBe("paused");
    expect(store.getState().errorMessage).toBeNull();
  });

  it("resets the full audio slice to defaults", () => {
    const store = createTestStore();

    store.getState().setStatus("playing");
    store.getState().setCurrentEpisode(episodeFixture);
    store
      .getState()
      .setProgress({ positionMillis: 3_500, durationMillis: 210_000 });
    store.getState().setBackgroundEnabled(false);
    store.getState().setAudioError("Unexpected failure");

    store.getState().resetAudioState();

    expect(store.getState().status).toBe("idle");
    expect(store.getState().currentEpisode).toBeNull();
    expect(store.getState().progress).toEqual({
      positionMillis: 0,
      durationMillis: 0,
    });
    expect(store.getState().isBackgroundEnabled).toBe(true);
    expect(store.getState().errorMessage).toBeNull();
  });

  it("preserves progress when setting the same episode again", () => {
    const store = createTestStore();

    store.getState().setCurrentEpisode(episodeFixture);
    store
      .getState()
      .setProgress({ positionMillis: 75_000, durationMillis: 180_000 });

    store.getState().setCurrentEpisode({
      ...episodeFixture,
      title: "Updated title metadata",
    });

    const state = store.getState();
    expect(state.currentEpisode?.id).toBe(episodeFixture.id);
    expect(state.progress).toEqual({
      positionMillis: 75_000,
      durationMillis: 180_000,
    });
  });

  it("resets progress when switching to a different episode", () => {
    const store = createTestStore();

    store.getState().setCurrentEpisode(episodeFixture);
    store
      .getState()
      .setProgress({ positionMillis: 75_000, durationMillis: 180_000 });

    store.getState().setCurrentEpisode(secondEpisodeFixture);

    expect(store.getState().currentEpisode?.id).toBe(secondEpisodeFixture.id);
    expect(store.getState().progress).toEqual({
      positionMillis: 0,
      durationMillis: 0,
    });
  });

  it("advances and rewinds queue position with skip controls", () => {
    const store = createTestStore();

    store.getState().setQueue([episodeFixture, secondEpisodeFixture]);
    store.getState().setCurrentEpisode(episodeFixture);

    store.getState().skipNext();
    expect(store.getState().currentEpisode?.id).toBe(secondEpisodeFixture.id);

    store.getState().skipNext();
    expect(store.getState().currentEpisode?.id).toBe(episodeFixture.id);

    store.getState().skipPrevious();
    expect(store.getState().currentEpisode?.id).toBe(secondEpisodeFixture.id);
  });
});
