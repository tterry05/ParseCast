import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, type AppStateStatus } from "react-native";

import { audioService, monetizationService } from "@/src/services";
import { useAudioStore, useUserStore } from "@/src/store";
import type { PlaybackStatus } from "@/src/types/audio";
import type { PlaybackAdEventRequest } from "@/src/types";
import { createClientLogger } from "@/src/utils/client-logger";
import { preloadNextEpisodeAudio, resetPreloadState } from "@/src/utils/preload-next-episode";

type AudioStatus = import("expo-audio").AudioStatus;
type ExpoAudioModule = typeof import("expo-audio");
type AudioPlayer = import("expo-audio").AudioPlayer;
type PlayerSubscription = { remove: () => void };

const EXPO_AUDIO_UNAVAILABLE_PREFIX = "expo-audio native module is unavailable in this app binary.";
const DEFAULT_PREROLL_TIMEOUT_MS = 2500;
const MAX_PREROLL_TIMEOUT_MS = 15000;
const DEFAULT_PLAYBACK_AD_INTERVAL_MS = 120000;
const MIN_PLAYBACK_AD_INTERVAL_MS = 1000;
const MAX_PLAYBACK_AD_INTERVAL_MS = 1800000;
const PLAYBACK_VIDEO_AD_DURATION_SECONDS = 30;
const PLAYER_EXIT_DEDUP_WINDOW_MS = 1000;
const MAX_EFFECTIVE_LISTEN_TICK_MS = 5000;
const SEEK_PROGRESS_CONFIRMATION_TOLERANCE_MS = 2000;
const SEEK_PROGRESS_CONFIRMATION_TIMEOUT_MS = 3000;
const QUEUED_PLAYBACK_WATCHDOG_MS = 6000;
const MAX_QUEUED_PLAYBACK_RELOAD_ATTEMPTS = 2;

const logger = createClientLogger("player-hook");

interface LoadedExpoAudioModule {
  module: ExpoAudioModule | null;
  reason?: string;
}

interface PrerollPolicySnapshot {
  timeoutMs: number;
  intervalMs: number;
}

interface PlaybackRequestOptions {
  requestId: string;
  source: "toggle" | "queued";
}

type PlaybackSnapshot = {
  episodeId: string;
  positionMillis: number;
  capturedAt: number;
};

let sharedPlaybackSnapshot: PlaybackSnapshot | null = null;

function loadExpoAudioModule(): LoadedExpoAudioModule {
  try {
    const module = require("expo-audio") as ExpoAudioModule;
    if (!module.createAudioPlayer || !module.setAudioModeAsync) {
      return {
        module: null,
        reason: `${EXPO_AUDIO_UNAVAILABLE_PREFIX} Audio APIs are not available in this runtime.`,
      };
    }

    return {
      module,
    };
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown load error.";
    return {
      module: null,
      reason: `${EXPO_AUDIO_UNAVAILABLE_PREFIX} ${detail}`,
    };
  }
}

function sanitizeAudioUrlForLog(audioUrl: string): { host: string | null; pathPreview: string | null } {
  const trimmed = audioUrl.trim();
  if (trimmed.length === 0) {
    return { host: null, pathPreview: null };
  }

  try {
    const parsed = new URL(trimmed);
    return {
      host: parsed.host,
      pathPreview: parsed.pathname.slice(0, 160),
    };
  } catch {
    return {
      host: null,
      pathPreview: trimmed.slice(0, 160),
    };
  }
}

// Minimal stubs to satisfy typechecking in environments where full helpers may be defined elsewhere.
async function resolvePlaybackUri(episode: any): Promise<{ uri: string; isLocal?: boolean; wasLocalFileMissing?: boolean; usedRemoteFallback?: boolean }> {
  const audioUrl = typeof episode?.audioUrl === "string" ? episode.audioUrl.trim() : "";
  const remoteAudioUrl = typeof episode?.remoteAudioUrl === "string" ? episode.remoteAudioUrl.trim() : "";
  const fallbackUri = remoteAudioUrl.length > 0 ? remoteAudioUrl : audioUrl;

  if (audioUrl.startsWith("file://")) {
    try {
      const fileSystem = require("expo-file-system") as typeof import("expo-file-system");
      const localFile = new fileSystem.File(audioUrl);
      if (localFile.exists) {
        return { uri: audioUrl, isLocal: true, wasLocalFileMissing: false, usedRemoteFallback: false };
      }
    } catch {
      // Fall through to the remote fallback below.
    }

    return {
      uri: fallbackUri,
      isLocal: false,
      wasLocalFileMissing: true,
      usedRemoteFallback: fallbackUri !== audioUrl,
    };
  }

  return {
    uri: audioUrl || fallbackUri,
    isLocal: false,
    wasLocalFileMissing: false,
    usedRemoteFallback: false,
  };
}

function canShowIntervalVideoAds(appState: unknown): boolean {
  return isAppStateForeground(appState);
}

async function playIntervalVideoAd(ad: any): Promise<void> {
  if (monetizationService && typeof (monetizationService as any).showPlaybackVideoAd === "function") {
    await (monetizationService as any).showPlaybackVideoAd();
  }
}

function mapStatus(
  status: AudioStatus,
  fallbackDurationMillis = 0
): { positionMillis: number; durationMillis: number } {
  if (!status.isLoaded) {
    return {
      positionMillis: 0,
      durationMillis: 0,
    };
  }

  const mappedDurationMillis = Math.round(status.duration * 1000);
  return {
    positionMillis: Math.round(status.currentTime * 1000),
    durationMillis: mappedDurationMillis > 0 ? mappedDurationMillis : Math.max(0, fallbackDurationMillis),
  };
}

