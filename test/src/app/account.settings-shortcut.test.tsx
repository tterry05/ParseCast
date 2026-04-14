import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Linking, Platform } from "react-native";

import AccountScreen from "@/app/(tabs)/account";
import { resolvePremiumAccountSummary } from "@/src/services";
import { getRecurringSubscriptionDisclosure, getSubscriptionManageLabel } from "@/src/services/monetization/revenuecat.service";
import { SIGNUP_BONUS_GENERATIONS } from "@/src/services/monetization/trial";
import { useAudioStore, useUserStore } from "@/src/store";
import type { AppStore } from "@/src/store/store.types";

jest.mock("expo-router", () => ({
  useFocusEffect: (callback: () => void | (() => void)) => callback(),
}));

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
  }),
}));

jest.mock("@/src/hooks/useColorScheme", () => ({
  useColorScheme: () => "light",
}));

jest.mock("@/src/store", () => ({
  useAudioStore: jest.fn(),
  useUserStore: jest.fn(),
}));

jest.mock("@/src/services", () => ({
  audioService: {
    getClientConfig: jest.fn(),
  },
  ProfileService: jest.fn().mockImplementation(() => ({
    signUpWithEmail: jest.fn(),
    signInWithEmail: jest.fn(),
    signOut: jest.fn(),
    bootstrapSession: jest.fn(),
    refreshProfile: jest.fn(),
  })),
  resolvePremiumAccountSummary: jest.fn(
    (input: { entitlementStatus: string; planTier: string; isPremium: boolean; generationAccess: string }) => {
      const hasPremiumSignal = input.planTier === "pro" || input.isPremium;

      if (input.entitlementStatus === "active") {
        return {
          status: "premium",
          statusLabel: "Premium active",
          statusDetail: "Your subscription is currently active.",
          entitlementDetail: "Generation access is unlocked by your premium entitlement.",
          primaryAction: "manage",
          primaryActionLabel: "Manage Subscription",
          showManageAction: false,
        };
      }

      if (input.entitlementStatus === "inactive" && !hasPremiumSignal) {
        return {
          status: "free",
          statusLabel: "Free plan",
          statusDetail: "Upgrade to Premium for ad-free playback, downloads, and premium voices.",
          entitlementDetail: "Generation is blocked because no trial or credits remain.",
          primaryAction: "purchase",
          primaryActionLabel: "Upgrade to Premium",
          showManageAction: false,
        };
      }

      if (hasPremiumSignal) {
        return {
          status: "pending",
          statusLabel: "Premium status pending",
          statusDetail: "We detected premium plan signals, but entitlement confirmation is still syncing.",
          entitlementDetail: "Generation entitlement status is syncing.",
          primaryAction: "manage",
          primaryActionLabel: "Manage Subscription",
          showManageAction: false,
        };
      }

      return {
        status: "unknown",
        statusLabel: "Plan status unavailable",
        statusDetail: "We couldn't verify premium entitlement yet. You can view plans or manage an existing subscription.",
        entitlementDetail: input.generationAccess === "unknown" ? "Generation entitlement status is syncing." : "",
        primaryAction: "purchase",
        primaryActionLabel: "View Premium Plans",
        showManageAction: true,
      };
    }
  ),
}));

type AccountUserState = Pick<
  AppStore,
  | "profile"
  | "userId"
  | "isAnonymous"
  | "monetization"
  | "safetyToggles"
  | "setUserSession"
  | "setProfile"
  | "setAuthGuidance"
  | "setLastSignOutReason"
  | "recordAuthFunnelEvent"
>;
type AccountAudioState = Pick<AppStore, "resetAudioState">;

const mockUseUserStore = useUserStore as jest.MockedFunction<typeof useUserStore>;
const mockUseAudioStore = useAudioStore as jest.MockedFunction<typeof useAudioStore>;
const mockResolvePremiumAccountSummary = resolvePremiumAccountSummary as jest.MockedFunction<
  typeof resolvePremiumAccountSummary
