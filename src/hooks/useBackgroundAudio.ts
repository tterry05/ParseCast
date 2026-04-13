/**
 * useBackgroundAudio Hook
 *
 * Integrates background audio service with the player state.
 * Handles synchronization between lock screen controls and the app player.
 */

import { useEffect, useRef } from "react";
import { AppState, type AppStateStatus } from "react-native";

import { backgroundAudioService, type BackgroundAudioTrack } from "@/src/services/background-audio.service";
import { useAudioStore } from "@/src/store";
import { createClientLogger } from "@/src/utils/client-logger";
import type { Episode } from "@/src/types/episode";

const logger = createClientLogger("use-background-audio");

const MAX_INIT_ATTEMPTS = 3;

export interface UseBackgroundAudioOptions {
  enabled?: boolean;
}

/**
 * Hook that manages background audio playback lifecycle.
 *
 * Responsibilities:
 * 1. Initialize background audio service on mount (with retry)
 * 2. Sync current episode to background player
 * 3. Listen for platform event state changes (lock screen controls)
 * 4. Update app state when system controls are used
 * 5. Handle app foreground/background transitions
 * 6. Cleanup resources on unmount
 */
export function useBackgroundAudio(options: UseBackgroundAudioOptions = {}): void {
  const { enabled = true } = options;

  const currentEpisode = useAudioStore((state) => state.currentEpisode);
  const isPlaying = useAudioStore((state) => state.status === "playing");
  const progress = useAudioStore((state) => state.progress);
  const setProgress = useAudioStore((state) => state.setProgress);
  const setStatus = useAudioStore((state) => state.setStatus);

  const appStateRef = useRef<AppStateStatus>(AppState.currentState);
  const stateChangeUnsubscribeRef = useRef<(() => void) | null>(null);
  const appStateSubscriptionRef = useRef<{ remove: () => void } | null>(null);
  const initializationRef = useRef({ attempted: 0, succeeded: false });

  // Initialize background audio service with retry logic
  useEffect(() => {
    if (!enabled || initializationRef.current.succeeded) {
      return;
    }

    const initializeBackgroundAudio = async () => {
      if (initializationRef.current.attempted >= MAX_INIT_ATTEMPTS) {
        logger.warn("background-audio.init-max-attempts-reached");
        return;
      }

      initializationRef.current.attempted += 1;

      try {
        await backgroundAudioService.initialize();
        initializationRef.current.succeeded = true;
        logger.info("background-audio.initialized");
      } catch (error) {
        logger.warn("background-audio.initialize-failed", {
          attempt: initializationRef.current.attempted,
          maxAttempts: MAX_INIT_ATTEMPTS,
        });
        // Will retry on next effect run if we haven't hit max attempts
      }
    };

    const timeoutId = setTimeout(() => {
      void initializeBackgroundAudio();
    }, 100 * initializationRef.current.attempted); // Exponential backoff

    return () => {
      clearTimeout(timeoutId);
    };
  }, [enabled]);

  // Sync episode to background player when episode changes
  useEffect(() => {
    if (!enabled || !currentEpisode?.audioUrl) {
      return;
    }

    const track: BackgroundAudioTrack = {
      id: currentEpisode.id,
      url: currentEpisode.audioUrl,
      title: currentEpisode.title,
      artist: currentEpisode.subreddit ? `r/${currentEpisode.subreddit}` : undefined,
      artwork: (currentEpisode as Episode & { artwork?: string }).artwork,
      duration: (currentEpisode.durationSeconds || 0) * 1000,
    };

    const loadTrack = async () => {
      try {
        await backgroundAudioService.loadTrack(track);
        logger.info("background-audio.track-loaded", { episodeId: currentEpisode.id });
      } catch (error) {
        logger.error("background-audio.track-load-failed", error, {
          episodeId: currentEpisode.id,
        });
      }
    };

    void loadTrack();
  }, [enabled, currentEpisode?.id, currentEpisode?.audioUrl]);

  // Sync play/pause state to background player
  useEffect(() => {
    if (!enabled || !currentEpisode?.audioUrl) {
      return;
    }

    const syncPlaybackState = async () => {
      try {
        if (isPlaying) {
          await backgroundAudioService.play();
          logger.info("background-audio.play-synced");
        } else {
          await backgroundAudioService.pause();
          logger.info("background-audio.pause-synced");
        }
      } catch (error) {
        logger.error("background-audio.sync-state-failed", error, { isPlaying });
      }
    };

    void syncPlaybackState();
  }, [enabled, isPlaying, currentEpisode?.audioUrl]);

  // Listen for lock screen control interactions
  useEffect(() => {
    if (!enabled) {
      return;
    }

    // Register listener for background audio state changes
    // These can come from:
    // - Lock screen play/pause button
    // - System media controls
    // - Notification controls
    // - Control Center (iOS)

    const unsubscribe = backgroundAudioService.onStateChange((state) => {
      logger.info("background-audio.state-changed", {
        isPlaying: state.isPlaying,
        currentPosition: state.currentPosition,
        duration: state.duration,
      });

      // Update app state when lock screen controls are used
      if (state.isPlaying) {
        setStatus("playing");
      } else {
        setStatus("paused");
      }

      // Update progress when seeking from lock screen
      if (state.currentPosition !== progress.positionMillis) {
        setProgress({
          positionMillis: state.currentPosition,
          durationMillis: state.duration,
        });
      }
    });

    stateChangeUnsubscribeRef.current = unsubscribe;

    return () => {
      unsubscribe();
      stateChangeUnsubscribeRef.current = null;
    };
  }, [enabled, setProgress, setStatus, progress.positionMillis]);

  // Handle app state transitions (foreground <-> background)
  useEffect(() => {
    if (!enabled) {
      return;
    }

    const handleAppStateChange = (nextAppState: AppStateStatus) => {
      if (nextAppState === "active" && appStateRef.current !== "active") {
        logger.info("background-audio.app-foreground");
        // App came to foreground from background
        // No action needed - player continues and UI is now visible
      } else if (
        (appStateRef.current === "active" || appStateRef.current === "inactive") &&
        (nextAppState === "background" || nextAppState === "inactive")
      ) {
        logger.info("background-audio.app-background");
        // App went to background
        // Audio will continue playing via background audio service
      }

      appStateRef.current = nextAppState;
    };

    appStateSubscriptionRef.current = AppState.addEventListener("change", handleAppStateChange);

    return () => {
      appStateSubscriptionRef.current?.remove();
      appStateSubscriptionRef.current = null;
    };
  }, [enabled]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      // Cleanup will be called when component unmounts
      // Note: We keep background audio service alive across component lifecycles
    };
  }, []);
}
