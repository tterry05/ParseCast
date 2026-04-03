import type { StateCreator } from "zustand";

import type { AppStore } from "@/src/store/store.types";

export interface SystemSlice {
  isGenerationLocked: boolean;
  lockdownReason: string | null;
  setGenerationLockdown: (locked: boolean, reason?: string | null) => void;
  clearGenerationLockdown: () => void;
}

const defaultSystemState = {
  isGenerationLocked: false,
  lockdownReason: null,
};

export const createSystemSlice: StateCreator<AppStore, [], [], SystemSlice> = (set) => ({
  ...defaultSystemState,
  setGenerationLockdown: (locked, reason = null) => {
    set({
      isGenerationLocked: locked,
      lockdownReason: locked ? reason : null,
    });
  },
  clearGenerationLockdown: () => {
    set({
      isGenerationLocked: false,
      lockdownReason: null,
    });
  },
});
