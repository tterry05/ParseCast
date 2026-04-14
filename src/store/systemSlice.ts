import type { StateCreator } from "zustand";

import type { AppStore } from "@/src/store/store.types";
import type { VoiceId } from "@/src/types";

export interface SystemSlice {
  themePreference: "system" | "light" | "dark";
  isGenerationLocked: boolean;
  lockdownReason: string | null;
  configuredDefaultVoiceId: VoiceId;
  configuredDefaultVoiceIdRaw: string | null;
  isOffline: boolean;
  setThemePreference: (themePreference: "system" | "light" | "dark") => void;
  setGenerationLockdown: (locked: boolean, reason?: string | null) => void;
  setConfiguredDefaultVoice: (voiceId: VoiceId, configuredDefaultVoiceIdRaw?: string | null) => void;
  setOfflineStatus: (isOffline: boolean) => void;
  clearGenerationLockdown: () => void;
}

const defaultSystemState = {
  themePreference: "system" as const,
  isGenerationLocked: false,
  lockdownReason: null,
  configuredDefaultVoiceId: "Puck" as VoiceId,
  configuredDefaultVoiceIdRaw: null,
  isOffline: false,
};

export const createSystemSlice: StateCreator<AppStore, [], [], SystemSlice> = (set) => ({
  ...defaultSystemState,
  setThemePreference: (themePreference) => {
    set({ themePreference });
  },
  setGenerationLockdown: (locked, reason = null) => {
    set({
      isGenerationLocked: locked,
      lockdownReason: locked ? reason : null,
    });
  },
  setConfiguredDefaultVoice: (voiceId, configuredDefaultVoiceIdRaw = null) => {
    set({
      configuredDefaultVoiceId: voiceId,
      configuredDefaultVoiceIdRaw,
    });
  },
  setOfflineStatus: (isOffline) => {
    set({ isOffline });
  },
  clearGenerationLockdown: () => {
    set({
      isGenerationLocked: false,
      lockdownReason: null,
    });
  },
});
