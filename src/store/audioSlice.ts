import type { StateCreator } from "zustand";

import type { AppStore, AudioSlice } from "@/src/store/store.types";

const defaultProgress = {
  positionMillis: 0,
  durationMillis: 0,
};

const defaultAudioState = {
  status: "idle" as const,
  currentEpisode: null,
  progress: defaultProgress,
  isBackgroundEnabled: true,
  errorMessage: null,
};

export const createAudioSlice: StateCreator<AppStore, [], [], AudioSlice> = (set) => ({
  ...defaultAudioState,
  setStatus: (status) => {
    set({ status });
  },
  setCurrentEpisode: (currentEpisode) => {
    set({ currentEpisode });
  },
  setProgress: (progress) => {
    set({ progress });
  },
  setBackgroundEnabled: (isBackgroundEnabled) => {
    set({ isBackgroundEnabled });
  },
  setAudioError: (errorMessage) => {
    set((state) => ({
      errorMessage,
      status: errorMessage ? "error" : state.status,
    }));
  },
  resetAudioState: () => {
    set(defaultAudioState);
  },
});
