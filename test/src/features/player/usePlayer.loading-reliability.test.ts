import { act, renderHook, waitFor } from "@testing-library/react-native";
import * as expoAudio from "expo-audio";

import { usePlayer } from "@/src/features/player/hooks/usePlayer";
import { audioService, monetizationService } from "@/src/services";
import { useAppStore } from "@/src/store";
import type { Episode } from "@/src/types/episode";

jest.mock("@/src/services", () => ({
  audioService: {
    recordPlay: jest.fn(),
  },
  monetizationService: {
    requestPlaybackAdDecision: jest.fn(),
    trackPlaybackAdEvent: jest.fn(),
    showPlaybackVideoAd: jest.fn(),
  },
}));

type AudioStatus = import("expo-audio").AudioStatus;
type AudioPlayer = import("expo-audio").AudioPlayer;
type ExpoFileSystemMockModule = typeof import("expo-file-system") & {
  __seedFile(path: string, content: string): void;
};

const WATCHDOG_MS = 6000;
const MAX_RELOAD_ATTEMPTS = 2;

const episodeFixture: Episode = {
  id: "episode-loading",
  redditUrl: "https://www.reddit.com/r/reactnative/comments/abc123/example_post/",
  redditUrlHash: "hash-loading",
  subreddit: "r/reactnative",
  title: "Loading reliability episode",
  sourcePostId: "abc123",
  sourceAuthor: "author-1",
  audioUrl: "https://cdn.example.com/audio/episode-loading.mp3",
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

const secondEpisodeFixture: Episode = {
  ...episodeFixture,
  id: "episode-loading-2",
  redditUrl: "https://www.reddit.com/r/reactnative/comments/def456/second_loading_post/",
  redditUrlHash: "hash-loading-2",
  sourcePostId: "def456",
  sourceAuthor: "author-2",
  title: "Second loading reliability episode",
  audioUrl: "https://cdn.example.com/audio/episode-loading-2.mp3",
};

function createStatus(overrides: Partial<AudioStatus> = {}): AudioStatus {
  return {
    id: "player-loading-test",
    currentTime: 0,
    playbackState: "readyToPlay",
    timeControlStatus: "paused",
    reasonForWaitingToPlay: "noItemToPlay",
    mute: false,
    duration: 120,
    playing: false,
    loop: false,
    didJustFinish: false,
    isBuffering: false,
    isLoaded: true,
    playbackRate: 1,
    shouldCorrectPitch: true,
    ...overrides,
  } as AudioStatus;
}

interface ControlledPlayer {
  player: AudioPlayer;
  emit: (status: AudioStatus) => void;
  playSpy: jest.Mock<void, []>;
  pauseSpy: jest.Mock<void, []>;
  removeSpy: jest.Mock<void, []>;
}

function createControlledPlayer(initialStatus: AudioStatus): ControlledPlayer {
  const listeners = new Set<(status: AudioStatus) => void>();
  let currentStatus = initialStatus;

  const emit = (status: AudioStatus): void => {
    currentStatus = status;
    listeners.forEach((listener) => {
      listener(status);
    });
  };

  const playSpy = jest.fn<void, []>(() => {
    emit(
      createStatus({
        ...currentStatus,
        isLoaded: true,
        isBuffering: false,
        playing: true,
        timeControlStatus: "playing",
      })
    );
  });

  const pauseSpy = jest.fn<void, []>(() => {
    emit(
      createStatus({
        ...currentStatus,
        playing: false,
        timeControlStatus: "paused",
      })
    );
  });

  const removeSpy = jest.fn<void, []>(() => {
    listeners.clear();
  });

  const player = {
    get currentStatus(): AudioStatus {
      return currentStatus;
    },
    set currentStatus(value: AudioStatus) {
      currentStatus = value;
    },
    addListener: (_eventName: "playbackStatusUpdate", listener: (status: AudioStatus) => void) => {
      listeners.add(listener);
      return {
        remove: () => {
          listeners.delete(listener);
        },
      };
    },
    play: playSpy,
    pause: pauseSpy,
    setPlaybackRate: (playbackRate: number): void => {
      emit(
        createStatus({
          ...currentStatus,
          playbackRate,
        })
      );
    },
    seekTo: async (seconds: number): Promise<void> => {
      emit(
        createStatus({
          ...currentStatus,
          currentTime: seconds,
          didJustFinish: false,
        })
      );
    },
    remove: removeSpy,
  };

  return {
    player: player as unknown as AudioPlayer,
    emit,
    playSpy,
    pauseSpy,
    removeSpy,
  };
}

describe("usePlayer loading reliability", () => {
  let createAudioPlayerSpy: jest.SpiedFunction<typeof expoAudio.createAudioPlayer> | null = null;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useRealTimers();
    useAppStore.getState().resetAudioState();
    useAppStore.getState().setQueue([episodeFixture]);
    useAppStore.getState().setCurrentEpisode(episodeFixture);
    useAppStore.getState().setStatus("paused");

    const mockRequestPlaybackAdDecision = monetizationService.requestPlaybackAdDecision as jest.MockedFunction<
      typeof monetizationService.requestPlaybackAdDecision
    >;
    const mockTrackPlaybackAdEvent = monetizationService.trackPlaybackAdEvent as jest.MockedFunction<
      typeof monetizationService.trackPlaybackAdEvent
    >;
    const mockShowPlaybackVideoAd = monetizationService.showPlaybackVideoAd as jest.MockedFunction<
      typeof monetizationService.showPlaybackVideoAd
    >;
    const mockRecordPlay = audioService.recordPlay as jest.MockedFunction<typeof audioService.recordPlay>;

    mockRequestPlaybackAdDecision.mockResolvedValue({
      data: {
        requestId: "request-loading",
        shouldPlayPreroll: false,
        reason: "feature_disabled",
        ad: null,
        policy: {
          cooldownSeconds: 0,
          frequencyCap: 0,
          dailyCap: 0,
          timeoutMs: 2500,
        },
      },
      error: null,
    });
    mockTrackPlaybackAdEvent.mockResolvedValue({
      data: {
        requestId: "request-loading",
        accepted: true,
      },
      error: null,
    });
    mockShowPlaybackVideoAd.mockResolvedValue({
      completed: true,
      adNetwork: "admob",
      adUnitId: "test-interstitial",
      durationSeconds: 30,
    });
    mockRecordPlay.mockResolvedValue({
      data: {
        episodeId: episodeFixture.id,
        playCount: 1,
        recordedAt: "2026-01-01T00:00:00.000Z",
      },
      error: null,
    });
  });

  afterEach(() => {
    createAudioPlayerSpy?.mockRestore();
    createAudioPlayerSpy = null;
    jest.useRealTimers();
  });

  it("uses a local download URI when the local file exists", async () => {
    const localUri = "file:///offline/episode-loading.mp3";
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fileSystemMock = require("expo-file-system") as ExpoFileSystemMockModule;
    fileSystemMock.__seedFile(localUri, "mock-audio");

    const localEpisode: Episode = {
      ...episodeFixture,
      audioUrl: localUri,
      remoteAudioUrl: episodeFixture.audioUrl,
    };

    useAppStore.getState().setQueue([localEpisode]);
    useAppStore.getState().setCurrentEpisode(localEpisode);

    const controlledPlayer = createControlledPlayer(createStatus());
    createAudioPlayerSpy = jest.spyOn(expoAudio, "createAudioPlayer").mockImplementation(() => controlledPlayer.player);

    renderHook(() => usePlayer());

    await waitFor(() => {
      expect(createAudioPlayerSpy).toHaveBeenCalledWith({ uri: localUri }, { updateInterval: 250 });
    });
  });

  it("falls back to remote audio when the local download URI is missing", async () => {
    const localUri = "file:///offline/missing-episode.mp3";
    const remoteUri = "https://cdn.example.com/audio/episode-loading-remote.mp3";

    const localEpisode: Episode = {
      ...episodeFixture,
      audioUrl: localUri,
      remoteAudioUrl: remoteUri,
    };

    useAppStore.getState().setQueue([localEpisode]);
    useAppStore.getState().setCurrentEpisode(localEpisode);

    const controlledPlayer = createControlledPlayer(createStatus());
    createAudioPlayerSpy = jest.spyOn(expoAudio, "createAudioPlayer").mockImplementation(() => controlledPlayer.player);

    renderHook(() => usePlayer());

    await waitFor(() => {
      expect(createAudioPlayerSpy).toHaveBeenCalledWith({ uri: remoteUri }, { updateInterval: 250 });
    });
  });

  it("auto-starts queued playback once loading transitions to ready", async () => {
    const controlledPlayer = createControlledPlayer(
      createStatus({
        isLoaded: false,
        isBuffering: true,
        duration: 120,
        currentTime: 0,
      })
    );
    createAudioPlayerSpy = jest.spyOn(expoAudio, "createAudioPlayer").mockImplementation(() => controlledPlayer.player);

    const { result } = renderHook(() => usePlayer());

    await act(async () => {
      await result.current.togglePlayback();
    });

    expect(result.current.playbackMessage).toBe("Audio is still loading. It will start automatically when ready.");

    act(() => {
      controlledPlayer.emit(
        createStatus({
          isLoaded: true,
          isBuffering: false,
          playing: false,
          currentTime: 0,
          duration: 120,
        })
      );
    });

    await waitFor(() => {
      expect(useAppStore.getState().status).toBe("playing");
      expect(result.current.playbackMessage).toBeNull();
    });
  });

  it("cancels a queued loading intent when play is tapped again before audio is ready", async () => {
    const controlledPlayer = createControlledPlayer(
      createStatus({
        isLoaded: false,
        isBuffering: true,
        duration: 120,
        currentTime: 0,
      })
    );
    createAudioPlayerSpy = jest.spyOn(expoAudio, "createAudioPlayer").mockImplementation(() => controlledPlayer.player);

    const { result } = renderHook(() => usePlayer());

    await act(async () => {
      await result.current.togglePlayback();
    });

    expect(result.current.playbackMessage).toBe("Audio is still loading. It will start automatically when ready.");

    await act(async () => {
      await result.current.togglePlayback();
    });

    expect(result.current.playbackMessage).toBe("Queued playback canceled before the audio was ready.");
  });

  it("pauses and removes the previous track before starting a different episode", async () => {
    const firstPlayer = createControlledPlayer(
      createStatus({
        id: "player-first-episode",
        isLoaded: true,
        isBuffering: false,
        playing: false,
        currentTime: 14,
        duration: 120,
      })
    );
    const secondPlayer = createControlledPlayer(
      createStatus({
        id: "player-second-episode",
        isLoaded: true,
        isBuffering: false,
        playing: false,
        currentTime: 0,
        duration: 95,
      })
    );

    const players = [firstPlayer, secondPlayer];
    createAudioPlayerSpy = jest.spyOn(expoAudio, "createAudioPlayer").mockImplementation(() => {
      const nextPlayer = players.shift();
      if (!nextPlayer) {
        throw new Error("Unexpected additional audio player creation.");
      }

      return nextPlayer.player;
    });

    const { result } = renderHook(() => usePlayer());

    await act(async () => {
      await result.current.togglePlayback();
    });

    await waitFor(() => {
      expect(useAppStore.getState().status).toBe("playing");
    });

    await act(async () => {
      useAppStore.getState().setCurrentEpisode(secondEpisodeFixture);
    });

    await waitFor(() => {
      expect(createAudioPlayerSpy).toHaveBeenCalledTimes(2);
    });

    expect(firstPlayer.pauseSpy).toHaveBeenCalledTimes(1);
    expect(firstPlayer.removeSpy).toHaveBeenCalledTimes(1);

    await act(async () => {
      await result.current.togglePlayback();
    });

    await waitFor(() => {
      expect(useAppStore.getState().status).toBe("playing");
      expect(useAppStore.getState().currentEpisode?.id).toBe(secondEpisodeFixture.id);
    });

    expect(firstPlayer.playSpy).toHaveBeenCalledTimes(1);
    expect(secondPlayer.playSpy).toHaveBeenCalledTimes(1);
    expect(secondPlayer.removeSpy).toHaveBeenCalledTimes(0);
  });

  it("fails with an explicit error after bounded loading retries are exhausted", async () => {
    jest.useFakeTimers();

    const controlledPlayers: ControlledPlayer[] = [];
    createAudioPlayerSpy = jest.spyOn(expoAudio, "createAudioPlayer").mockImplementation(() => {
      const controlledPlayer = createControlledPlayer(
        createStatus({
          isLoaded: false,
          isBuffering: true,
          duration: 120,
        })
      );
      controlledPlayers.push(controlledPlayer);
      return controlledPlayer.player;
    });

    const { result } = renderHook(() => usePlayer());

    await act(async () => {
      await result.current.togglePlayback();
    });

    for (let retryIndex = 0; retryIndex <= MAX_RELOAD_ATTEMPTS; retryIndex += 1) {
      await act(async () => {
        jest.advanceTimersByTime(WATCHDOG_MS + 10);
        await Promise.resolve();
      });
    }

    expect(useAppStore.getState().status).toBe("error");
    expect(useAppStore.getState().errorMessage).toBe("Audio load timed out. Tap play to retry.");
    expect(controlledPlayers).toHaveLength(1 + MAX_RELOAD_ATTEMPTS);
  });

  it("triggers interval playback ads during long listening sessions", async () => {
    jest.useFakeTimers();

    try {
      const controlledPlayer = createControlledPlayer(
        createStatus({
          id: "player-interval-ad",
          currentTime: 0,
          duration: 180,
          isLoaded: true,
        })
      );
      createAudioPlayerSpy = jest.spyOn(expoAudio, "createAudioPlayer").mockImplementation(() => controlledPlayer.player);

      const mockRequestPlaybackAdDecision = monetizationService.requestPlaybackAdDecision as jest.MockedFunction<
        typeof monetizationService.requestPlaybackAdDecision
      >;
      const mockTrackPlaybackAdEvent = monetizationService.trackPlaybackAdEvent as jest.MockedFunction<
        typeof monetizationService.trackPlaybackAdEvent
      >;
      const mockShowPlaybackVideoAd = monetizationService.showPlaybackVideoAd as jest.MockedFunction<
        typeof monetizationService.showPlaybackVideoAd
      >;

      useAppStore.getState().setSafetyToggles({ adsEnabled: true });
      useAppStore.getState().setMonetizationState({
        ...useAppStore.getState().monetization,
        planTier: "free",
        entitlements: {
          ...useAppStore.getState().monetization.entitlements,
          proAccess: "inactive",
        },
        adPolicy: {
          ...useAppStore.getState().monetization.adPolicy,
          prerollCooldownSeconds: 2,
          prerollTimeoutMs: 2500,
        },
      });

      mockRequestPlaybackAdDecision.mockResolvedValue({
        data: {
          requestId: "interval-ad-request",
          shouldPlayPreroll: true,
          reason: "eligible",
          ad: null,
          policy: {
            cooldownSeconds: 2,
            frequencyCap: 1,
            dailyCap: 8,
            timeoutMs: 2500,
          },
        },
        error: null,
      });
      mockShowPlaybackVideoAd.mockResolvedValue({
        completed: true,
        adNetwork: "admob",
        adUnitId: "test-interstitial",
        durationSeconds: 30,
      });

      const { result } = renderHook(() => usePlayer());

      await act(async () => {
        await result.current.togglePlayback();
      });

      await waitFor(() => {
        expect(useAppStore.getState().status).toBe("playing");
      });

      await act(async () => {
        jest.advanceTimersByTime(2200);
        await Promise.resolve();
      });

      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(mockRequestPlaybackAdDecision).toHaveBeenCalledTimes(1);
      expect(mockShowPlaybackVideoAd).toHaveBeenCalledTimes(2);

      expect(mockTrackPlaybackAdEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          eventName: "preroll_requested",
          episodeId: episodeFixture.id,
          reason: "listening_interval",
        })
      );
      expect(mockTrackPlaybackAdEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          eventName: "preroll_played",
          episodeId: episodeFixture.id,
          reason: "listening_interval",
        })
      );
      expect(useAppStore.getState().status).toBe("playing");
    } finally {
      jest.useRealTimers();
    }
  });

  it("resumes playback when interval video ads fail", async () => {
    jest.useFakeTimers();

    try {
      const controlledPlayer = createControlledPlayer(
        createStatus({
          id: "player-interval-ad-failure",
          currentTime: 0,
          duration: 180,
          isLoaded: true,
        })
      );
      createAudioPlayerSpy = jest.spyOn(expoAudio, "createAudioPlayer").mockImplementation(() => controlledPlayer.player);

      const mockRequestPlaybackAdDecision = monetizationService.requestPlaybackAdDecision as jest.MockedFunction<
        typeof monetizationService.requestPlaybackAdDecision
      >;
      const mockTrackPlaybackAdEvent = monetizationService.trackPlaybackAdEvent as jest.MockedFunction<
        typeof monetizationService.trackPlaybackAdEvent
      >;
      const mockShowPlaybackVideoAd = monetizationService.showPlaybackVideoAd as jest.MockedFunction<
        typeof monetizationService.showPlaybackVideoAd
      >;

      useAppStore.getState().setSafetyToggles({ adsEnabled: true });
      useAppStore.getState().setMonetizationState({
        ...useAppStore.getState().monetization,
        planTier: "free",
        entitlements: {
          ...useAppStore.getState().monetization.entitlements,
          proAccess: "inactive",
        },
        adPolicy: {
          ...useAppStore.getState().monetization.adPolicy,
          prerollCooldownSeconds: 2,
          prerollTimeoutMs: 2500,
        },
      });

      mockRequestPlaybackAdDecision.mockResolvedValue({
        data: {
          requestId: "interval-ad-failure-request",
          shouldPlayPreroll: true,
          reason: "eligible",
          ad: null,
          policy: {
            cooldownSeconds: 2,
            frequencyCap: 1,
            dailyCap: 8,
            timeoutMs: 2500,
          },
        },
        error: null,
      });
      mockShowPlaybackVideoAd.mockResolvedValue({
        completed: false,
        adNetwork: "admob",
        adUnitId: "test-interstitial",
        durationSeconds: 30,
        errorReason: "No fill",
      });

      const { result } = renderHook(() => usePlayer());

      await act(async () => {
        await result.current.togglePlayback();
      });

      await waitFor(() => {
        expect(useAppStore.getState().status).toBe("playing");
      });

      await act(async () => {
        jest.advanceTimersByTime(2200);
        await Promise.resolve();
      });

      await waitFor(() => {
        expect(mockShowPlaybackVideoAd).toHaveBeenCalledTimes(1);
      });

      expect(controlledPlayer.pauseSpy).toHaveBeenCalledTimes(1);
      expect(controlledPlayer.playSpy).toHaveBeenCalledTimes(2);
      expect(mockTrackPlaybackAdEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          eventName: "preroll_failed",
          episodeId: episodeFixture.id,
          reason: "No fill",
        })
      );
      expect(useAppStore.getState().status).toBe("playing");
    } finally {
      jest.useRealTimers();
    }
  });
});
