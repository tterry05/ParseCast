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

interface ControlledPlayer {
  player: AudioPlayer;
  emit: (status: AudioStatus) => void;
}

const episodeFixture: Episode = {
  id: "episode-seek",
  redditUrl: "https://www.reddit.com/r/reactnative/comments/abc123/example_post/",
  redditUrlHash: "hash-abc123",
  subreddit: "r/reactnative",
  title: "Example post",
  sourcePostId: "abc123",
  sourceAuthor: "author-1",
  audioUrl: "https://cdn.example.com/audio/episode-seek.mp3",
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

function createStatus(overrides: Partial<AudioStatus> = {}): AudioStatus {
  return {
    id: "player-test",
    currentTime: 60,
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

function createControlledPlayer(initialStatus: AudioStatus): ControlledPlayer {
  const listeners = new Set<(status: AudioStatus) => void>();
  let currentStatus = initialStatus;

  const emit = (status: AudioStatus): void => {
    currentStatus = status;
    listeners.forEach((listener) => {
      listener(status);
    });
  };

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
    play: (): void => {
      emit(
        createStatus({
          ...currentStatus,
          playing: true,
          timeControlStatus: "playing",
        })
      );
    },
    pause: (): void => {
      emit(
        createStatus({
          ...currentStatus,
          playing: false,
          timeControlStatus: "paused",
        })
      );
    },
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
          currentTime: 0,
          didJustFinish: false,
        })
      );
      await Promise.resolve();
      emit(
        createStatus({
          ...currentStatus,
          currentTime: seconds,
          didJustFinish: false,
        })
      );
    },
    remove: (): void => {
      listeners.clear();
    },
  };

  return {
    player: player as unknown as AudioPlayer,
    emit,
  };
}

describe("usePlayer skip seek timeline stability", () => {
  let createAudioPlayerSpy: jest.SpiedFunction<typeof expoAudio.createAudioPlayer>;

  beforeEach(() => {
    jest.clearAllMocks();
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
        requestId: "request-1",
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
        requestId: "request-1",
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

    const controlledPlayer = createControlledPlayer(createStatus());
    createAudioPlayerSpy = jest.spyOn(expoAudio, "createAudioPlayer").mockImplementation(() => controlledPlayer.player);
  });

  afterEach(() => {
    createAudioPlayerSpy.mockRestore();
  });

  it("does not emit a zero-position progress update while confirming skip seek", async () => {
    const { result } = renderHook(() => usePlayer());

    await waitFor(() => {
      expect(useAppStore.getState().progress).toEqual({
        positionMillis: 60_000,
        durationMillis: 120_000,
      });
    });

    const observedPositions: number[] = [];
    const unsubscribe = useAppStore.subscribe((state) => {
      observedPositions.push(state.progress.positionMillis);
    });

    await act(async () => {
      await result.current.seekBy(15_000);
    });

    unsubscribe();

    expect(observedPositions[0]).toBe(75_000);
    expect(observedPositions).not.toContain(0);
    expect(useAppStore.getState().progress.positionMillis).toBe(75_000);
  });

  it("continues progress updates when seek confirmation arrives without duration metadata", async () => {
    const durationlessEpisode: Episode = {
      ...episodeFixture,
      id: "episode-seek-durationless",
      redditUrlHash: "hash-durationless",
      audioUrl: "https://cdn.example.com/audio/episode-seek-durationless.mp3",
      durationSeconds: 0,
    };
    const controlledPlayer = createControlledPlayer(
      createStatus({
        id: "player-durationless",
        currentTime: 60,
        duration: 0,
      })
    );
    createAudioPlayerSpy.mockRestore();
    createAudioPlayerSpy = jest.spyOn(expoAudio, "createAudioPlayer").mockImplementation(() => controlledPlayer.player);
    useAppStore.getState().setQueue([durationlessEpisode]);
    useAppStore.getState().setCurrentEpisode(durationlessEpisode);

    const { result } = renderHook(() => usePlayer());

    await waitFor(() => {
      expect(useAppStore.getState().progress.positionMillis).toBe(60_000);
      expect(useAppStore.getState().progress.durationMillis).toBe(0);
    });

    await act(async () => {
      await result.current.seekBy(15_000);
    });

    act(() => {
      controlledPlayer.emit(
        createStatus({
          id: "player-durationless",
          currentTime: 80,
          duration: 0,
          didJustFinish: false,
        })
      );
    });

    expect(useAppStore.getState().progress.positionMillis).toBe(80_000);
  });
});
