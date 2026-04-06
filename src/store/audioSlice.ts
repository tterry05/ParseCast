import type { StateCreator } from "zustand";

import type { Episode } from "@/src/types/episode";
import type { AppStore, AudioSlice } from "@/src/store/store.types";
import { createClientLogger } from "@/src/utils/client-logger";

function createDefaultProgress() {
  return {
    positionMillis: 0,
    durationMillis: 0,
  };
}

const defaultAudioState = {
  status: "idle" as const,
  currentEpisode: null,
  progress: createDefaultProgress(),
  isBackgroundEnabled: true,
  errorMessage: null,
  playbackSpeed: 1.0,
  queue: [] as Episode[],
};

const logger = createClientLogger("audio-store");

function toAudioUrlHost(audioUrl: string | undefined): string | null {
  if (!audioUrl || audioUrl.trim().length === 0) {
    return null;
  }

  try {
    return new URL(audioUrl).host;
  } catch {
    return null;
  }
}

function isSameEpisode(previousEpisode: Episode | null, nextEpisode: Episode | null): boolean {
  if (!previousEpisode || !nextEpisode) {
    return previousEpisode === nextEpisode;
  }

  return previousEpisode.id === nextEpisode.id && previousEpisode.audioUrl === nextEpisode.audioUrl;
}

export const createAudioSlice: StateCreator<AppStore, [], [], AudioSlice> = (set, get) => ({
  ...defaultAudioState,
  setStatus: (status) => {
    set((state) => {
      if (state.status !== status) {
        logger.debug("audio.status.updated", {
          from: state.status,
          to: status,
          currentEpisodeId: state.currentEpisode?.id ?? null,
        });
      }

      return { status };
    });
  },
  setCurrentEpisode: (currentEpisode) => {
    set((state) => {
      if (isSameEpisode(state.currentEpisode, currentEpisode)) {
        logger.debug("audio.current-episode.unchanged", {
          episodeId: currentEpisode?.id ?? null,
        });
        return state;
      }

      logger.debug("audio.current-episode.updated", {
        previousEpisodeId: state.currentEpisode?.id ?? null,
        nextEpisodeId: currentEpisode?.id ?? null,
        hasEpisodeId: Boolean(currentEpisode?.id),
        hasAudioUrl: Boolean(currentEpisode?.audioUrl && currentEpisode.audioUrl.trim().length > 0),
        audioUrlLength: currentEpisode?.audioUrl?.trim().length ?? 0,
        audioUrlHost: toAudioUrlHost(currentEpisode?.audioUrl),
      });

      if (state.status === "playing" && state.currentEpisode?.id !== currentEpisode?.id) {
        logger.info("audio.current-episode.switch-during-playback", {
          previousEpisodeId: state.currentEpisode?.id ?? null,
          nextEpisodeId: currentEpisode?.id ?? null,
        });
      }

      const nextProgress =
        state.currentEpisode?.id !== currentEpisode?.id ? createDefaultProgress() : state.progress;

      return {
        currentEpisode,
        progress: nextProgress,
      };
    });
  },
  setProgress: (progress) => {
    set({ progress });
  },
  setPlaybackSpeed: (playbackSpeed) => {
    set({ playbackSpeed });
  },
  setQueue: (queue) => {
    set({ queue });
  },
  skipNext: () => {
    const { queue, currentEpisode } = get();
    if (queue.length === 0 || !currentEpisode) return;
    
    const currentIndex = queue.findIndex(e => e.id === currentEpisode.id);
    if (currentIndex !== -1) {
      const nextIndex = (currentIndex + 1) % queue.length;
      const nextEpisode = queue[nextIndex];
      get().setCurrentEpisode(nextEpisode ?? null);
    }
  },
  skipPrevious: () => {
    const { queue, currentEpisode } = get();
    if (queue.length === 0 || !currentEpisode) return;
    
    const currentIndex = queue.findIndex(e => e.id === currentEpisode.id);
    if (currentIndex !== -1) {
      const prevIndex = (currentIndex - 1 + queue.length) % queue.length;
      const previousEpisode = queue[prevIndex];
      get().setCurrentEpisode(previousEpisode ?? null);
    }
  },
  setBackgroundEnabled: (isBackgroundEnabled) => {
    set({ isBackgroundEnabled });
  },
  setAudioError: (errorMessage) => {
    set((state) => {
      if (errorMessage) {
        logger.warn("audio.error.set", {
          statusBeforeError: state.status,
          currentEpisodeId: state.currentEpisode?.id ?? null,
          errorMessage,
        });
      } else if (state.errorMessage) {
        logger.debug("audio.error.cleared", {
          previousErrorMessage: state.errorMessage,
          statusAfterClear: state.status,
          currentEpisodeId: state.currentEpisode?.id ?? null,
        });
      }

      return {
        errorMessage,
        status: errorMessage ? "error" : state.status,
      };
    });
  },
  resetAudioState: () => {
    logger.debug("audio.state.reset");
    set({
      ...defaultAudioState,
      progress: createDefaultProgress(),
      queue: [],
    });
  },
});
