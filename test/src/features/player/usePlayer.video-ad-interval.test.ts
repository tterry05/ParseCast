import { act, renderHook } from "@testing-library/react-native";
import * as expoAudio from "expo-audio";
import { AppState } from "react-native";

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

const AD_INTERVAL_MS = 30_000;

async function flushAsyncWork(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

const episodeFixture: Episode = {
  id: "episode-interval-video-ad",
  redditUrl: "https://www.reddit.com/r/reactnative/comments/abc123/example_post/",
  redditUrlHash: "hash-interval-video-ad",
  subreddit: "r/reactnative",
  title: "Interval video ad episode",
  sourcePostId: "abc123",
  sourceAuthor: "author-1",
  audioUrl: "https://cdn.example.com/audio/episode-interval-video-ad.mp3",
  audioMimeType: "audio/mpeg",
  durationSeconds: 180,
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
    id: "player-video-ad-test",
    currentTime: 0,
    playbackState: "readyToPlay",
    timeControlStatus: "paused",
    reasonForWaitingToPlay: "noItemToPlay",
    mute: false,
    duration: 180,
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
}

function createControlledPlayer(
  initialStatus: AudioStatus,
  options?: {
    finishImmediatelyOnPlay?: boolean;
  }
): ControlledPlayer {
  const listeners = new Set<(status: AudioStatus) => void>();
  let currentStatus = initialStatus;
  const finishImmediatelyOnPlay = options?.finishImmediatelyOnPlay ?? false;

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
        didJustFinish: false,
      })
    );

    if (finishImmediatelyOnPlay) {
      emit(
        createStatus({
          ...currentStatus,
          isLoaded: true,
          isBuffering: false,
          playing: false,
          timeControlStatus: "paused",
          didJustFinish: true,
          currentTime: currentStatus.duration,
        })
      );
    }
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
    setPlaybackRate: (_playbackRate: number): void => undefined,
    seekTo: async (_seconds: number): Promise<void> => undefined,
    remove: (): void => {
      listeners.clear();
    },
  };

  return {
    player: player as unknown as AudioPlayer,
    emit,
    playSpy,
    pauseSpy,
  };
}

