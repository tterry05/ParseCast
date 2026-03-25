import type { StateCreator } from "zustand";

import type { AppStore, UserSlice } from "@/src/store/store.types";

const defaultUserState = {
  userId: null,
  isAnonymous: true,
  profile: null,
  bootstrapStatus: "idle" as const,
  bootstrapError: null,
  voicePreference: "Puck",
  monetization: {
    planTier: "free" as const,
    entitlements: {
      proAccess: "unknown" as const,
    },
    adPolicy: {
      enabled: true,
      showInterstitialOnGeneration: true,
      interstitialFrequency: 3,
      interstitialCounter: 0,
    },
  },
};

export const createUserSlice: StateCreator<AppStore, [], [], UserSlice> = (set) => ({
  ...defaultUserState,
  setUserSession: ({ userId, isAnonymous, profile }) => {
    set({
      userId,
      isAnonymous,
      profile,
      monetization: {
        ...defaultUserState.monetization,
        planTier: profile.planTier,
      },
    });
  },
  clearUserSession: () => {
    set({
      userId: null,
      isAnonymous: true,
      profile: null,
    });
  },
  setBootstrapStatus: (bootstrapStatus, errorMessage = null) => {
    set({
      bootstrapStatus,
      bootstrapError: errorMessage,
    });
  },
  setVoicePreference: (voicePreference) => {
    set({ voicePreference });
  },
  setMonetizationState: (monetization) => {
    set({ monetization });
  },
  setProfile: (profile) => {
    set((state) => ({
      profile,
      monetization: {
        ...state.monetization,
        planTier: profile.planTier,
      },
    }));
  },
  incrementInterstitialCounter: () => {
    set((state) => ({
      monetization: {
        ...state.monetization,
        adPolicy: {
          ...state.monetization.adPolicy,
          interstitialCounter: state.monetization.adPolicy.interstitialCounter + 1,
        },
      },
    }));
  },
  resetInterstitialCounter: () => {
    set((state) => ({
      monetization: {
        ...state.monetization,
        adPolicy: {
          ...state.monetization.adPolicy,
          interstitialCounter: 0,
        },
      },
    }));
  },
});
