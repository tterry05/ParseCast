import { useCallback, useEffect, useRef, useState } from "react";

import { AudioService } from "@/src/services";
import { useAudioStore, useUserStore } from "@/src/store";
import type { PlaybackAdEventRequest, PrerollAdCreative } from "@/src/types";

type AVPlaybackStatus = import("expo-av").AVPlaybackStatus;
type ExpoAudioModule = typeof import("expo-av");
type AudioSound = import("expo-av").Audio.Sound;

const EXPO_AV_UNAVAILABLE_PREFIX = "expo-av native module is unavailable in this app binary.";
const DEFAULT_PREROLL_TIMEOUT_MS = 2500;
const MAX_PREROLL_TIMEOUT_MS = 15000;
const AD_PLAYBACK_TIMEOUT_BUFFER_MS = 3000;
const AD_PLAYBACK_MAX_TIMEOUT_MS = 45000;

const audioService = new AudioService();

interface LoadedExpoAudioModule {
  module: ExpoAudioModule | null;
  reason?: string;
}

interface PrerollOutcome {
  requestId: string;
}

interface PrerollPolicySnapshot {
  timeoutMs: number;
}

function loadExpoAudioModule(): LoadedExpoAudioModule {
  try {
    return {
      module: require("expo-av") as ExpoAudioModule,
    };
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown load error.";
    return {
      module: null,
      reason: `${EXPO_AV_UNAVAILABLE_PREFIX} ${detail}`,
    };
  }
}

function mapStatus(status: AVPlaybackStatus): { positionMillis: number; durationMillis: number } {
  if (!status.isLoaded) {
    return {
      positionMillis: 0,
      durationMillis: 0,
    };
  }

  return {
    positionMillis: status.positionMillis,
    durationMillis: status.durationMillis ?? 0,
  };
}