function mapAudioStatusToPlaybackStatus(status: AudioStatus): PlaybackStatus {
  if (!status.isLoaded || status.isBuffering) {
    return "loading";
  }

  if (status.playing) {
    return "playing";
  }

  return "paused";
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

function clampPlaybackAdIntervalMs(valueSeconds: number): number {
  if (!Number.isFinite(valueSeconds) || valueSeconds <= 0) {
    return DEFAULT_PLAYBACK_AD_INTERVAL_MS;
  }

  const nextIntervalMs = Math.round(valueSeconds * 1000);
  return Math.min(Math.max(nextIntervalMs, MIN_PLAYBACK_AD_INTERVAL_MS), MAX_PLAYBACK_AD_INTERVAL_MS);
}

function isAppStateForeground(appState: unknown): boolean {
  return appState !== "background" && appState !== "inactive";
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

function clearPlayer(
  playerRef: { current: AudioPlayer | null },
  subscriptionRef: { current: PlayerSubscription | null }
): void {
  if (subscriptionRef.current) {
    subscriptionRef.current.remove();
    subscriptionRef.current = null;
  }

  if (playerRef.current) {
    playerRef.current.remove();
    playerRef.current = null;
  }
}

export interface PlayerState {
  isReady: boolean;
  isPlaying: boolean;
  loading: boolean;
  playbackMessage: string | null;
  playbackSpeed: number;
  togglePlayback: () => Promise<void>;
  seekBy: (millis: number) => Promise<void>;
  setPlaybackSpeed: (speed: number) => void;
  skipNext: () => void;
  skipPrevious: () => void;
  handlePlayerExit: () => Promise<void>;
}

export function usePlayer(): PlayerState {
  const currentEpisode = useAudioStore((state) => state.currentEpisode);
  const progress = useAudioStore((state) => state.progress);
  const playbackStatus = useAudioStore((state) => state.status);
  const playbackSpeed = useAudioStore((state) => state.playbackSpeed);
  const queue = useAudioStore((state) => state.queue);
  const setStatus = useAudioStore((state) => state.setStatus);
  const setProgress = useAudioStore((state) => state.setProgress);
  const setAudioError = useAudioStore((state) => state.setAudioError);
  const setPlaybackSpeed = useAudioStore((state) => state.setPlaybackSpeed);
  const skipNextInStore = useAudioStore((state) => state.skipNext);
  const skipPreviousInStore = useAudioStore((state) => state.skipPrevious);

  const monetization = useUserStore((state) => state.monetization);
  const adsEnabled = useUserStore((state) => state.safetyToggles.adsEnabled);
  const recordPrerollAttempt = useUserStore((state) => state.recordPrerollAttempt);
  const markPrerollServed = useUserStore((state) => state.markPrerollServed);
  const syncPrerollDay = useUserStore((state) => state.syncPrerollDay);

  const soundRef = useRef<AudioPlayer | null>(null);
  const soundStatusSubscriptionRef = useRef<PlayerSubscription | null>(null);
  const activeContentEpisodeIdRef = useRef<string | null>(null);
  const contentPlaybackEventEpisodeIdRef = useRef<string | null>(null);
  const sessionPlaybackStartsRef = useRef(0);
  const pendingPlayIntentEpisodeIdRef = useRef<string | null>(null);
  const currentEpisodeRef = useRef(currentEpisode);
  const monetizationRef = useRef(monetization);
  const adsEnabledRef = useRef(adsEnabled);
  const isMountedRef = useRef(true);
  const recordPlayHandledEpisodeIdsRef = useRef<Set<string>>(new Set());
  const effectiveListenMsByEpisodeRef = useRef<Map<string, number>>(new Map());
  const nextAdTriggerListenMsByEpisodeRef = useRef<Map<string, number>>(new Map());
  const intervalAdInFlightEpisodeIdRef = useRef<string | null>(null);
  const pendingIntervalAdEpisodeIdRef = useRef<string | null>(null);
  const playbackStatusRef = useRef(playbackStatus);
  const appStateRef = useRef<AppStateStatus>(AppState.currentState);
  const lastListenTickAtRef = useRef<number | null>(null);
  const lastListenEpisodeIdRef = useRef<string | null>(null);
  const accumulateEffectiveListeningRef = useRef<(nowMs: number, fallbackDeltaMs?: number) => number>(() => 0);
  const suppressNextProgressResetRef = useRef(false);
  const pendingSeekPositionMillisRef = useRef<number | null>(null);
  const pendingSeekRequestedAtRef = useRef<number | null>(null);
  const lastHandledPlayerExitRef = useRef<{ episodeId: string; handledAt: number } | null>(null);
  const progressRef = useRef(progress);
  const queuedPlaybackWatchdogTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queuedPlaybackReloadAttemptsRef = useRef(0);
  const queuedPlaybackAutostartInFlightRef = useRef(false);
  const prerollPolicyRef = useRef<PrerollPolicySnapshot>({
    timeoutMs: clampPrerollTimeout(monetization.adPolicy.prerollTimeoutMs),
    intervalMs: clampPlaybackAdIntervalMs(monetization.adPolicy.prerollCooldownSeconds),
  });

  const [episodeLoadAttempt, setEpisodeLoadAttempt] = useState(0);
  const [loading, setLoading] = useState(false);
  const [playbackMessage, setPlaybackMessage] = useState<string | null>(null);
  const [pendingPlayIntentEpisodeId, setPendingPlayIntentEpisodeId] = useState<string | null>(null);
  const ownsPlaybackMessage = Boolean(playbackMessage);
  const maybeTriggerIntervalVideoAdRef = useRef<(episodeId: string, listenedMs: number) => void>(() => {});
  const intervalVideoAdInFlightRef = useRef<boolean | null>(null);

  const clearQueuedPlaybackWatchdog = useCallback(() => {
    if (queuedPlaybackWatchdogTimeoutRef.current) {
      clearTimeout(queuedPlaybackWatchdogTimeoutRef.current);
      queuedPlaybackWatchdogTimeoutRef.current = null;
    }
  }, []);

  const setPendingPlayIntent = useCallback(
    (episodeId: string | null) => {
      const previousEpisodeId = pendingPlayIntentEpisodeIdRef.current;
      pendingPlayIntentEpisodeIdRef.current = episodeId;
      setPendingPlayIntentEpisodeId(episodeId);

      if (episodeId === null) {
        clearQueuedPlaybackWatchdog();
        queuedPlaybackReloadAttemptsRef.current = 0;
        queuedPlaybackAutostartInFlightRef.current = false;
        return;
      }

      if (previousEpisodeId !== episodeId) {
        queuedPlaybackReloadAttemptsRef.current = 0;
      }
    },
    [clearQueuedPlaybackWatchdog]
  );

  const teardownContentPlayer = useCallback(
    (reason: string, nextEpisodeId: string | null): void => {
      const player = soundRef.current;
      const activeEpisodeId = activeContentEpisodeIdRef.current;
      if (!player) {
        activeContentEpisodeIdRef.current = null;
        return;
      }

      const status = player.currentStatus;
      const baseMetadata = {
        reason,
        activeEpisodeId,
        nextEpisodeId,
        isLoaded: status.isLoaded,
        wasPlaying: status.isLoaded ? status.playing : false,
        positionMillis: status.isLoaded ? Math.round(status.currentTime * 1000) : null,
        durationMillis: status.isLoaded ? Math.round(status.duration * 1000) : null,
      };

      activeContentEpisodeIdRef.current = null;
      logger.info("playback.content.teardown.start", baseMetadata);
      try {
        if (status.isLoaded && status.playing) {
          player.pause();
          logger.info("playback.content.teardown.paused", {
            reason,
            activeEpisodeId,
            nextEpisodeId,
          });
        }
      } catch (error) {
        logger.error("playback.content.teardown.pause-failed", error, baseMetadata);
      } finally {
        clearPlayer(soundRef, soundStatusSubscriptionRef);
      }

      logger.info("playback.content.teardown.complete", {
        reason,
        activeEpisodeId,
        nextEpisodeId,
      });
    },
    []
  );

  useEffect(() => {
    currentEpisodeRef.current = currentEpisode;
  }, [currentEpisode]);

  useEffect(() => {
    progressRef.current = progress;
  }, [progress]);

  useEffect(() => {
    monetizationRef.current = monetization;
  }, [monetization]);

  useEffect(() => {
    adsEnabledRef.current = adsEnabled;
  }, [adsEnabled]);

  useEffect(() => {
    playbackStatusRef.current = playbackStatus;
  }, [playbackStatus]);

  useEffect(() => {
    prerollPolicyRef.current = {
      timeoutMs: clampPrerollTimeout(monetization.adPolicy.prerollTimeoutMs),
      intervalMs: clampPlaybackAdIntervalMs(monetization.adPolicy.prerollCooldownSeconds),
    };
  }, [monetization.adPolicy.prerollCooldownSeconds, monetization.adPolicy.prerollTimeoutMs]);

  useEffect(() => {
    const configureAudio = async () => {
      logger.info("module.load.start", {
        hasEpisode: Boolean(currentEpisode?.audioUrl),
        playbackStatus,
      });
      const loaded = loadExpoAudioModule();
      if (!loaded.module) {
        logger.error("module.load.failed", new Error(loaded.reason ?? EXPO_AUDIO_UNAVAILABLE_PREFIX), {
          playbackStatus,
        });
        setStatus("error");
        setAudioError(loaded.reason ?? EXPO_AUDIO_UNAVAILABLE_PREFIX);
        return;
      }

      logger.info("module.load.success", {
        hasCreateAudioPlayer: Boolean(loaded.module.createAudioPlayer),
        hasSetAudioModeAsync: Boolean(loaded.module.setAudioModeAsync),
      });
      try {
        await loaded.module.setAudioModeAsync({
          allowsRecording: false,
          playsInSilentMode: true,
          shouldPlayInBackground: true,
          shouldRouteThroughEarpiece: false,
          interruptionMode: "duckOthers",
        });
        logger.info("module.config.success", {
          playsInSilentMode: true,
          shouldPlayInBackground: true,
          interruptionMode: "duckOthers",
        });
      } catch (error) {
        logger.error("module.config.failed", error, {
          playbackStatus,
        });
        setStatus("error");
        setAudioError(error instanceof Error ? error.message : "Audio mode configuration failed.");
      }
    };

    void configureAudio();
  }, [setAudioError, setStatus]);

  useEffect(() => {
    const load = async () => {
      if (!currentEpisode?.audioUrl) {
        logger.info("episode.load.cleared", {
          hadEpisode: Boolean(currentEpisode),
          pendingPlayIntentEpisodeId: pendingPlayIntentEpisodeIdRef.current,
        });
        setPendingPlayIntent(null);
        lastListenEpisodeIdRef.current = null;
        lastListenTickAtRef.current = null;
        pendingSeekPositionMillisRef.current = null;
        pendingSeekRequestedAtRef.current = null;
        pendingIntervalAdEpisodeIdRef.current = null;
        intervalAdInFlightEpisodeIdRef.current = null;
        nextAdTriggerListenMsByEpisodeRef.current.clear();
        effectiveListenMsByEpisodeRef.current.clear();
        sharedPlaybackSnapshot = null;
        teardownContentPlayer("episode-cleared", null);
        if (!suppressNextProgressResetRef.current) {
          setProgress({ positionMillis: 0, durationMillis: 0 });
        } else {
          suppressNextProgressResetRef.current = false;
        }
        setStatus("idle");
        setPlaybackMessage(null);
        return;
      }

      const audioUrlLog = sanitizeAudioUrlForLog(currentEpisode.audioUrl);
      if (
        pendingPlayIntentEpisodeIdRef.current &&
        pendingPlayIntentEpisodeIdRef.current !== currentEpisode.id
      ) {
        logger.info("playback.toggle.queued-stale-cleared", {
          pendingEpisodeId: pendingPlayIntentEpisodeIdRef.current,
          currentEpisodeId: currentEpisode.id,
        });
        setPendingPlayIntent(null);
      }
      logger.info("episode.load.start", {
        episodeId: currentEpisode.id,
        subreddit: currentEpisode.subreddit,
        audioUrlHost: audioUrlLog.host,
        audioUrlPathPreview: audioUrlLog.pathPreview,
        pendingPlayIntentEpisodeId: pendingPlayIntentEpisodeIdRef.current,
      });
      setLoading(true);
      setStatus("loading");
      setAudioError(null);
      if (pendingPlayIntentEpisodeIdRef.current !== currentEpisode.id) {
        setPlaybackMessage(null);
      }
      pendingSeekPositionMillisRef.current = null;
      pendingSeekRequestedAtRef.current = null;
      suppressNextProgressResetRef.current = false;

      try {
        const loaded = loadExpoAudioModule();
        if (!loaded.module) {
          throw new Error(loaded.reason ?? EXPO_AUDIO_UNAVAILABLE_PREFIX);
        }

        teardownContentPlayer("episode-load-start", currentEpisode.id);

        // Resolve playback URI with local download preference
        const resolvedUri = await resolvePlaybackUri(currentEpisode);
        logger.info("playback.uri-resolved", {
          episodeId: currentEpisode.id,
          isLocal: resolvedUri.isLocal,
          wasLocalFileMissing: resolvedUri.wasLocalFileMissing,
          usedRemoteFallback: resolvedUri.usedRemoteFallback,
        });

        const player = loaded.module.createAudioPlayer({ uri: resolvedUri.uri }, { updateInterval: 250 });
        const statusSubscription = player.addListener("playbackStatusUpdate", (status) => {
          if (soundRef.current !== player || activeContentEpisodeIdRef.current !== currentEpisode.id) {
            logger.debug("episode.status.stale-ignored", {
              episodeId: currentEpisode.id,
              activeEpisodeId: activeContentEpisodeIdRef.current,
              isActivePlayer: soundRef.current === player,
            });
            return;
          }

          const nextProgress = mapStatus(status, progressRef.current.durationMillis);
          const pendingSeekPositionMillis = pendingSeekPositionMillisRef.current;
          if (pendingSeekPositionMillis !== null) {
            if (!status.isLoaded) {
              return;
            }

            const pendingSeekRequestedAt = pendingSeekRequestedAtRef.current;
            const hasSeekConfirmationTimedOut =
              pendingSeekRequestedAt !== null &&
              Date.now() - pendingSeekRequestedAt >= SEEK_PROGRESS_CONFIRMATION_TIMEOUT_MS;
            const isSeekPositionConfirmed =
              Math.abs(nextProgress.positionMillis - pendingSeekPositionMillis) <=
                SEEK_PROGRESS_CONFIRMATION_TOLERANCE_MS;
            if (!isSeekPositionConfirmed && !hasSeekConfirmationTimedOut) {
              return;
            }

            pendingSeekPositionMillisRef.current = null;
            pendingSeekRequestedAtRef.current = null;
            suppressNextProgressResetRef.current = false;
          }

          setProgress(nextProgress);
          setStatus(mapAudioStatusToPlaybackStatus(status));
          if (
            pendingPlayIntentEpisodeIdRef.current === currentEpisode.id &&
            status.isLoaded &&
            !status.playing &&
            !status.didJustFinish
          ) {
            void playCurrentEpisode({
              requestId: createPrerollRequestId(currentEpisode.id),
              source: "queued",
            });
          }
          if (status.didJustFinish) {
            accumulateEffectiveListeningRef.current(Date.now());
            logger.info("episode.playback.finished", {
              episodeId: currentEpisode.id,
            });
          }
        });

        soundRef.current = player;
        soundStatusSubscriptionRef.current = statusSubscription;
        activeContentEpisodeIdRef.current = currentEpisode.id;
        effectiveListenMsByEpisodeRef.current.set(currentEpisode.id, 0);
        nextAdTriggerListenMsByEpisodeRef.current.set(currentEpisode.id, prerollPolicyRef.current.intervalMs);
        pendingIntervalAdEpisodeIdRef.current = null;
        intervalAdInFlightEpisodeIdRef.current = null;
        recordPlayHandledEpisodeIdsRef.current.delete(currentEpisode.id);
        lastListenEpisodeIdRef.current = currentEpisode.id;
        lastListenTickAtRef.current = null;
        contentPlaybackEventEpisodeIdRef.current = null;
        const initialStatus = mapStatus(player.currentStatus);
        if (sharedPlaybackSnapshot?.episodeId === currentEpisode.id) {
          const currentTimeSeconds = initialStatus.positionMillis / 1000;
          const durationSeconds = initialStatus.durationMillis > 0 ? initialStatus.durationMillis / 1000 : player.currentStatus.duration;
          const maxSeekTime = Number.isFinite(durationSeconds) && durationSeconds > 0
            ? Math.max(0, durationSeconds - 0.05)
            : currentTimeSeconds;
          const requestedSeekTime = Math.min(
            maxSeekTime,
            Math.max(0, sharedPlaybackSnapshot.positionMillis / 1000)
          );
          if (Math.abs(requestedSeekTime - currentTimeSeconds) > 0.5) {
            await player.seekTo(requestedSeekTime);
          }
          setProgress({
            positionMillis: Math.round(requestedSeekTime * 1000),
            durationMillis: initialStatus.durationMillis,
          });
        } else {
          setProgress(initialStatus);
        }
        setStatus(mapAudioStatusToPlaybackStatus(player.currentStatus));
        logger.info("episode.load.success", {
          episodeId: currentEpisode.id,
          isLoaded: player.currentStatus.isLoaded,
          currentTime: player.currentStatus.isLoaded ? Math.round(player.currentStatus.currentTime * 1000) : 0,
          duration: player.currentStatus.isLoaded ? Math.round(player.currentStatus.duration * 1000) : 0,
          willAutoPlay: pendingPlayIntentEpisodeIdRef.current === currentEpisode.id,
        });
        sharedPlaybackSnapshot = null;

        if (pendingPlayIntentEpisodeIdRef.current === currentEpisode.id) {
          void playCurrentEpisode({
            requestId: createPrerollRequestId(currentEpisode.id),
            source: "queued",
          });
        }
      } catch (error) {
        logger.error("episode.load.failed", error, {
          episodeId: currentEpisode.id,
        });
        setPendingPlayIntent(null);
        setStatus("error");
        setAudioError(error instanceof Error ? error.message : "Audio load failed.");
      } finally {
        setLoading(false);
      }
    };

    void load();

    return () => {
      const activeEpisodeId = currentEpisodeRef.current?.id;
      const activeStatus = soundRef.current?.currentStatus;
      if (activeEpisodeId && activeStatus?.isLoaded) {
        sharedPlaybackSnapshot = {
          episodeId: activeEpisodeId,
          positionMillis: Math.round(activeStatus.currentTime * 1000),
          capturedAt: Date.now(),
        };
      }
      teardownContentPlayer("episode-effect-cleanup", currentEpisode?.id ?? null);
    };
  }, [
    currentEpisode?.id,
    currentEpisode?.audioUrl,
    episodeLoadAttempt,
    setAudioError,
    setProgress,
    setStatus,
    teardownContentPlayer,
  ]);

  useEffect(() => {
    if (soundRef.current) {
      soundRef.current.setPlaybackRate(playbackSpeed);
    }
  }, [playbackSpeed]);

  const emitPlaybackAdEvent = useCallback(async (request: PlaybackAdEventRequest): Promise<void> => {
    const result = await monetizationService.trackPlaybackAdEvent(request);
    if (result.error && __DEV__) {
      console.warn(`[player] playback ad event failed (${request.eventName}):`, result.error.detail ?? result.error.title);
    }
  }, []);

  const triggerIntervalPlaybackAd = useCallback(
    async (episodeId: string, triggerAtMs: number): Promise<void> => {
      if (intervalAdInFlightEpisodeIdRef.current) {
        return;
      }

      const currentMonetization = monetizationRef.current;
      const areAdsEnabled = adsEnabledRef.current;
      const hasActivePro =
        !areAdsEnabled || currentMonetization.planTier === "pro" || currentMonetization.entitlements.proAccess === "active";
      if (hasActivePro) {
        pendingIntervalAdEpisodeIdRef.current = null;
        return;
      }

      if (!isAppStateForeground(appStateRef.current)) {
        pendingIntervalAdEpisodeIdRef.current = episodeId;
        return;
      }

      nextAdTriggerListenMsByEpisodeRef.current.set(episodeId, triggerAtMs + prerollPolicyRef.current.intervalMs);
      intervalAdInFlightEpisodeIdRef.current = episodeId;
      pendingIntervalAdEpisodeIdRef.current = null;

      const requestId = createPrerollRequestId(episodeId);
      const dayKey = getUtcDayKey();
      syncPrerollDay(dayKey);
      recordPrerollAttempt(dayKey);
      sessionPlaybackStartsRef.current += 1;

      void emitPlaybackAdEvent({
        requestId,
        eventName: "preroll_requested",
        episodeId,
        reason: "listening_interval",
      });

      if (isMountedRef.current) {
        setPlaybackMessage("Checking video ad availability...");
      }

      const decisionTimeoutMs = prerollPolicyRef.current.timeoutMs;
      let shouldResumeContentPlayback = false;
      const scheduleNextIntervalAfterFailure = (): void => {
        const listenedMs = effectiveListenMsByEpisodeRef.current.get(episodeId) ?? triggerAtMs;
        const nextTrigger = listenedMs + prerollPolicyRef.current.intervalMs;
        const currentScheduledTrigger = nextAdTriggerListenMsByEpisodeRef.current.get(episodeId) ?? 0;
        nextAdTriggerListenMsByEpisodeRef.current.set(episodeId, Math.max(currentScheduledTrigger, nextTrigger));
      };

      try {
        const decisionResult = await withTimeout(
          monetizationService.requestPlaybackAdDecision({
            requestId,
            episodeId,
            sessionPrerollCount: sessionPlaybackStartsRef.current,
            dailyPrerollCount: currentMonetization.adPolicy.prerollDailyCount,
            lastPrerollServedAt: currentMonetization.adPolicy.prerollLastServedAt,
            dayKey: currentMonetization.adPolicy.prerollLastDayKey,
          }),
          decisionTimeoutMs,
          "Playback ad decision timed out."
        );

        if (decisionResult.error) {
          scheduleNextIntervalAfterFailure();
          void emitPlaybackAdEvent({
            requestId,
            eventName: "preroll_failed",
            episodeId,
            reason: decisionResult.error.detail ?? decisionResult.error.title,
          });
          return;
        }

        const decision = decisionResult.data;
        prerollPolicyRef.current = {
          timeoutMs: clampPrerollTimeout(decision.policy.timeoutMs),
          intervalMs: clampPlaybackAdIntervalMs(decision.policy.cooldownSeconds),
        };
        const listenedMs = effectiveListenMsByEpisodeRef.current.get(episodeId) ?? triggerAtMs;
        nextAdTriggerListenMsByEpisodeRef.current.set(episodeId, listenedMs + prerollPolicyRef.current.intervalMs);

        if (!decision.shouldPlayPreroll) {
          return;
        }

        const contentPlayer = soundRef.current;
        if (contentPlayer?.currentStatus.isLoaded && contentPlayer.currentStatus.playing) {
          contentPlayer.pause();
          shouldResumeContentPlayback = true;
          if (isMountedRef.current) {
            setStatus("paused");
          }
        }

        if (isMountedRef.current) {
          setPlaybackMessage(`Playing ${PLAYBACK_VIDEO_AD_DURATION_SECONDS}-second video ad...`);
        }

        lastListenTickAtRef.current = null;
        const adStartedAt = Date.now();
        const adOutcome = await monetizationService.showPlaybackVideoAd();
        if (adOutcome.completed) {
          markPrerollServed(new Date().toISOString());
          void emitPlaybackAdEvent({
            requestId: decision.requestId,
            eventName: "preroll_played",
            episodeId,
            elapsedMs: Date.now() - adStartedAt,
            reason: "listening_interval",
            adNetwork: adOutcome.adNetwork,
            adUnitId: adOutcome.adUnitId,
            ...(decision.ad?.adId ? { adId: decision.ad.adId } : {}),
          });
        } else {
          void emitPlaybackAdEvent({
            requestId: decision.requestId,
            eventName: "preroll_failed",
            episodeId,
            reason: adOutcome.errorReason ?? "Playback video ad failed.",
            elapsedMs: Date.now() - adStartedAt,
            adNetwork: adOutcome.adNetwork,
            adUnitId: adOutcome.adUnitId,
            ...(decision.ad?.adId ? { adId: decision.ad.adId } : {}),
          });
          return;
        }

        if (!canShowIntervalVideoAds(appStateRef.current)) {
          void emitPlaybackAdEvent({
            requestId: decision.requestId,
            eventName: "preroll_failed",
            episodeId,
            ...(decision.ad?.adId ? { adId: decision.ad.adId } : {}),
            reason: "Video ad skipped while app is backgrounded.",
          });
          return;
        }

        const resumedContentPlayer = soundRef.current;
        const shouldResumeContent =
          Boolean(resumedContentPlayer) &&
          activeContentEpisodeIdRef.current === episodeId &&
          Boolean(resumedContentPlayer?.currentStatus?.isLoaded) &&
          Boolean(resumedContentPlayer?.currentStatus?.playing);

        if (shouldResumeContent && resumedContentPlayer) {
          resumedContentPlayer.pause();
          if (isMountedRef.current) {
            setStatus("paused");
          }
        }

        if (ownsPlaybackMessage && isMountedRef.current) {
          setPlaybackMessage("Playing 30-second sponsor video...");
        }

        try {
          await playIntervalVideoAd(decision.ad);
          markPrerollServed(new Date().toISOString());
          void emitPlaybackAdEvent({
            requestId: decision.requestId,
            eventName: "preroll_played",
            episodeId,
            elapsedMs: Date.now() - adStartedAt,
            reason: "interval_30s",
          });
        } catch (error) {
          void emitPlaybackAdEvent({
            requestId: decision.requestId,
            eventName: "preroll_failed",
            episodeId,
            reason: error instanceof Error ? error.message : "30-second video ad playback failed.",
            elapsedMs: Date.now() - adStartedAt,
            adNetwork: adOutcome.adNetwork,
            adUnitId: adOutcome.adUnitId,
            ...(decision.ad?.adId ? { adId: decision.ad.adId } : {}),
          });
        } finally {
          const currentContentPlayer = soundRef.current;
          if (
            shouldResumeContent &&
            currentContentPlayer &&
            activeContentEpisodeIdRef.current === episodeId &&
            currentContentPlayer.currentStatus.isLoaded &&
            !currentContentPlayer.currentStatus.playing
          ) {
            currentContentPlayer.play();
            if (isMountedRef.current) {
              setStatus("playing");
            }
          }
        }
      } catch (error) {
        scheduleNextIntervalAfterFailure();
        void emitPlaybackAdEvent({
          requestId,
          eventName: "preroll_failed",
          episodeId,
          reason: error instanceof Error ? error.message : "Playback ad decision failed.",
        });
      } finally {
        if (shouldResumeContentPlayback) {
          const player = soundRef.current;
          const isEpisodeStillActive = currentEpisodeRef.current?.id === episodeId;
          if (player?.currentStatus.isLoaded && isEpisodeStillActive) {
            try {
              player.play();
              if (isMountedRef.current) {
                setStatus("playing");
              }
            } catch (error) {
              logger.error("playback.video-ad.resume-failed", error, {
                episodeId,
              });
            }
          }
        }

        intervalAdInFlightEpisodeIdRef.current = null;
        if (isMountedRef.current) {
          setPlaybackMessage(null);
        }
      }
    },
    [emitPlaybackAdEvent, markPrerollServed, recordPrerollAttempt, setStatus, syncPrerollDay]
  );

  const maybeScheduleIntervalPlaybackAd = useCallback(
    (episodeId: string, listenedMs: number): void => {
      const currentMonetization = monetizationRef.current;
      const areAdsEnabled = adsEnabledRef.current;
      const hasActivePro =
        !areAdsEnabled || currentMonetization.planTier === "pro" || currentMonetization.entitlements.proAccess === "active";
      if (hasActivePro || intervalAdInFlightEpisodeIdRef.current) {
        pendingIntervalAdEpisodeIdRef.current = null;
        return;
      }

      const intervalMs = prerollPolicyRef.current.intervalMs;
      const nextTriggerMs = nextAdTriggerListenMsByEpisodeRef.current.get(episodeId) ?? intervalMs;
      if (listenedMs < nextTriggerMs) {
        return;
      }

      if (!isAppStateForeground(appStateRef.current)) {
        pendingIntervalAdEpisodeIdRef.current = episodeId;
        return;
      }

      void triggerIntervalPlaybackAd(episodeId, nextTriggerMs);
    },
    [triggerIntervalPlaybackAd]
  );

  useEffect(() => {
    const appStateSubscription = AppState.addEventListener("change", (nextAppState) => {
      appStateRef.current = nextAppState;
      if (!isAppStateForeground(nextAppState)) {
        return;
      }

      const pendingEpisodeId = pendingIntervalAdEpisodeIdRef.current;
      if (!pendingEpisodeId || pendingEpisodeId !== currentEpisodeRef.current?.id) {
        pendingIntervalAdEpisodeIdRef.current = null;
        return;
      }

      if (playbackStatusRef.current !== "playing") {
        return;
      }

      const listenedMs = effectiveListenMsByEpisodeRef.current.get(pendingEpisodeId) ?? 0;
      maybeScheduleIntervalPlaybackAd(pendingEpisodeId, listenedMs);
    });

    return () => {
      appStateSubscription.remove();
    };
  }, [maybeScheduleIntervalPlaybackAd]);

  const maybeRecordPlay = useCallback((episodeId: string): void => {
    if (recordPlayHandledEpisodeIdsRef.current.has(episodeId)) {
      return;
    }

    recordPlayHandledEpisodeIdsRef.current.add(episodeId);
    logger.info("playback.record-play.requested", {
      episodeId,
    });
    void audioService.recordPlay(episodeId).then((result) => {
      if (result.error) {
        logger.warn("playback.record-play.failed", {
          episodeId,
          reason: result.error.detail ?? result.error.title,
        });
        recordPlayHandledEpisodeIdsRef.current.delete(episodeId);
        return;
      }

      logger.info("playback.record-play.recorded", {
        episodeId,
        playCount: result.data?.playCount ?? null,
      });
    });
  }, []);

  const accumulateEffectiveListening = useCallback(
    (nowMs: number, fallbackDeltaMs = 0): number => {
      const episodeId = currentEpisodeRef.current?.id;
      if (!episodeId) {
        lastListenEpisodeIdRef.current = null;
        lastListenTickAtRef.current = null;
        return 0;
      }

      if (lastListenEpisodeIdRef.current !== episodeId) {
        lastListenEpisodeIdRef.current = episodeId;
        lastListenTickAtRef.current = nowMs;
      }

      const previousTickMs = lastListenTickAtRef.current;
      if (previousTickMs === null) {
        lastListenTickAtRef.current = nowMs;
        return effectiveListenMsByEpisodeRef.current.get(episodeId) ?? 0;
      }

      const rawDeltaMs = nowMs - previousTickMs;
      const deltaMs = rawDeltaMs > 0 ? rawDeltaMs : fallbackDeltaMs;
      lastListenTickAtRef.current = nowMs;

      if (deltaMs <= 0) {
        return effectiveListenMsByEpisodeRef.current.get(episodeId) ?? 0;
      }

      const nextListenMs = (effectiveListenMsByEpisodeRef.current.get(episodeId) ?? 0) + Math.min(deltaMs, MAX_EFFECTIVE_LISTEN_TICK_MS);
      effectiveListenMsByEpisodeRef.current.set(episodeId, nextListenMs);
      maybeRecordPlay(episodeId);
      maybeScheduleIntervalPlaybackAd(episodeId, nextListenMs);
      return nextListenMs;
    },
    [maybeRecordPlay, maybeScheduleIntervalPlaybackAd]
  );

  useEffect(() => {
    accumulateEffectiveListeningRef.current = accumulateEffectiveListening;
  }, [accumulateEffectiveListening]);

  useEffect(() => {
    const appStateSubscription = AppState.addEventListener("change", (nextState) => {
      appStateRef.current = nextState;

      if (!canShowIntervalVideoAds(nextState)) {
        const activeEpisodeId = currentEpisodeRef.current?.id;
        if (
          activeEpisodeId &&
          lastListenEpisodeIdRef.current === activeEpisodeId &&
          lastListenTickAtRef.current !== null
        ) {
          accumulateEffectiveListeningRef.current(Date.now());
        }
        lastListenTickAtRef.current = null;
      }
    });

    return () => {
      appStateSubscription.remove();
    };
  }, []);

  useEffect(() => {
    if (playbackStatus !== "playing" || !currentEpisode || !canShowIntervalVideoAds(appStateRef.current)) {
      lastListenTickAtRef.current = null;
      if (!currentEpisode) {
        lastListenEpisodeIdRef.current = null;
      }
      return;
    }

    const nowMs = Date.now();
    if (lastListenEpisodeIdRef.current !== currentEpisode.id) {
      lastListenEpisodeIdRef.current = currentEpisode.id;
    }
    if (lastListenTickAtRef.current === null) {
      lastListenTickAtRef.current = nowMs;
    }

    const intervalId = setInterval(() => {
      accumulateEffectiveListening(Date.now(), 1000);
    }, 1000);

    return () => {
      clearInterval(intervalId);
      if (lastListenEpisodeIdRef.current === currentEpisode.id && lastListenTickAtRef.current !== null) {
        const listenedMs = accumulateEffectiveListening(Date.now());
        void maybeTriggerIntervalVideoAdRef.current(currentEpisode.id, listenedMs);
      }
      lastListenTickAtRef.current = null;
    };
  }, [accumulateEffectiveListening, currentEpisode, playbackStatus]);

  const handlePlayerExit = useCallback(async (): Promise<void> => {
    const episodeId = currentEpisodeRef.current?.id;
    if (!episodeId) {
      return;
    }

    const now = Date.now();
    const lastHandledExit = lastHandledPlayerExitRef.current;
    if (
      lastHandledExit &&
      lastHandledExit.episodeId === episodeId &&
      now - lastHandledExit.handledAt < PLAYER_EXIT_DEDUP_WINDOW_MS
    ) {
      return;
    }
    lastHandledPlayerExitRef.current = { episodeId, handledAt: now };

    if (lastListenEpisodeIdRef.current === episodeId && lastListenTickAtRef.current !== null) {
      accumulateEffectiveListening(Date.now());
    }

    const player = soundRef.current;
    const playerStatus = player?.currentStatus;
    if (playerStatus?.isLoaded) {
      sharedPlaybackSnapshot = {
        episodeId,
        positionMillis: Math.round(playerStatus.currentTime * 1000),
        capturedAt: Date.now(),
      };
    }
    if (player?.currentStatus.isLoaded && player.currentStatus.playing) {
      player.pause();
      if (isMountedRef.current) {
        setStatus("paused");
      }
    }
    pendingIntervalAdEpisodeIdRef.current = null;
  }, [accumulateEffectiveListening, setStatus]);

  useEffect(() => {
    return () => {
      isMountedRef.current = false;
      clearQueuedPlaybackWatchdog();
      void handlePlayerExit();
    };
  }, [clearQueuedPlaybackWatchdog, handlePlayerExit]);

  const startContentPlayback = useCallback(
    async (requestId: string): Promise<void> => {
      if (!soundRef.current || !currentEpisode) {
        logger.debug("playback.content.start-skipped", {
          requestId,
          episodeId: currentEpisode?.id ?? null,
          hasPlayer: Boolean(soundRef.current),
        });
        return;
      }

      const activeEpisodeId = activeContentEpisodeIdRef.current;
      if (activeEpisodeId !== currentEpisode.id) {
        logger.debug("playback.content.start-skipped.episode-mismatch", {
          requestId,
          requestedEpisodeId: currentEpisode.id,
          activeEpisodeId,
        });
        return;
      }

      const currentStatus = soundRef.current.currentStatus;
      logger.debug("playback.content.start", {
        requestId,
        episodeId: currentEpisode.id,
        isLoaded: currentStatus.isLoaded,
        currentTime: currentStatus.isLoaded ? Math.round(currentStatus.currentTime * 1000) : 0,
        duration: currentStatus.isLoaded ? Math.round(currentStatus.duration * 1000) : 0,
      });
      if (currentStatus.isLoaded && currentStatus.duration > 0 && currentStatus.currentTime >= currentStatus.duration - 0.05) {
        await soundRef.current.seekTo(0);
        logger.debug("playback.content.seek-to-start", {
          requestId,
          episodeId: currentEpisode.id,
        });
      }

      soundRef.current.play();
      setStatus("playing");
      maybeRecordPlay(currentEpisode.id);
      logger.info("playback.content.playing", {
        requestId,
        episodeId: currentEpisode.id,
      });

      if (contentPlaybackEventEpisodeIdRef.current !== currentEpisode.id) {
        contentPlaybackEventEpisodeIdRef.current = currentEpisode.id;
        void emitPlaybackAdEvent({
          requestId,
          eventName: "content_playback_started",
          episodeId: currentEpisode.id,
        });
      }
    },
    [currentEpisode, emitPlaybackAdEvent, maybeRecordPlay, setStatus]
  );

  const playCurrentEpisode = useCallback(
    async ({ requestId, source }: PlaybackRequestOptions): Promise<void> => {
      if (!currentEpisode) {
        logger.debug("playback.request.ignored.no-episode", {
          requestId,
          source,
        });
        return;
      }

      const player = soundRef.current;
      const isLoaded = Boolean(player?.currentStatus.isLoaded);
      logger.info("playback.request.start", {
        requestId,
        source,
        episodeId: currentEpisode.id,
        playbackStatus,
        hasPlayer: Boolean(player),
        isLoaded,
      });

      if (!player || !isLoaded) {
        setPendingPlayIntent(currentEpisode.id);
        logger.info("playback.toggle.queued", {
          requestId,
          source,
          episodeId: currentEpisode.id,
          hasPlayer: Boolean(player),
          isLoaded,
        });
        setPlaybackMessage("Audio is still loading. It will start automatically when ready.");
        return;
      }

      if (source === "queued") {
        setPendingPlayIntent(null);
      }

      setLoading(true);
      try {
        if (source === "toggle" && playbackStatus === "playing") {
          logger.info("playback.transition.pause", {
            requestId,
            source,
            episodeId: currentEpisode.id,
          });
          player.pause();
          setStatus("paused");
          setPlaybackMessage(null);
          return;
        }

        await startContentPlayback(requestId);
        setPlaybackMessage(null);
        logger.info("playback.transition.play", {
          requestId,
          source,
          episodeId: currentEpisode.id,
        });
      } catch (error) {
        logger.error("playback.request.failed", error, {
          requestId,
          source,
          episodeId: currentEpisode.id,
        });
        setStatus("error");
        setAudioError(error instanceof Error ? error.message : "Playback error.");
        setPlaybackMessage(null);
      } finally {
        setLoading(false);
      }
    },
    [currentEpisode, playbackStatus, setAudioError, setPendingPlayIntent, setStatus, startContentPlayback]
  );

  useEffect(() => {
    if (!pendingPlayIntentEpisodeId) {
      clearQueuedPlaybackWatchdog();
      return;
    }

    clearQueuedPlaybackWatchdog();
    queuedPlaybackWatchdogTimeoutRef.current = setTimeout(() => {
      queuedPlaybackWatchdogTimeoutRef.current = null;

      if (pendingPlayIntentEpisodeIdRef.current !== pendingPlayIntentEpisodeId) {
        return;
      }

      const activeEpisode = currentEpisodeRef.current;
      if (!activeEpisode || activeEpisode.id !== pendingPlayIntentEpisodeId) {
        setPendingPlayIntent(null);
        setPlaybackMessage(null);
        return;
      }

      const player = soundRef.current;
      if (player?.currentStatus.isLoaded) {
        if (queuedPlaybackAutostartInFlightRef.current) {
          return;
        }

        queuedPlaybackAutostartInFlightRef.current = true;
        void playCurrentEpisode({
          requestId: createPrerollRequestId(activeEpisode.id),
          source: "queued",
        }).finally(() => {
          queuedPlaybackAutostartInFlightRef.current = false;
        });
        return;
      }

      const nextReloadAttempt = queuedPlaybackReloadAttemptsRef.current + 1;
      queuedPlaybackReloadAttemptsRef.current = nextReloadAttempt;

      if (nextReloadAttempt > MAX_QUEUED_PLAYBACK_RELOAD_ATTEMPTS) {
        logger.warn("playback.loading.retry-exhausted", {
          episodeId: activeEpisode.id,
          attempts: nextReloadAttempt,
          watchdogMs: QUEUED_PLAYBACK_WATCHDOG_MS,
        });
        setPendingPlayIntent(null);
        if (isMountedRef.current) {
          setPlaybackMessage(null);
          setStatus("error");
          setAudioError("Audio load timed out. Tap play to retry.");
        }
        return;
      }

      logger.warn("playback.loading.retrying", {
        episodeId: activeEpisode.id,
        attempt: nextReloadAttempt,
        maxAttempts: MAX_QUEUED_PLAYBACK_RELOAD_ATTEMPTS,
      });
      if (isMountedRef.current) {
        setPlaybackMessage("Audio is taking longer than expected. Retrying...");
      }
      setEpisodeLoadAttempt((previousAttempt) => previousAttempt + 1);
    }, QUEUED_PLAYBACK_WATCHDOG_MS);

    return () => {
      clearQueuedPlaybackWatchdog();
    };
  }, [
    clearQueuedPlaybackWatchdog,
    episodeLoadAttempt,
    pendingPlayIntentEpisodeId,
    playCurrentEpisode,
    setAudioError,
    setPendingPlayIntent,
    setStatus,
  ]);

  const togglePlayback = useCallback(async () => {
    if (intervalVideoAdInFlightRef.current) {
      if (isMountedRef.current) {
        setPlaybackMessage("Please wait for the sponsor video to finish.");
      }
      return;
    }

    if (!currentEpisode) {
      logger.debug("playback.toggle.ignored.no-episode", {
        playbackStatus,
        loading,
      });
      setAudioError("No episode is available to play yet.");
      setStatus("error");
      return;
    }

    const player = soundRef.current;
    const isLoaded = Boolean(player?.currentStatus.isLoaded);
      logger.info("playback.toggle.requested", {
        episodeId: currentEpisode.id,
        playbackStatus,
        hasPlayer: Boolean(player),
        isLoaded,
        loading,
        pendingPlayIntentEpisodeId: pendingPlayIntentEpisodeIdRef.current,
      });

    if (!player || !isLoaded) {
      const wasQueued = pendingPlayIntentEpisodeIdRef.current === currentEpisode.id;
      setPendingPlayIntent(wasQueued ? null : currentEpisode.id);
      logger.info(wasQueued ? "playback.toggle.queued-cancelled" : "playback.toggle.queued", {
        episodeId: currentEpisode.id,
        hasPlayer: Boolean(player),
        isLoaded,
      });
      setPlaybackMessage(
        wasQueued
          ? "Queued playback canceled before the audio was ready."
          : "Audio is still loading. It will start automatically when ready."
      );
      return;
    }

    await playCurrentEpisode({
      requestId: createPrerollRequestId(currentEpisode.id),
      source: "toggle",
    });
  }, [currentEpisode, loading, playCurrentEpisode, playbackStatus, setAudioError, setPendingPlayIntent, setPlaybackMessage, setStatus]);

  // Preload the next episode's remote audio earlier to reduce transition latency.
  useEffect(() => {
    if (!currentEpisode || queue.length < 2) {
      resetPreloadState();
      return;
    }

    const currentIndex = queue.findIndex((episode) => episode.id === currentEpisode.id);
    if (currentIndex === -1) {
      resetPreloadState();
      return;
    }

    const nextEpisode = currentIndex < queue.length - 1 ? queue[currentIndex + 1] ?? null : null;

    void preloadNextEpisodeAudio({
      currentEpisodeId: currentEpisode.id,
      nextEpisode,
      isPlaying: playbackStatus === "playing",
    });
  }, [currentEpisode, queue, playbackStatus]);

  const skipToAdjacentEpisode = useCallback(
    (direction: "next" | "previous"): void => {
      if (!currentEpisode || queue.length === 0) {
        return;
      }

      const currentIndex = queue.findIndex((episode) => episode.id === currentEpisode.id);
      if (currentIndex === -1) {
        return;
      }

      const targetIndex =
        direction === "next"
          ? (currentIndex + 1) % queue.length
          : (currentIndex - 1 + queue.length) % queue.length;
      const targetEpisode = queue[targetIndex];
      if (!targetEpisode) {
        return;
      }

      if (playbackStatus === "playing") {
        setPendingPlayIntent(targetEpisode.id);
      }

      if (direction === "next") {
        skipNextInStore();
        return;
      }

      skipPreviousInStore();
    },
    [currentEpisode, playbackStatus, queue, setPendingPlayIntent, skipNextInStore, skipPreviousInStore]
  );

  const handleSkipNext = useCallback(() => {
    skipToAdjacentEpisode("next");
  }, [skipToAdjacentEpisode]);

  const handleSkipPrevious = useCallback(() => {
    skipToAdjacentEpisode("previous");
  }, [skipToAdjacentEpisode]);

  const seekBy = useCallback(async (millis: number) => {
    if (intervalVideoAdInFlightRef.current) {
      return;
    }

    if (!soundRef.current) {
      return;
    }

    const currentStatus = soundRef.current.currentStatus;
    if (!currentStatus.isLoaded) {
      return;
    }

    const currentTimeSeconds = currentStatus.currentTime;
    const durationSeconds = currentStatus.duration > 0 ? currentStatus.duration : Number.POSITIVE_INFINITY;
    const next = Math.min(durationSeconds, Math.max(0, currentTimeSeconds + millis / 1000));
    const nextPositionMillis = Math.round(next * 1000);
    const statusDurationMillis = currentStatus.duration > 0 ? Math.round(currentStatus.duration * 1000) : 0;
    const fallbackEpisodeDurationMillis = Math.round((currentEpisodeRef.current?.durationSeconds ?? 0) * 1000);
    const nextDurationMillis =
      statusDurationMillis > 0
        ? statusDurationMillis
        : progressRef.current.durationMillis > 0
          ? progressRef.current.durationMillis
          : Math.max(0, fallbackEpisodeDurationMillis);

    suppressNextProgressResetRef.current = true;
    pendingSeekPositionMillisRef.current = nextPositionMillis;
    pendingSeekRequestedAtRef.current = Date.now();
    setProgress({
      positionMillis: nextPositionMillis,
      durationMillis: nextDurationMillis,
    });
    try {
      await soundRef.current.seekTo(next);
    } catch (error) {
      pendingSeekPositionMillisRef.current = null;
      pendingSeekRequestedAtRef.current = null;
      suppressNextProgressResetRef.current = false;
      throw error;
    }
  }, []);

  const isPlaybackLoading = loading || playbackStatus === "loading";

  return {
    isReady: Boolean(currentEpisode?.audioUrl),
    isPlaying: playbackStatus === "playing",
    loading: isPlaybackLoading,
    playbackMessage,
    playbackSpeed,
    togglePlayback,
    seekBy,
    setPlaybackSpeed,
    skipNext: handleSkipNext,
    skipPrevious: handleSkipPrevious,
    handlePlayerExit,
  };
}

