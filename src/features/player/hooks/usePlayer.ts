import { useCallback, useEffect, useRef, useState } from "react";

import { useAudioStore } from "@/src/store";

type AVPlaybackStatus = import("expo-av").AVPlaybackStatus;
type ExpoAudioModule = typeof import("expo-av");
type AudioSound = import("expo-av").Audio.Sound;

const EXPO_AV_UNAVAILABLE_PREFIX = "expo-av native module is unavailable in this app binary.";

interface LoadedExpoAudioModule {
  module: ExpoAudioModule | null;
  reason?: string;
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

export interface PlayerState {
  isReady: boolean;
  isPlaying: boolean;
  loading: boolean;
  togglePlayback: () => Promise<void>;
  seekBy: (millis: number) => Promise<void>;
}

export function usePlayer(): PlayerState {
  const currentEpisode = useAudioStore((state) => state.currentEpisode);
  const playbackStatus = useAudioStore((state) => state.status);
  const setStatus = useAudioStore((state) => state.setStatus);
  const setProgress = useAudioStore((state) => state.setProgress);
  const setAudioError = useAudioStore((state) => state.setAudioError);

  const soundRef = useRef<AudioSound | null>(null);
  const [loading, setLoading] = useState(false);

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
        return;
      }

      setLoading(true);
      setStatus("loading");
      setAudioError(null);

      try {
        const loaded = loadExpoAudioModule();
        if (!loaded.module) {
          throw new Error(loaded.reason ?? EXPO_AV_UNAVAILABLE_PREFIX);
        }

        if (soundRef.current) {
          await soundRef.current.unloadAsync();
          soundRef.current = null;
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
    };
  }, [currentEpisode?.audioUrl, setAudioError, setProgress, setStatus]);

  const togglePlayback = useCallback(async () => {
    if (!soundRef.current) {
      return;
    }

    setLoading(true);
    try {
      if (playbackStatus === "playing") {
        await soundRef.current.pauseAsync();
        setStatus("paused");
      } else {
        await soundRef.current.playAsync();
        setStatus("playing");
      }
    } catch (error) {
      setStatus("error");
      setAudioError(error instanceof Error ? error.message : "Playback error.");
    } finally {
      setLoading(false);
    }
  }, [playbackStatus, setAudioError, setStatus]);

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
    togglePlayback,
    seekBy,
  };
}
