import React, { useEffect } from "react";
import { act, render, waitFor } from "@testing-library/react-native";

import { PlayerProvider, usePlayer } from "@/src/features/player";
import { useAudioStore, useAppStore } from "@/src/store";
import type { Episode } from "@/src/types/episode";
import { __getActiveAudioPlayerCount } from "../../../mocks/expo-audio";

jest.mock("@/src/services", () => ({
  audioService: {
    recordPlay: jest.fn(async () => ({
      data: {
        playCount: 1,
      },
      error: null,
    })),
  },
  monetizationService: {
    requestPlaybackAdDecision: jest.fn(async () => ({
      data: {
        requestId: "request-id",
        shouldPlayPreroll: false,
        reason: "not_eligible",
        ad: null,
        policy: {
          cooldownSeconds: 120,
          frequencyCap: 1,
          dailyCap: 8,
          timeoutMs: 2500,
        },
      },
      error: null,
    })),
    trackPlaybackAdEvent: jest.fn(async () => ({
      data: null,
      error: null,
    })),
    showPlaybackVideoAd: jest.fn(async () => ({
      completed: true,
      adNetwork: "admob",
      adUnitId: "test-interstitial",
      durationSeconds: 30,
    })),
  },
}));

const episodeFixture: Episode = {
  id: "episode-1",
  redditUrl: "https://www.reddit.com/r/reactnative/comments/abc123/example_post/",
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

interface HarnessApi {
  setCurrentEpisode: (episode: Episode | null) => void;
  togglePlayback: () => Promise<void>;
}

interface HarnessProps {
  onReady: (api: HarnessApi) => void;
}

function Harness({ onReady }: HarnessProps) {
  const { togglePlayback } = usePlayer();
  const setCurrentEpisode = useAudioStore((state) => state.setCurrentEpisode);

  useEffect(() => {
    onReady({
      setCurrentEpisode,
      togglePlayback,
    });
  }, [onReady, setCurrentEpisode, togglePlayback]);

  return null;
}

function PassivePlayerConsumer() {
  usePlayer();
  return null;
}

describe("PlayerProvider", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useAppStore.getState().resetAudioState();
  });

  it("keeps one audio session with multiple usePlayer consumers", async () => {
    let harnessApi: HarnessApi | null = null;

    const screen = render(
      <PlayerProvider>
        <Harness
          onReady={(api) => {
            harnessApi = api;
          }}
        />
        <PassivePlayerConsumer />
      </PlayerProvider>
    );

    await waitFor(() => {
      expect(harnessApi).not.toBeNull();
    });

    await act(async () => {
      harnessApi?.setCurrentEpisode(episodeFixture);
    });

    await waitFor(() => {
      expect(__getActiveAudioPlayerCount()).toBe(1);
    });

    screen.unmount();

    await waitFor(() => {
      expect(__getActiveAudioPlayerCount()).toBe(0);
    });
  });

  it("resumes the same loaded episode without creating a new session", async () => {
    let harnessApi: HarnessApi | null = null;

    render(
      <PlayerProvider>
        <Harness
          onReady={(api) => {
            harnessApi = api;
          }}
        />
      </PlayerProvider>
    );

    await waitFor(() => {
      expect(harnessApi).not.toBeNull();
    });

    await act(async () => {
      harnessApi?.setCurrentEpisode(episodeFixture);
    });

    await waitFor(() => {
      expect(__getActiveAudioPlayerCount()).toBe(1);
    });

    await act(async () => {
      await harnessApi?.togglePlayback();
    });

    await waitFor(() => {
      expect(useAppStore.getState().status).toBe("playing");
    });

    await act(async () => {
      harnessApi?.setCurrentEpisode({
        ...episodeFixture,
        title: "Example post (refetched)",
      });
    });

    expect(__getActiveAudioPlayerCount()).toBe(1);

    await act(async () => {
      await harnessApi?.togglePlayback();
    });

    await waitFor(() => {
      expect(useAppStore.getState().status).toBe("paused");
    });

    await act(async () => {
      await harnessApi?.togglePlayback();
    });

    await waitFor(() => {
      expect(useAppStore.getState().status).toBe("playing");
      expect(__getActiveAudioPlayerCount()).toBe(1);
    });
  });
});