function getUtcDayKey(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

function createPrerollRequestId(episodeId: string): string {
  return `preroll-${episodeId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function clampPrerollTimeout(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    return DEFAULT_PREROLL_TIMEOUT_MS;
  }

  return Math.min(Math.max(Math.round(value), 300), MAX_PREROLL_TIMEOUT_MS);
}

function withTimeout<TValue>(promise: Promise<TValue>, timeoutMs: number, timeoutMessage: string): Promise<TValue> {
  return new Promise<TValue>((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      reject(new Error(timeoutMessage));
    }, timeoutMs);

    promise
      .then((value) => {
        clearTimeout(timeoutId);
        resolve(value);
      })
      .catch((error) => {
        clearTimeout(timeoutId);
        reject(error);
      });
  });
}

async function waitForSoundToFinish(sound: AudioSound, timeoutMs: number): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) {
        return;
      }
      settled = true;
      sound.setOnPlaybackStatusUpdate(null);
      reject(new Error("Preroll audio playback timed out."));
    }, timeoutMs);

    sound.setOnPlaybackStatusUpdate((status) => {
      if (settled) {
        return;
      }

      if (!status.isLoaded) {
        if (status.error) {
          settled = true;
          clearTimeout(timer);
          sound.setOnPlaybackStatusUpdate(null);
          reject(new Error(status.error));
        }
        return;
      }

      if (status.didJustFinish) {
        settled = true;
        clearTimeout(timer);
        sound.setOnPlaybackStatusUpdate(null);
        resolve();
      }
    });
  });
}

export interface PlayerState {
  isReady: boolean;
  isPlaying: boolean;
  loading: boolean;
  playbackMessage: string | null;
  togglePlayback: () => Promise<void>;
  seekBy: (millis: number) => Promise<void>;
}

export function usePlayer(): PlayerState {
  const currentEpisode = useAudioStore((state) => state.currentEpisode);
  const playbackStatus = useAudioStore((state) => state.status);
  const setStatus = useAudioStore((state) => state.setStatus);
  const setProgress = useAudioStore((state) => state.setProgress);
  const setAudioError = useAudioStore((state) => state.setAudioError);

  const monetization = useUserStore((state) => state.monetization);
  const recordPrerollAttempt = useUserStore((state) => state.recordPrerollAttempt);
  const markPrerollServed = useUserStore((state) => state.markPrerollServed);
  const syncPrerollDay = useUserStore((state) => state.syncPrerollDay);

  const soundRef = useRef<AudioSound | null>(null);
  const adSoundRef = useRef<AudioSound | null>(null);
  const prerollHandledEpisodeIdRef = useRef<string | null>(null);
  const contentPlaybackEventEpisodeIdRef = useRef<string | null>(null);
  const sessionPlaybackStartsRef = useRef(0);
  const prerollPolicyRef = useRef<PrerollPolicySnapshot>({
    timeoutMs: clampPrerollTimeout(monetization.adPolicy.prerollTimeoutMs),
  });

  const [loading, setLoading] = useState(false);
  const [playbackMessage, setPlaybackMessage] = useState<string | null>(null);

  useEffect(() => {
    prerollPolicyRef.current = {
      timeoutMs: clampPrerollTimeout(monetization.adPolicy.prerollTimeoutMs),
    };
  }, [monetization.adPolicy.prerollTimeoutMs]);

  useEffect(() => {
    const configureAudio = async () => {
      const loaded = loadExpoAudioModule();
      if (!loaded.module) {
        setStatus("error");
        setAudioError(loaded.reason ?? EXPO_AV_UNAVAILABLE_PREFIX);
        return;
      }

      await loaded.module.Audio.setAudioModeAsync({
        allowsRecordingIOS: false,
        playsInSilentModeIOS: true,
        shouldDuckAndroid: true,
        staysActiveInBackground: true,
        playThroughEarpieceAndroid: false,
      });
    };

    void configureAudio();
  }, [setAudioError, setStatus]);

  useEffect(() => {
    const load = async () => {
      if (!currentEpisode?.audioUrl) {
        setPlaybackMessage(null);
        return;
      }

      setLoading(true);
      setStatus("loading");
      setAudioError(null);
      setPlaybackMessage(null);

      try {
        const loaded = loadExpoAudioModule();
        if (!loaded.module) {
          throw new Error(loaded.reason ?? EXPO_AV_UNAVAILABLE_PREFIX);
        }

        if (soundRef.current) {
          await soundRef.current.unloadAsync();
          soundRef.current = null;
        }

        if (adSoundRef.current) {
          await adSoundRef.current.unloadAsync();
          adSoundRef.current = null;
        }

        const { sound } = await loaded.module.Audio.Sound.createAsync(
          { uri: currentEpisode.audioUrl },
          { shouldPlay: false },
          (status) => {
            const progress = mapStatus(status);
            setProgress(progress);
            if (!status.isLoaded && status.error) {
              setStatus("error");
              setAudioError(status.error);
            }
          }
        );

        soundRef.current = sound;
        prerollHandledEpisodeIdRef.current = null;
        contentPlaybackEventEpisodeIdRef.current = null;
        setStatus("paused");
      } catch (error) {
        setStatus("error");
        setAudioError(error instanceof Error ? error.message : "Audio load failed.");
      } finally {
        setLoading(false);
      }
    };

    void load();

    return () => {
      if (soundRef.current) {
        void soundRef.current.unloadAsync();
        soundRef.current = null;
      }

      if (adSoundRef.current) {
        void adSoundRef.current.unloadAsync();
        adSoundRef.current = null;
      }
    };
  }, [currentEpisode?.audioUrl, setAudioError, setProgress, setStatus]);

  const emitPlaybackAdEvent = useCallback(async (request: PlaybackAdEventRequest): Promise<void> => {
    const result = await audioService.trackPlaybackAdEvent(request);
    if (result.error && __DEV__) {
      console.warn(`[player] playback ad event failed (${request.eventName}):`, result.error.detail ?? result.error.title);
    }
  }, []);

  const playPrerollAd = useCallback(async (ad: PrerollAdCreative): Promise<void> => {
    const loaded = loadExpoAudioModule();
    if (!loaded.module) {
      throw new Error(loaded.reason ?? EXPO_AV_UNAVAILABLE_PREFIX);
    }

    if (adSoundRef.current) {
      await adSoundRef.current.unloadAsync();
      adSoundRef.current = null;
    }

    const { sound: adSound } = await loaded.module.Audio.Sound.createAsync(
      { uri: ad.audioUrl },
      { shouldPlay: true },
      undefined
    );
    adSoundRef.current = adSound;

    const expectedDurationMs = Math.max(1000, Math.round(ad.durationSeconds * 1000) + AD_PLAYBACK_TIMEOUT_BUFFER_MS);
    const timeoutMs = Math.min(expectedDurationMs, AD_PLAYBACK_MAX_TIMEOUT_MS);

    try {
      await waitForSoundToFinish(adSound, timeoutMs);
    } finally {
      await adSound.unloadAsync();
      if (adSoundRef.current === adSound) {
        adSoundRef.current = null;
      }
    }
  }, []);

  const runPrerollFlow = useCallback(async (): Promise<PrerollOutcome> => {
    if (!currentEpisode) {
      return {
        requestId: createPrerollRequestId("unknown"),
      };
    }

    const requestId = createPrerollRequestId(currentEpisode.id);
    const hasActivePro =
      monetization.planTier === "pro" || monetization.entitlements.proAccess === "active";

    if (hasActivePro || prerollHandledEpisodeIdRef.current === currentEpisode.id) {
      prerollHandledEpisodeIdRef.current = currentEpisode.id;
      return { requestId };
    }

    const dayKey = getUtcDayKey();
    syncPrerollDay(dayKey);
    recordPrerollAttempt(dayKey);

    sessionPlaybackStartsRef.current += 1;

    void emitPlaybackAdEvent({
      requestId,
      eventName: "preroll_requested",
      episodeId: currentEpisode.id,
    });

    setPlaybackMessage("Checking ad availability...");
    const decisionTimeoutMs = prerollPolicyRef.current.timeoutMs;

    try {
      const decisionResult = await withTimeout(
        audioService.requestPlaybackAdDecision({
          requestId,
          episodeId: currentEpisode.id,
          sessionPrerollCount: sessionPlaybackStartsRef.current,
          dailyPrerollCount: monetization.adPolicy.prerollDailyCount,
          lastPrerollServedAt: monetization.adPolicy.prerollLastServedAt,
          dayKey: monetization.adPolicy.prerollLastDayKey,
        }),
        decisionTimeoutMs,
        "Playback ad decision timed out."
      );

      if (decisionResult.error) {
        void emitPlaybackAdEvent({
          requestId,
          eventName: "preroll_failed",
          episodeId: currentEpisode.id,
          reason: decisionResult.error.detail ?? decisionResult.error.title,
        });
        prerollHandledEpisodeIdRef.current = currentEpisode.id;
        return { requestId };
      }

      const decision = decisionResult.data;
      prerollPolicyRef.current = {
        timeoutMs: clampPrerollTimeout(decision.policy.timeoutMs),
      };

      if (!decision.shouldPlayPreroll || !decision.ad) {
        prerollHandledEpisodeIdRef.current = currentEpisode.id;
        return {
          requestId: decision.requestId,
        };
      }

      setPlaybackMessage("Playing sponsor message...");
      const adStartedAt = Date.now();

      try {
        await playPrerollAd(decision.ad);
        markPrerollServed(new Date().toISOString());

        void emitPlaybackAdEvent({
          requestId: decision.requestId,
          eventName: "preroll_played",
          episodeId: currentEpisode.id,
          adId: decision.ad.adId,
          elapsedMs: Date.now() - adStartedAt,
        });
      } catch (error) {
        void emitPlaybackAdEvent({
          requestId: decision.requestId,
          eventName: "preroll_failed",
          episodeId: currentEpisode.id,
          adId: decision.ad.adId,
          reason: error instanceof Error ? error.message : "Preroll audio playback failed.",
          elapsedMs: Date.now() - adStartedAt,
        });
      }

      prerollHandledEpisodeIdRef.current = currentEpisode.id;
      return {
        requestId: decision.requestId,
      };
    } catch (error) {
      void emitPlaybackAdEvent({
        requestId,
        eventName: "preroll_failed",
        episodeId: currentEpisode.id,
        reason: error instanceof Error ? error.message : "Playback ad decision failed.",
      });
      prerollHandledEpisodeIdRef.current = currentEpisode.id;
      return { requestId };
    } finally {
      setPlaybackMessage(null);
    }
  }, [
    currentEpisode,
    emitPlaybackAdEvent,
    markPrerollServed,
    monetization.adPolicy.prerollDailyCount,
    monetization.adPolicy.prerollLastDayKey,
    monetization.adPolicy.prerollLastServedAt,
    monetization.entitlements.proAccess,
    monetization.planTier,
    playPrerollAd,
    recordPrerollAttempt,
    syncPrerollDay,
  ]);

  const startContentPlayback = useCallback(
    async (requestId: string): Promise<void> => {
      if (!soundRef.current || !currentEpisode) {
        return;
      }

      await soundRef.current.playAsync();
      setStatus("playing");

      if (contentPlaybackEventEpisodeIdRef.current !== currentEpisode.id) {
        contentPlaybackEventEpisodeIdRef.current = currentEpisode.id;
        void emitPlaybackAdEvent({
          requestId,
          eventName: "content_playback_started",
          episodeId: currentEpisode.id,
        });
      }
    },
    [currentEpisode, emitPlaybackAdEvent, setStatus]
  );

  const togglePlayback = useCallback(async () => {
    if (!soundRef.current || !currentEpisode) {
      return;
    }

    setLoading(true);
    try {
      if (playbackStatus === "playing") {
        await soundRef.current.pauseAsync();
        setStatus("paused");
        setPlaybackMessage(null);
      } else {
        let requestId = createPrerollRequestId(currentEpisode.id);
        if (prerollHandledEpisodeIdRef.current !== currentEpisode.id) {
          const prerollOutcome = await runPrerollFlow();
          requestId = prerollOutcome.requestId;
        }

        await startContentPlayback(requestId);
      }
    } catch (error) {
      setStatus("error");
      setAudioError(error instanceof Error ? error.message : "Playback error.");
      setPlaybackMessage(null);
    } finally {
      setLoading(false);
    }
  }, [currentEpisode, playbackStatus, runPrerollFlow, setAudioError, setStatus, startContentPlayback]);

  const seekBy = useCallback(async (millis: number) => {
    if (!soundRef.current) {
      return;
    }

    const currentStatus = await soundRef.current.getStatusAsync();
    if (!currentStatus.isLoaded) {
      return;
    }

    const next = Math.max(0, currentStatus.positionMillis + millis);
    await soundRef.current.setPositionAsync(next);
  }, []);

  return {
    isReady: Boolean(currentEpisode?.audioUrl),
    isPlaying: playbackStatus === "playing",
    loading,
    playbackMessage,
    togglePlayback,
    seekBy,
  };
}