describe("usePlayer interval video ad orchestration", () => {
  let createAudioPlayerSpy: jest.SpiedFunction<typeof expoAudio.createAudioPlayer> | null = null;
  const originalAppState = AppState.currentState;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    Object.defineProperty(AppState, "currentState", {
      configurable: true,
      value: "active",
    });
    useAppStore.getState().resetAudioState();
    useAppStore.getState().setQueue([episodeFixture]);
    useAppStore.getState().setCurrentEpisode(episodeFixture);
    useAppStore.getState().setStatus("paused");
    useAppStore.getState().setSafetyToggles({ adsEnabled: true });
    const monetization = useAppStore.getState().monetization;
    useAppStore.getState().setMonetizationState({
      ...monetization,
      planTier: "free",
      entitlements: {
        ...monetization.entitlements,
        proAccess: "inactive",
        isPremium: false,
      },
      adPolicy: {
        ...monetization.adPolicy,
        prerollEnabled: true,
        prerollLastServedAt: null,
        prerollLastDayKey: "",
        prerollDailyCount: 0,
        prerollCooldownSeconds: 30,
        prerollTimeoutMs: 2500,
      },
    });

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
        requestId: "request-video-ad",
        shouldPlayPreroll: true,
        reason: "eligible",
        ad: {
          adId: "ad-30s-video",
          audioUrl: "https://cdn.example.com/ads/video-ad-30s.mp3",
          audioMimeType: "audio/mpeg",
          durationSeconds: 30,
          provider: "house",
        },
        policy: {
          cooldownSeconds: 0,
          frequencyCap: 1,
          dailyCap: 99,
          timeoutMs: 2500,
        },
      },
      error: null,
    });
    mockTrackPlaybackAdEvent.mockResolvedValue({
      data: {
        requestId: "request-video-ad",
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
    Object.defineProperty(AppState, "currentState", {
      configurable: true,
      value: originalAppState,
    });
    jest.useRealTimers();
  });

  it("triggers interval playback ad checks every 30s of listening and resumes playback", async () => {
    const contentPlayer = createControlledPlayer(createStatus());
    const adPlayer = createControlledPlayer(
      createStatus({
        id: "ad-player",
        duration: 30,
      }),
      { finishImmediatelyOnPlay: true }
    );
    const players = [contentPlayer, adPlayer];

    createAudioPlayerSpy = jest.spyOn(expoAudio, "createAudioPlayer").mockImplementation(() => {
      const nextPlayer = players.shift();
      if (!nextPlayer) {
        throw new Error("Unexpected extra audio player creation.");
      }

      return nextPlayer.player;
    });

    const mockRequestPlaybackAdDecision = monetizationService.requestPlaybackAdDecision as jest.MockedFunction<
      typeof monetizationService.requestPlaybackAdDecision
    >;
    const mockTrackPlaybackAdEvent = monetizationService.trackPlaybackAdEvent as jest.MockedFunction<
      typeof monetizationService.trackPlaybackAdEvent
    >;

    const { result } = renderHook(() => usePlayer());

    await act(async () => {
      await result.current.togglePlayback();
    });

    expect(contentPlayer.playSpy).toHaveBeenCalledTimes(1);

    await act(async () => {
      jest.advanceTimersByTime(AD_INTERVAL_MS - 1000);
      await Promise.resolve();
    });
    expect(mockRequestPlaybackAdDecision).not.toHaveBeenCalled();

    await act(async () => {
      jest.advanceTimersByTime(2000);
      await flushAsyncWork();
    });

    await act(async () => {
      await flushAsyncWork();
    });

    expect(mockRequestPlaybackAdDecision).toHaveBeenCalledTimes(1);
    expect(useAppStore.getState().status).toBe("playing");

    expect(contentPlayer.pauseSpy).toHaveBeenCalledTimes(1);
    expect(contentPlayer.playSpy).toHaveBeenCalledTimes(2);

    const trackedEvents = mockTrackPlaybackAdEvent.mock.calls.map(([request]) => request.eventName);
    expect(trackedEvents).toContain("preroll_requested");
    expect(trackedEvents).toContain("preroll_played");
  });

  it("fails open and resumes content playback when interval ad playback throws", async () => {
    const contentPlayer = createControlledPlayer(createStatus());
    createAudioPlayerSpy = jest.spyOn(expoAudio, "createAudioPlayer").mockImplementation(() => contentPlayer.player);

    const mockRequestPlaybackAdDecision = monetizationService.requestPlaybackAdDecision as jest.MockedFunction<
      typeof monetizationService.requestPlaybackAdDecision
    >;
    const mockTrackPlaybackAdEvent = monetizationService.trackPlaybackAdEvent as jest.MockedFunction<
      typeof monetizationService.trackPlaybackAdEvent
    >;
    const mockShowPlaybackVideoAd = monetizationService.showPlaybackVideoAd as jest.MockedFunction<
      typeof monetizationService.showPlaybackVideoAd
    >;

    const { result } = renderHook(() => usePlayer());

    await act(async () => {
      await result.current.togglePlayback();
    });

    mockShowPlaybackVideoAd.mockResolvedValueOnce({
      completed: true,
      adNetwork: "admob",
      adUnitId: "test-interstitial",
      durationSeconds: 30,
    });
    mockShowPlaybackVideoAd.mockRejectedValueOnce(new Error("video ad player unavailable"));

    await act(async () => {
      jest.advanceTimersByTime(AD_INTERVAL_MS + 1000);
      await flushAsyncWork();
    });

    await act(async () => {
      await flushAsyncWork();
    });

    expect(mockRequestPlaybackAdDecision).toHaveBeenCalledTimes(1);
    expect(useAppStore.getState().status).toBe("playing");

    expect(contentPlayer.pauseSpy).toHaveBeenCalledTimes(1);
    expect(contentPlayer.playSpy).toHaveBeenCalledTimes(2);

    const trackedEvents = mockTrackPlaybackAdEvent.mock.calls.map(([request]) => request.eventName);
    expect(trackedEvents).toContain("preroll_requested");
    expect(trackedEvents).toContain("preroll_played");
    expect(trackedEvents).toContain("preroll_failed");
  });
});

