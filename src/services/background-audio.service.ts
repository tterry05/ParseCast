/**
 * Background Audio Service
 *
 * Manages persistent audio playback outside the main app UI.
 * Handles synchronization between lock screen/system controls and app state.
 *
 * Note: This requires react-native-track-player package.
 * Current implementation provides the integration hooks and state management.
 */

import { createClientLogger } from "@/src/utils/client-logger";

const logger = createClientLogger("background-audio-service");

export interface BackgroundAudioTrack {
  id: string;
  url: string;
  title: string;
  artist?: string | undefined;
  artwork?: string | undefined;
  duration: number;
}

export interface BackgroundAudioState {
  isPlaying: boolean;
  currentPosition: number;
  duration: number;
  trackId: string | null;
}

/**
 * BackgroundAudioService
 *
 * Manages background audio playback lifecycle and state synchronization.
 * Provides an adapter interface between the track-player library and app state.
 * 
 * State Management:
 * - Only emits real state from platform event handlers (play, pause, seek from lock screen)
 * - Does NOT emit synthetic state from command methods to prevent overwriting accurate app state
 */
export class BackgroundAudioService {
  private static instance: BackgroundAudioService | null = null;
  private initialized = false;
  private stateChangeCallback: ((state: BackgroundAudioState) => void) | null = null;
  private lastKnownState: BackgroundAudioState = {
    isPlaying: false,
    currentPosition: 0,
    duration: 0,
    trackId: null,
  };

  private constructor() {
    logger.info("background-audio-service.initialize");
  }

  static getInstance(): BackgroundAudioService {
    if (!BackgroundAudioService.instance) {
      BackgroundAudioService.instance = new BackgroundAudioService();
    }
    return BackgroundAudioService.instance;
  }

  // Test-only helper to isolate singleton state between test cases.
  static resetForTests(): void {
    BackgroundAudioService.instance = null;
  }

  /**
   * Initialize the background audio service.
   * Should be called once during app startup.
   */
  async initialize(): Promise<void> {
    if (this.initialized) {
      logger.debug("background-audio-service.already-initialized");
      return;
    }

    try {
      // Setup will occur here when react-native-track-player is added
      // - Initialize TrackPlayer
      // - Configure audio session (iOS)
      // - Configure foreground service (Android)
      // - Setup event listeners

      logger.info("background-audio-service.initialized-successfully");
      this.initialized = true;
    } catch (error) {
      logger.error("background-audio-service.initialize-failed", error);
      throw error;
    }
  }

  /**
   * Load and play a track in the background.
   * Updates lock screen with track metadata.
   * NOTE: Does not emit state change - UI drives the play state via hook
   */
  async loadTrack(track: BackgroundAudioTrack): Promise<void> {
    if (!this.initialized) {
      logger.warn("background-audio-service.load-track-not-initialized");
      return;
    }

    try {
      logger.info("background-audio-service.load-track", {
        trackId: track.id,
        title: track.title,
      });

      // Track loading will occur here when react-native-track-player is added
      // - Add track to queue
      // - Update lock screen metadata
      // - Initialize playback state

      // Update internal state tracking for seek/duration
      this.lastKnownState.trackId = track.id;
      this.lastKnownState.duration = track.duration;
      // Note: isPlaying and currentPosition remain as they were - not reset here
    } catch (error) {
      logger.error("background-audio-service.load-track-failed", error, {
        trackId: track.id,
      });
      throw error;
    }
  }

  /**
   * Start or resume background playback.
   * NOTE: Does not emit state - platform events from track-player will trigger state updates
   */
  async play(): Promise<void> {
    if (!this.initialized) {
      logger.warn("background-audio-service.play-not-initialized");
      return;
    }

    try {
      logger.info("background-audio-service.play");
      // Playback control will occur here when react-native-track-player is added
      // Platform event listeners will emit the actual state change
    } catch (error) {
      logger.error("background-audio-service.play-failed", error);
    }
  }

  /**
   * Pause background playback.
   * NOTE: Does not emit state - platform events from track-player will trigger state updates
   */
  async pause(): Promise<void> {
    if (!this.initialized) {
      logger.warn("background-audio-service.pause-not-initialized");
      return;
    }

    try {
      logger.info("background-audio-service.pause");
      // Playback control will occur here when react-native-track-player is added
      // Platform event listeners will emit the actual state change
    } catch (error) {
      logger.error("background-audio-service.pause-failed", error);
    }
  }

  /**
   * Seek to a specific position in the background playback.
   * NOTE: Does not emit state - platform events from track-player will trigger state updates
   */
  async seek(positionMillis: number): Promise<void> {
    if (!this.initialized) {
      logger.warn("background-audio-service.seek-not-initialized");
      return;
    }

    try {
      logger.info("background-audio-service.seek", { positionMillis });
      // Seek will occur here when react-native-track-player is added
      // Platform event listeners will emit the actual state change
    } catch (error) {
      logger.error("background-audio-service.seek-failed", error, {
        positionMillis,
      });
    }
  }

  /**
   * Emit state changes from platform events (lock screen controls, notifications, etc).
   * Called by event handlers when user interacts with system controls.
   * @param state Real state from platform event - this is what to apply to app state
   */
  emitPlatformStateChange(state: BackgroundAudioState): void {
    this.lastKnownState = state;
    if (this.stateChangeCallback) {
      this.stateChangeCallback(state);
    }
  }

  /**
   * Register a callback for background audio state changes from platform events.
   * Called when lock screen controls or system media events occur.
   */
  onStateChange(callback: (state: BackgroundAudioState) => void): () => void {
    this.stateChangeCallback = callback;
    logger.info("background-audio-service.state-change-listener-registered");

    return () => {
      this.stateChangeCallback = null;
      logger.info("background-audio-service.state-change-listener-removed");
    };
  }

  /**
   * Cleanup and teardown the background audio service.
   * Called on app shutdown.
   */
  async cleanup(): Promise<void> {
    try {
      logger.info("background-audio-service.cleanup");
      // Cleanup will occur here when react-native-track-player is added
      // - Stop playback
      // - Remove event listeners
      // - Cleanup resources

      this.initialized = false;
    } catch (error) {
      logger.error("background-audio-service.cleanup-failed", error);
    }
  }
}

export const backgroundAudioService = BackgroundAudioService.getInstance();
