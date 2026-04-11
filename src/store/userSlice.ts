import type { StateCreator } from "zustand";

import { DEFAULT_CLIENT_CONFIG_TOGGLES } from "@/src/config";
import type { AppStore, UserSlice } from "@/src/store/store.types";
import type { VoiceId } from "@/src/types";

const DEFAULT_TRIAL_GENERATIONS = 3;

const defaultMonetizationState = {
  planTier: "free" as const,
  entitlements: {
    proAccess: "unknown" as const,
    generationAccess: "unknown" as const,
    trialGenerationsRemaining: DEFAULT_TRIAL_GENERATIONS,
    subscriptionCredits: 0,
    creditBalance: 0,
    rewardedGrantCount: 0,
    isPremium: false,
    premiumExpiresAt: null,
  },
  adPolicy: {
    enabled: true,
    showInterstitialOnGeneration: true,
    interstitialFrequency: 3,
    interstitialCounter: 0,
    prerollEnabled: false,
    prerollFrequency: 1,
    prerollCounter: 0,
    prerollCooldownSeconds: 120,
    prerollDailyCap: 8,
    prerollDailyCount: 0,
    prerollLastServedAt: null,
    prerollLastDayKey: "",
    prerollTimeoutMs: 2500,
  },
};

const defaultUserState = {
  userId: null,
  isAnonymous: true,
  profile: null,
  bootstrapStatus: "idle" as const,
  bootstrapError: null,
  voicePreference: "Puck" as VoiceId,
  blockBadLanguageEnabled: false,
  monetization: defaultMonetizationState,
  safetyToggles: {
    hotStoriesEnabled: __DEV__ ? true : DEFAULT_CLIENT_CONFIG_TOGGLES.hotStoriesEnabled,
    accountTabEnabled: __DEV__ ? true : DEFAULT_CLIENT_CONFIG_TOGGLES.accountTabEnabled,
    sessionDiagnosticsEnabled: __DEV__ ? true : DEFAULT_CLIENT_CONFIG_TOGGLES.sessionDiagnosticsEnabled,
    bannerMessage: DEFAULT_CLIENT_CONFIG_TOGGLES.bannerMessage,
    bannerType: DEFAULT_CLIENT_CONFIG_TOGGLES.bannerType,
    readOnlyModeEnabled: DEFAULT_CLIENT_CONFIG_TOGGLES.readOnlyModeEnabled,
    adsEnabled: DEFAULT_CLIENT_CONFIG_TOGGLES.adsEnabled,
  },
  authDiagnostics: {
    refresh: {
      attempts: 0,
      successes: 0,
      failures: 0,
    },
    funnel: {
      accountScreenOpened: 0,
      authSuccesses: 0,
      authFailures: 0,
    },
    lastSignOutReason: null,
    authGuidance: null,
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
        entitlements: {
          proAccess: profile.isPremium || profile.planTier === "pro" ? "active" : "inactive",
          generationAccess: "unknown",
          trialGenerationsRemaining: profile.trialGenerationsRemaining,
          subscriptionCredits: profile.subscriptionCredits,
          creditBalance: profile.creditBalance,
          rewardedGrantCount: profile.rewardedGrantCount,
          isPremium: profile.isPremium,
          premiumExpiresAt: profile.premiumExpiresAt,
        },
      },
    });
  },
  clearUserSession: () => {
    set({
      userId: null,
      isAnonymous: true,
      profile: null,
      monetization: defaultMonetizationState,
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
  setBlockBadLanguageEnabled: (enabled) => {
    set({ blockBadLanguageEnabled: enabled });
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
        entitlements: {
          ...state.monetization.entitlements,
          proAccess: profile.isPremium || profile.planTier === "pro" || profile.role === "admin" || profile.role === "owner" ? "active" : "inactive",
          trialGenerationsRemaining: profile.trialGenerationsRemaining,          subscriptionCredits: profile.subscriptionCredits,
          creditBalance: profile.creditBalance,
          rewardedGrantCount: profile.rewardedGrantCount,
          isPremium: profile.isPremium,
          premiumExpiresAt: profile.premiumExpiresAt,
        },
      },
    }));
  },
  setSafetyToggles: (toggles) => {
    set((state) => ({
      safetyToggles: {
        ...state.safetyToggles,
        ...toggles,
      },
    }));
  },
  setAuthGuidance: (message) => {
    set((state) => ({
      authDiagnostics: {
        ...state.authDiagnostics,
        authGuidance: message,
      },
    }));
  },
  recordSessionRefreshOutcome: ({ attempts, success }) => {
    set((state) => ({
      authDiagnostics: {
        ...state.authDiagnostics,
        refresh: {
          attempts: state.authDiagnostics.refresh.attempts + Math.max(0, attempts),
          successes: state.authDiagnostics.refresh.successes + (success ? 1 : 0),
          failures: state.authDiagnostics.refresh.failures + (success ? 0 : 1),
        },
      },
    }));
  },
  recordAuthFunnelEvent: (event) => {
    set((state) => {
      if (event === "account_screen_opened") {
        return {
          authDiagnostics: {
            ...state.authDiagnostics,
            funnel: {
              ...state.authDiagnostics.funnel,
              accountScreenOpened: state.authDiagnostics.funnel.accountScreenOpened + 1,
            },
          },
        };
      }

      if (event === "auth_success") {
        return {
          authDiagnostics: {
            ...state.authDiagnostics,
            funnel: {
              ...state.authDiagnostics.funnel,
              authSuccesses: state.authDiagnostics.funnel.authSuccesses + 1,
            },
          },
        };
      }

      return {
        authDiagnostics: {
          ...state.authDiagnostics,
          funnel: {
            ...state.authDiagnostics.funnel,
            authFailures: state.authDiagnostics.funnel.authFailures + 1,
          },
        },
      };
    });
  },
  setLastSignOutReason: (reason) => {
    set((state) => ({
      authDiagnostics: {
        ...state.authDiagnostics,
        lastSignOutReason: reason,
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
  recordPrerollAttempt: (dayKey) => {
    set((state) => {
      const isSameDay = dayKey === state.monetization.adPolicy.prerollLastDayKey;

      return {
        monetization: {
          ...state.monetization,
          adPolicy: {
            ...state.monetization.adPolicy,
            prerollCounter: state.monetization.adPolicy.prerollCounter + 1,
            prerollDailyCount: isSameDay ? state.monetization.adPolicy.prerollDailyCount : 0,
            prerollLastDayKey: dayKey,
          },
        },
      };
    });
  },
  markPrerollServed: (servedAtIso) => {
    const servedAt = new Date(servedAtIso);
    const dayKey = Number.isNaN(servedAt.getTime()) ? "" : servedAt.toISOString().slice(0, 10);

    set((state) => {
      const previousDayKey = state.monetization.adPolicy.prerollLastDayKey;
      const nextDailyCount =
        dayKey.length > 0 && previousDayKey.length > 0 && previousDayKey !== dayKey
          ? 1
          : state.monetization.adPolicy.prerollDailyCount + 1;

      return {
        monetization: {
          ...state.monetization,
          adPolicy: {
            ...state.monetization.adPolicy,
            prerollCounter: state.monetization.adPolicy.prerollCounter + 1,
            prerollDailyCount: nextDailyCount,
            prerollLastServedAt: servedAtIso,
            prerollLastDayKey: dayKey.length > 0 ? dayKey : previousDayKey,
          },
        },
      };
    });
  },
  syncPrerollDay: (dayKey) => {
    set((state) => {
      if (dayKey === state.monetization.adPolicy.prerollLastDayKey) {
        return state;
      }

      return {
        monetization: {
          ...state.monetization,
          adPolicy: {
            ...state.monetization.adPolicy,
            prerollLastDayKey: dayKey,
            prerollDailyCount: 0,
          },
        },
      };
    });
  },
  resetPrerollCounter: () => {
    set((state) => ({
      monetization: {
        ...state.monetization,
        adPolicy: {
          ...state.monetization.adPolicy,
          prerollCounter: 0,
        },
      },
    }));
  },
});

