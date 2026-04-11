import { createStore } from "zustand/vanilla";

import { createAudioSlice } from "@/src/store/audioSlice";
import { createUserSlice } from "@/src/store/userSlice";
import { createSystemSlice } from "@/src/store/systemSlice";
import type { AppStore } from "@/src/store/store.types";
import type { UserProfile } from "@/src/types/profile";

const createTestStore = () =>
  createStore<AppStore>()((...args) => ({
    ...createAudioSlice(...args),
    ...createUserSlice(...args),
    ...createSystemSlice(...args),
  }));

const freeProfile: UserProfile = {
  id: "user-free",
  role: "user",
  planTier: "free",
  dailyCount: 1,
  dailyLimit: 5,
  dailyCharsUsed: 4_000,
  dailyCharLimit: 20_000,
  adRewardChars: 0,
  adRewardCounter: 0,
  lastResetAt: "2026-02-01T00:00:00.000Z",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-02-01T01:00:00.000Z",
  trialGenerationsRemaining: 3,
  subscriptionCredits: 0,
  creditBalance: 0,
  isPremium: false,
  premiumExpiresAt: null,
  rewardedGrantCount: 0,
  quota: {
    charsUsedToday: 4_000,
    baseCharLimit: 20_000,
    adRewardChars: 0,
    totalBudgetChars: 20_000,
    remainingChars: 16_000,
    resetAt: "2026-02-02T00:00:00.000Z",
  },
  libraryItemCount: 2,
  preferredVoice: "Puck",
  preferredPlaybackSpeed: 1,
  preferredAudioQuality: "standard",
};

const proProfile: UserProfile = {
  ...freeProfile,
  id: "user-pro",
  planTier: "pro",
  dailyCharsUsed: 12_000,
  dailyCharLimit: 250_000,
  adRewardChars: 8_000,
  adRewardCounter: 1,
  trialGenerationsRemaining: 0,
  subscriptionCredits: 25,
  creditBalance: 10,
  isPremium: true,
  premiumExpiresAt: "2026-03-01T00:00:00.000Z",
  rewardedGrantCount: 1,
  quota: {
    charsUsedToday: 12_000,
    baseCharLimit: 250_000,
    adRewardChars: 8_000,
    totalBudgetChars: 258_000,
    remainingChars: 246_000,
    resetAt: "2026-02-02T00:00:00.000Z",
  },
};

