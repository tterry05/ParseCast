import type { StateCreator } from "zustand";

import { DEFAULT_CLIENT_CONFIG_TOGGLES } from "@/src/config";
import { INSTALL_BONUS_GENERATIONS, PRO_GENERATIONS_CAP, resolveTrialWindow } from "@/src/services/monetization/trial";
import type { AppStore, UserSlice } from "@/src/store/store.types";
import type { VoiceId } from "@/src/types";

function toNonNegativeInt(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return 0;
  }

  return Math.max(Math.floor(value), 0);
}

function resolveProGenerationSnapshot(params: {
  subscriptionCredits: number;
  trialGenerationsRemaining: number;
  isPremium: boolean;
  premiumExpiresAt: string | null;
}): { remaining: number; used: number; cap: number } {
  const premiumExpiresAtMs = Date.parse(params.premiumExpiresAt ?? "");
  const hasActivePremium =
    params.isPremium && Number.isFinite(premiumExpiresAtMs) && premiumExpiresAtMs > Date.now();
  const hasTrialCredits = toNonNegativeInt(params.trialGenerationsRemaining) > 0;

  if (!hasActivePremium || hasTrialCredits) {
    return {
      remaining: 0,
      used: 0,
      cap: PRO_GENERATIONS_CAP,
    };
  }

  const remaining = Math.min(toNonNegativeInt(params.subscriptionCredits), PRO_GENERATIONS_CAP);
  return {
    remaining,
    used: Math.max(PRO_GENERATIONS_CAP - remaining, 0),
    cap: PRO_GENERATIONS_CAP,
  };
}

const defaultMonetizationState = {
  planTier: "free" as const,
  entitlements: {
    proAccess: "unknown" as const,
    generationAccess: "unknown" as const,
    trialGenerationsRemaining: INSTALL_BONUS_GENERATIONS,
    subscriptionCredits: 0,
    proGenerationsRemaining: 0,
    proGenerationsUsed: 0,
    proGenerationsCap: PRO_GENERATIONS_CAP,
    rewardedGrantCount: 0,
    isPremium: false,
    premiumExpiresAt: null,
    trialStartsAt: null,
    trialEndsAt: null,
    trialGenerationCap: 0,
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
    const trialWindow = resolveTrialWindow({
      isPremium: profile.isPremium,
      trialGenerationsRemaining: profile.trialGenerationsRemaining,
      premiumExpiresAt: profile.premiumExpiresAt,
    });
    const proGenerationSnapshot = resolveProGenerationSnapshot({
      subscriptionCredits: profile.subscriptionCredits,
      trialGenerationsRemaining: profile.trialGenerationsRemaining,
      isPremium: profile.isPremium,
      premiumExpiresAt: profile.premiumExpiresAt,
    });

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
          proGenerationsRemaining: proGenerationSnapshot.remaining,
          proGenerationsUsed: proGenerationSnapshot.used,
          proGenerationsCap: proGenerationSnapshot.cap,
          rewardedGrantCount: profile.rewardedGrantCount,
          isPremium: profile.isPremium,
          premiumExpiresAt: profile.premiumExpiresAt,
          trialStartsAt: trialWindow.startsAt,
          trialEndsAt: trialWindow.endsAt,
          trialGenerationCap: trialWindow.generationCap,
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
    set((state) => {
      const previousEntitlements = state.monetization.entitlements;
      const previousTrialWindow = resolveTrialWindow({
        isPremium: previousEntitlements.isPremium,
        trialGenerationsRemaining: previousEntitlements.trialGenerationsRemaining,
        premiumExpiresAt: previousEntitlements.premiumExpiresAt,
      });
      const nextTrialWindow = resolveTrialWindow({
        isPremium: profile.isPremium,
        trialGenerationsRemaining: profile.trialGenerationsRemaining,
        premiumExpiresAt: profile.premiumExpiresAt,
      });
      const preserveTrialWindow = previousTrialWindow.isActive && !nextTrialWindow.isActive;
      const resolvedTrialWindow = preserveTrialWindow ? previousTrialWindow : nextTrialWindow;
      const resolvedTrialGenerations = preserveTrialWindow
        ? previousEntitlements.trialGenerationsRemaining
        : profile.trialGenerationsRemaining;
      const resolvedIsPremium = preserveTrialWindow ? previousEntitlements.isPremium : profile.isPremium;
      const resolvedPremiumExpiresAt = preserveTrialWindow ? previousEntitlements.premiumExpiresAt : profile.premiumExpiresAt;
      const resolvedProGenerationSnapshot = preserveTrialWindow
        ? {
            remaining: toNonNegativeInt(previousEntitlements.proGenerationsRemaining),
            used: toNonNegativeInt(previousEntitlements.proGenerationsUsed),
            cap: toNonNegativeInt(previousEntitlements.proGenerationsCap) || PRO_GENERATIONS_CAP,
          }
        : resolveProGenerationSnapshot({
            subscriptionCredits: profile.subscriptionCredits,
            trialGenerationsRemaining: resolvedTrialGenerations,
            isPremium: resolvedIsPremium,
            premiumExpiresAt: resolvedPremiumExpiresAt,
          });
      const derivedProAccess =
        resolvedIsPremium || profile.planTier === "pro" || profile.role === "admin" || profile.role === "owner"
          ? "active"
          : "inactive";

      return {
        profile,
        monetization: {
          ...state.monetization,
          planTier: profile.planTier,
          entitlements: {
            ...state.monetization.entitlements,
            proAccess: preserveTrialWindow ? previousEntitlements.proAccess : derivedProAccess,
            trialGenerationsRemaining: resolvedTrialGenerations,
            subscriptionCredits: profile.subscriptionCredits,
            proGenerationsRemaining: resolvedProGenerationSnapshot.remaining,
            proGenerationsUsed: resolvedProGenerationSnapshot.used,
            proGenerationsCap: resolvedProGenerationSnapshot.cap,
            rewardedGrantCount: profile.rewardedGrantCount,
            isPremium: resolvedIsPremium,
            premiumExpiresAt: resolvedPremiumExpiresAt,
            trialStartsAt: resolvedTrialWindow.startsAt,
            trialEndsAt: resolvedTrialWindow.endsAt,
            trialGenerationCap: resolvedTrialWindow.generationCap,
          },
        },
      };
    });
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

