import type { StateCreator } from "zustand";

import type { AppStore } from "@/src/store/store.types";
import type { VoiceId } from "@/src/types";

export interface SystemSlice {
  isGenerationLocked: boolean;
  lockdownReason: string | null;
  configuredDefaultVoiceId: VoiceId;
  configuredDefaultVoiceIdRaw: string | null;
  setGenerationLockdown: (locked: boolean, reason?: string | null) => void;
  setConfiguredDefaultVoice: (voiceId: VoiceId, configuredDefaultVoiceIdRaw?: string | null) => void;
  clearGenerationLockdown: () => void;
}

const defaultSystemState = {
  isGenerationLocked: false,
  lockdownReason: null,
  configuredDefaultVoiceId: "Puck" as VoiceId,
  configuredDefaultVoiceIdRaw: null,
};

export const createSystemSlice: StateCreator<AppStore, [], [], SystemSlice> = (set) => ({
  ...defaultSystemState,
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
  clearGenerationLockdown: () => {
    set({
      isGenerationLocked: false,
      lockdownReason: null,
    });
  },
});