describe("userSlice", () => {
  it("sets and clears user session with expected monetization defaults", () => {
    const store = createTestStore();

    store.getState().incrementInterstitialCounter();
    store.getState().markPrerollServed("2026-02-01T08:00:00.000Z");

    store.getState().setUserSession({
      userId: proProfile.id,
      isAnonymous: false,
      profile: proProfile,
    });

    const sessionState = store.getState();
    expect(sessionState.userId).toBe("user-pro");
    expect(sessionState.isAnonymous).toBe(false);
    expect(sessionState.profile).toEqual(proProfile);
    expect(sessionState.monetization.planTier).toBe("pro");
    expect(sessionState.monetization.entitlements.proAccess).toBe("active");
    expect(sessionState.monetization.entitlements.isPremium).toBe(true);
    expect(sessionState.monetization.entitlements.subscriptionCredits).toBe(25);
    expect(sessionState.monetization.entitlements.creditBalance).toBe(10);
    expect(sessionState.monetization.entitlements.trialGenerationsRemaining).toBe(0);
    expect(sessionState.monetization.adPolicy.interstitialCounter).toBe(0);
    expect(sessionState.monetization.adPolicy.prerollCounter).toBe(0);

    store.getState().clearUserSession();

    const clearedState = store.getState();
    expect(clearedState.userId).toBeNull();
    expect(clearedState.isAnonymous).toBe(true);
    expect(clearedState.profile).toBeNull();
    expect(clearedState.monetization.entitlements.trialGenerationsRemaining).toBe(3);
  });

  it("defaults trial generations for anonymous bootstraps", () => {
    const store = createTestStore();

    expect(store.getState().isAnonymous).toBe(true);
    expect(store.getState().monetization.entitlements.trialGenerationsRemaining).toBe(3);
  });

  it("updates profile tier/entitlements while preserving other monetization fields", () => {
    const store = createTestStore();

    store.getState().setMonetizationState({
      ...store.getState().monetization,
      adPolicy: {
        ...store.getState().monetization.adPolicy,
        interstitialCounter: 6,
        prerollDailyCount: 3,
      },
    });

    store.getState().setProfile(freeProfile);

    const state = store.getState();
    expect(state.profile).toEqual(freeProfile);
    expect(state.monetization.planTier).toBe("free");
    expect(state.monetization.entitlements.proAccess).toBe("inactive");
    expect(state.monetization.entitlements.isPremium).toBe(false);
    expect(state.monetization.entitlements.subscriptionCredits).toBe(0);
    expect(state.monetization.entitlements.creditBalance).toBe(0);
    expect(state.monetization.entitlements.trialGenerationsRemaining).toBe(3);
    expect(state.monetization.adPolicy.interstitialCounter).toBe(6);
    expect(state.monetization.adPolicy.prerollDailyCount).toBe(3);
  });

  it("merges safety toggles incrementally", () => {
    const store = createTestStore();
    const initialToggles = store.getState().safetyToggles;

    store.getState().setSafetyToggles({ accountTabEnabled: !initialToggles.accountTabEnabled });

    const firstMerge = store.getState().safetyToggles;
    expect(firstMerge.accountTabEnabled).toBe(!initialToggles.accountTabEnabled);
    expect(firstMerge.sessionDiagnosticsEnabled).toBe(initialToggles.sessionDiagnosticsEnabled);

    store.getState().setSafetyToggles({ sessionDiagnosticsEnabled: !initialToggles.sessionDiagnosticsEnabled });

    const secondMerge = store.getState().safetyToggles;
    expect(secondMerge.accountTabEnabled).toBe(!initialToggles.accountTabEnabled);
    expect(secondMerge.sessionDiagnosticsEnabled).toBe(!initialToggles.sessionDiagnosticsEnabled);
  });

  it("updates block bad language preference", () => {
    const store = createTestStore();

    expect(store.getState().blockBadLanguageEnabled).toBe(false);

    store.getState().setBlockBadLanguageEnabled(true);
    expect(store.getState().blockBadLanguageEnabled).toBe(true);

    store.getState().setBlockBadLanguageEnabled(false);
    expect(store.getState().blockBadLanguageEnabled).toBe(false);
  });

  it("tracks auth diagnostics counters, guidance, and sign-out reasons", () => {
    const store = createTestStore();

    store.getState().recordSessionRefreshOutcome({ attempts: 2, success: true });
    store.getState().recordSessionRefreshOutcome({ attempts: -4, success: false });
    store.getState().recordAuthFunnelEvent("account_screen_opened");
    store.getState().recordAuthFunnelEvent("auth_success");
    store.getState().recordAuthFunnelEvent("auth_failure");
    store.getState().setAuthGuidance("Session refresh required");
    store.getState().setLastSignOutReason("forced_reauth");

    const diagnostics = store.getState().authDiagnostics;
    expect(diagnostics.refresh.attempts).toBe(2);
    expect(diagnostics.refresh.successes).toBe(1);
    expect(diagnostics.refresh.failures).toBe(1);
    expect(diagnostics.funnel.accountScreenOpened).toBe(1);
    expect(diagnostics.funnel.authSuccesses).toBe(1);
    expect(diagnostics.funnel.authFailures).toBe(1);
    expect(diagnostics.authGuidance).toBe("Session refresh required");
    expect(diagnostics.lastSignOutReason).toBe("forced_reauth");
  });

  it("handles interstitial/preroll counters, day sync, and reset logic", () => {
    const store = createTestStore();

    store.getState().incrementInterstitialCounter();
    store.getState().incrementInterstitialCounter();
    expect(store.getState().monetization.adPolicy.interstitialCounter).toBe(2);

    store.getState().resetInterstitialCounter();
    expect(store.getState().monetization.adPolicy.interstitialCounter).toBe(0);

    store.getState().recordPrerollAttempt("2026-02-01");
    expect(store.getState().monetization.adPolicy.prerollCounter).toBe(1);
    expect(store.getState().monetization.adPolicy.prerollDailyCount).toBe(0);
    expect(store.getState().monetization.adPolicy.prerollLastDayKey).toBe("2026-02-01");

    store.getState().markPrerollServed("2026-02-01T10:00:00.000Z");
    store.getState().markPrerollServed("2026-02-01T11:00:00.000Z");

    let adPolicy = store.getState().monetization.adPolicy;
    expect(adPolicy.prerollCounter).toBe(3);
    expect(adPolicy.prerollDailyCount).toBe(2);
    expect(adPolicy.prerollLastDayKey).toBe("2026-02-01");

    store.getState().markPrerollServed("2026-02-02T08:00:00.000Z");
    adPolicy = store.getState().monetization.adPolicy;
    expect(adPolicy.prerollCounter).toBe(4);
    expect(adPolicy.prerollDailyCount).toBe(1);
    expect(adPolicy.prerollLastDayKey).toBe("2026-02-02");

    store.getState().syncPrerollDay("2026-02-02");
    expect(store.getState().monetization.adPolicy.prerollDailyCount).toBe(1);

    store.getState().syncPrerollDay("2026-02-03");
    adPolicy = store.getState().monetization.adPolicy;
    expect(adPolicy.prerollLastDayKey).toBe("2026-02-03");
    expect(adPolicy.prerollDailyCount).toBe(0);

    store.getState().markPrerollServed("not-a-date");
    adPolicy = store.getState().monetization.adPolicy;
    expect(adPolicy.prerollCounter).toBe(5);
    expect(adPolicy.prerollDailyCount).toBe(1);
    expect(adPolicy.prerollLastDayKey).toBe("2026-02-03");
    expect(adPolicy.prerollLastServedAt).toBe("not-a-date");

    store.getState().resetPrerollCounter();
    adPolicy = store.getState().monetization.adPolicy;
    expect(adPolicy.prerollCounter).toBe(0);
    expect(adPolicy.prerollDailyCount).toBe(1);
    expect(adPolicy.prerollLastDayKey).toBe("2026-02-03");
  });

  it("tracks configured default voice metadata in the system slice", () => {
    const store = createTestStore();

    expect(store.getState().configuredDefaultVoiceId).toBe("Puck");
    expect(store.getState().configuredDefaultVoiceIdRaw).toBeNull();

    store.getState().setConfiguredDefaultVoice("Pulcherrima", "pulcherrima");

    expect(store.getState().configuredDefaultVoiceId).toBe("Pulcherrima");
    expect(store.getState().configuredDefaultVoiceIdRaw).toBe("pulcherrima");
  });
});