>;

const baseMonetizationState: AppStore["monetization"] = {
  planTier: "free",
  entitlements: {
    proAccess: "inactive",
    generationAccess: "unknown",
    trialGenerationsRemaining: 2,
    subscriptionCredits: 0,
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

const baseProfile: NonNullable<AppStore["profile"]> = {
  id: "user-1",
  role: "user",
  planTier: "free",
  dailyCount: 0,
  dailyLimit: 0,
  dailyCharsUsed: 0,
  dailyCharLimit: 0,
  adRewardChars: 0,
  adRewardCounter: 0,
  lastResetAt: null,
  createdAt: "2024-01-01T00:00:00.000Z",
  updatedAt: "2024-01-01T00:00:00.000Z",
  quota: {
    charsUsedToday: 0,
    baseCharLimit: 0,
    adRewardChars: 0,
    totalBudgetChars: 0,
    remainingChars: 0,
    resetAt: null,
  },
  trialGenerationsRemaining: 2,
  subscriptionCredits: 0,
  isPremium: false,
  premiumExpiresAt: null,
  rewardedGrantCount: 0,
  libraryItemCount: 0,
  preferredVoice: null,
  preferredPlaybackSpeed: 1,
  preferredAudioQuality: "standard",
};

const baseUserState: AccountUserState = {
  profile: null,
  userId: null,
  isAnonymous: true,
  monetization: baseMonetizationState,
  safetyToggles: {
    hotStoriesEnabled: true,
    accountTabEnabled: true,
    sessionDiagnosticsEnabled: true,
    bannerMessage: null,
    bannerType: null,
    readOnlyModeEnabled: false,
    adsEnabled: true,
  },
  setUserSession: jest.fn(),
  setProfile: jest.fn(),
  setAuthGuidance: jest.fn(),
  setLastSignOutReason: jest.fn(),
  recordAuthFunnelEvent: jest.fn(),
};

const baseAudioState: AccountAudioState = {
  resetAudioState: jest.fn(),
};
const signupBonusMessage = `Create an account to get ${SIGNUP_BONUS_GENERATIONS} extra generations and keep your library synced.`;
const premiumExpiryDateFormat: Intl.DateTimeFormatOptions = {
  year: "numeric",
  month: "long",
  day: "numeric",
  timeZone: "UTC",
};

function formatPremiumExpiryDate(value: string): string {
  return new Date(value).toLocaleDateString("en-US", premiumExpiryDateFormat);
}

function createMonetizationState(
  overrides?: Partial<AppStore["monetization"]> & {
    entitlements?: Partial<AppStore["monetization"]["entitlements"]>;
    adPolicy?: Partial<AppStore["monetization"]["adPolicy"]>;
  }
): AppStore["monetization"] {
  return {
    ...baseMonetizationState,
    ...overrides,
    entitlements: {
      ...baseMonetizationState.entitlements,
      ...overrides?.entitlements,
    },
    adPolicy: {
      ...baseMonetizationState.adPolicy,
      ...overrides?.adPolicy,
    },
  };
}

function createProfile(overrides?: Partial<NonNullable<AppStore["profile"]>>): NonNullable<AppStore["profile"]> {
  return {
    ...baseProfile,
    ...overrides,
  };
}

function mockStores(overrides?: {
  user?: Partial<AccountUserState>;
  audio?: Partial<AccountAudioState>;
}): void {
  const userState: AccountUserState = {
    ...baseUserState,
    ...overrides?.user,
  };
  const audioState: AccountAudioState = {
    ...baseAudioState,
    ...overrides?.audio,
  };

  mockUseUserStore.mockImplementation(
    ((selector: (store: AppStore) => unknown) => selector(userState as unknown as AppStore)) as typeof useUserStore
  );
  mockUseAudioStore.mockImplementation(
    ((selector: (store: AppStore) => unknown) => selector(audioState as unknown as AppStore)) as typeof useAudioStore
  );
}

describe("Account screen premium status and settings shortcut removal", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockStores();
  });

  it("does not render settings shortcut controls for anonymous users", () => {
    render(<AccountScreen />);

    expect(screen.getByText(signupBonusMessage)).toBeTruthy();
    expect(screen.queryByText("Navigation")).toBeNull();
    expect(screen.queryByText("Open Settings")).toBeNull();
  });

  it("hides the guest signup bonus message for signed-in users", () => {
    mockStores({
      user: {
        isAnonymous: false,
        profile: createProfile(),
      },
    });

    render(<AccountScreen />);

    expect(screen.queryByText(signupBonusMessage)).toBeNull();
  });

  it("shows free plan status with a premium purchase action for free users", () => {
    mockStores({
      user: {
        isAnonymous: false,
        profile: createProfile({
          planTier: "free",
          isPremium: false,
          trialGenerationsRemaining: 1,
        }),
        monetization: createMonetizationState({
          planTier: "free",
          entitlements: {
            proAccess: "inactive",
            generationAccess: "blocked",
            trialGenerationsRemaining: 1,
            subscriptionCredits: 0,
            rewardedGrantCount: 0,
            isPremium: false,
            premiumExpiresAt: null,
          },
        }),
      },
    });

    render(<AccountScreen />);

    expect(screen.getByText("Free plan")).toBeTruthy();
    expect(screen.getByText("Upgrade to Premium")).toBeTruthy();
    expect(screen.queryByText("Premium expires")).toBeNull();
    expect(screen.queryByText("Premium expired")).toBeNull();
    expect(screen.queryByText("Manage Subscription")).toBeNull();
    expect(screen.queryByText("Navigation")).toBeNull();
    expect(screen.queryByText("Open Settings")).toBeNull();
  });

  it("shows recurring billing guidance with a store-managed link", () => {
    mockStores({
      user: {
        isAnonymous: false,
        profile: createProfile({
          planTier: "free",
          isPremium: false,
          trialGenerationsRemaining: 1,
        }),
        monetization: createMonetizationState({
          planTier: "free",
          entitlements: {
            proAccess: "inactive",
            generationAccess: "blocked",
            trialGenerationsRemaining: 1,
            subscriptionCredits: 0,
            creditBalance: 0,
            rewardedGrantCount: 0,
            isPremium: false,
            premiumExpiresAt: null,
          },
        }),
      },
    });

    render(<AccountScreen />);

    const platform = Platform.OS === "ios" ? "ios" : "android";
    expect(screen.getByText(getRecurringSubscriptionDisclosure(platform))).toBeTruthy();
    expect(screen.getByText(getSubscriptionManageLabel(platform))).toBeTruthy();
  });

  it("shows premium status with manage subscription action for active premium users", () => {
    const activePremiumExpiry = "2099-01-01T12:00:00.000Z";

    mockStores({
      user: {
        isAnonymous: false,
        profile: createProfile({
          planTier: "pro",
          isPremium: true,
          premiumExpiresAt: activePremiumExpiry,
          subscriptionCredits: 25,
        }),
        monetization: createMonetizationState({
          planTier: "pro",
          entitlements: {
            proAccess: "active",
            generationAccess: "allowed",
            trialGenerationsRemaining: 0,
            subscriptionCredits: 25,
            rewardedGrantCount: 0,
            isPremium: true,
            premiumExpiresAt: activePremiumExpiry,
          },
        }),
      },
    });

    const expectedUrl =
      Platform.OS === "ios"
        ? "https://apps.apple.com/account/subscriptions"
        : "https://play.google.com/store/account/subscriptions";
    const canOpenUrlSpy = jest.spyOn(Linking, "canOpenURL").mockResolvedValue(true);
    const openUrlSpy = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);

    try {
      render(<AccountScreen />);

      fireEvent.press(screen.getByText("Manage Subscription"));

      await waitFor(() => {
        expect(canOpenUrlSpy).toHaveBeenCalledWith(expectedUrl);
        expect(openUrlSpy).toHaveBeenCalledWith(expectedUrl);
      });
    } finally {
      canOpenUrlSpy.mockRestore();
      openUrlSpy.mockRestore();
    }
  });

  it("shows an expired premium row when the previous premium term has ended", () => {
    const expiredPremiumAt = "2024-01-01T12:00:00.000Z";

    mockStores({
      user: {
        isAnonymous: false,
        profile: createProfile({
          planTier: "pro",
          isPremium: false,
          premiumExpiresAt: expiredPremiumAt,
          subscriptionCredits: 0,
        }),
        monetization: createMonetizationState({
          planTier: "pro",
          entitlements: {
            proAccess: "inactive",
            generationAccess: "blocked",
            trialGenerationsRemaining: 0,
            subscriptionCredits: 0,
            rewardedGrantCount: 0,
            isPremium: false,
            premiumExpiresAt: expiredPremiumAt,
          },
        }),
      },
    });

    render(<AccountScreen />);

    expect(screen.getByText("Premium active")).toBeTruthy();
    expect(screen.getByText("Premium expires")).toBeTruthy();
    expect(screen.getByText(formatPremiumExpiryDate(activePremiumExpiry))).toBeTruthy();
    expect(screen.getAllByText("Manage Subscription").length).toBeGreaterThan(0);
    expect(screen.queryByText("Upgrade to Premium")).toBeNull();
  });

  it("shows trial end copy when premium summary indicates an active trial", () => {
    const trialEndsAt = "2099-01-03T12:00:00.000Z";
    mockResolvePremiumAccountSummary.mockImplementationOnce(() => ({
      status: "premium",
      statusLabel: "Trial active",
      statusDetail: "Your Pro trial is currently active.",
      entitlementDetail: "Generation access is unlocked by your Pro trial.",
      primaryAction: "purchase",
      primaryActionLabel: "Upgrade to Premium",
      showManageAction: false,
    }));
    mockStores({
      user: {
        isAnonymous: false,
        profile: createProfile({
          planTier: "pro",
          isPremium: true,
          trialGenerationsRemaining: 2,
          premiumExpiresAt: trialEndsAt,
        }),
        monetization: createMonetizationState({
          planTier: "pro",
          entitlements: {
            proAccess: "active",
            generationAccess: "allowed",
            trialGenerationsRemaining: 2,
            subscriptionCredits: 0,
            rewardedGrantCount: 0,
            isPremium: true,
            premiumExpiresAt: trialEndsAt,
          },
        }),
      },
    });

    render(<AccountScreen />);

    expect(screen.getByText("Trial ends")).toBeTruthy();
    expect(screen.getByText(formatPremiumExpiryDate(trialEndsAt))).toBeTruthy();
    expect(screen.queryByText("Premium expires")).toBeNull();
  });

  it("opens the app store subscription page from the remaining manage subscription action", async () => {
    mockStores({
      user: {
        isAnonymous: false,
        profile: createProfile({
          planTier: "pro",
          isPremium: true,
          premiumExpiresAt: "2026-01-01T00:00:00.000Z",
          subscriptionCredits: 25,
        }),
        monetization: createMonetizationState({
          planTier: "pro",
          entitlements: {
            proAccess: "active",
            generationAccess: "allowed",
            trialGenerationsRemaining: 0,
            subscriptionCredits: 25,
            rewardedGrantCount: 0,
            isPremium: true,
            premiumExpiresAt: "2026-01-01T00:00:00.000Z",
          },
        }),
      },
    });

    const expectedUrl =
      Platform.OS === "ios"
        ? "https://apps.apple.com/account/subscriptions"
        : "https://play.google.com/store/account/subscriptions";
    const canOpenUrlSpy = jest.spyOn(Linking, "canOpenURL").mockResolvedValue(true);
    const openUrlSpy = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);

    try {
      render(<AccountScreen />);

      fireEvent.press(screen.getByText("Manage Subscription"));

      await waitFor(() => {
        expect(canOpenUrlSpy).toHaveBeenCalledWith(expectedUrl);
        expect(openUrlSpy).toHaveBeenCalledWith(expectedUrl);
      });
    } finally {
      canOpenUrlSpy.mockRestore();
      openUrlSpy.mockRestore();
    }
  });

  it("shows an expired premium row when the previous premium term has ended", () => {
    const expiredPremiumAt = "2024-01-01T12:00:00.000Z";

    mockStores({
      user: {
        isAnonymous: false,
        profile: createProfile({
          planTier: "pro",
          isPremium: false,
          premiumExpiresAt: expiredPremiumAt,
          subscriptionCredits: 0,
        }),
        monetization: createMonetizationState({
          planTier: "pro",
          entitlements: {
            proAccess: "inactive",
            generationAccess: "blocked",
            trialGenerationsRemaining: 0,
            subscriptionCredits: 0,
            rewardedGrantCount: 0,
            isPremium: false,
            premiumExpiresAt: expiredPremiumAt,
          },
        }),
      },
    });

    render(<AccountScreen />);

    expect(screen.getByText("Premium expired")).toBeTruthy();
    expect(screen.getByText(formatPremiumExpiryDate(expiredPremiumAt))).toBeTruthy();
    expect(screen.queryByText("Premium expires")).toBeNull();
  });

  it("treats owner/admin accounts as active premium when entitlement payload is missing", () => {
    mockStores({
      user: {
        isAnonymous: false,
        profile: createProfile({
          role: "admin",
          planTier: "free",
          isPremium: false,
        }),
        monetization: createMonetizationState({
          planTier: "free",
          entitlements: {
            proAccess: "unknown",
            generationAccess: "unknown",
            trialGenerationsRemaining: 0,
            subscriptionCredits: 0,
            rewardedGrantCount: 0,
            isPremium: false,
            premiumExpiresAt: null,
          },
        }),
      },
    });

    render(<AccountScreen />);

    expect(screen.getByText("Premium active")).toBeTruthy();
    expect(screen.getAllByText("Manage Subscription")).toHaveLength(1);
    expect(screen.queryByText("Upgrade to Premium")).toBeNull();
  });

  it("treats owner role as active premium when entitlement payload is missing", () => {
    mockStores({
      user: {
        isAnonymous: false,
        profile: createProfile({
          role: "owner",
          planTier: "free",
          isPremium: false,
        }),
        monetization: createMonetizationState({
          planTier: "free",
          entitlements: {
            proAccess: "unknown",
            generationAccess: "unknown",
            trialGenerationsRemaining: 0,
            subscriptionCredits: 0,
            rewardedGrantCount: 0,
            isPremium: false,
            premiumExpiresAt: null,
          },
        }),
      },
    });

    render(<AccountScreen />);

    expect(screen.getByText("Premium active")).toBeTruthy();
    expect(screen.getAllByText("Manage Subscription")).toHaveLength(1);
    expect(screen.queryByText("Upgrade to Premium")).toBeNull();
  });

  it("shows unknown status messaging with safe purchase and manage options", () => {
    mockStores({
      user: {
        isAnonymous: false,
        profile: createProfile({
          planTier: "free",
          isPremium: false,
        }),
        monetization: createMonetizationState({
          planTier: "free",
          entitlements: {
            proAccess: "unknown",
            generationAccess: "unknown",
            subscriptionCredits: 0,
            trialGenerationsRemaining: 0,
            rewardedGrantCount: 0,
            isPremium: false,
            premiumExpiresAt: null,
          },
        }),
      },
    });

    render(<AccountScreen />);

    expect(screen.getByText("Plan status unavailable")).toBeTruthy();
    expect(screen.getByText("View Premium Plans")).toBeTruthy();
    expect(screen.getAllByText("Manage Subscription")).toHaveLength(1);
  });
});
