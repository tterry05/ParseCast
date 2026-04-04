import type { PlanTier } from "@/src/types/profile";

export type EntitlementStatus = "active" | "inactive" | "unknown";

export interface Entitlements {
  proAccess: EntitlementStatus;
  generationAccess: "allowed" | "blocked" | "unknown";
  trialGenerationsRemaining: number;
  subscriptionCredits: number;
  creditBalance: number;
  rewardedGrantCount: number;
  isPremium: boolean;
  premiumExpiresAt: string | null;
}

export interface AdPolicyState {
  enabled: boolean;
  showInterstitialOnGeneration: boolean;
  interstitialFrequency: number;
  interstitialCounter: number;
  prerollEnabled: boolean;
  prerollFrequency: number;
  prerollCounter: number;
  prerollCooldownSeconds: number;
  prerollDailyCap: number;
  prerollDailyCount: number;
  prerollLastServedAt: string | null;
  prerollLastDayKey: string;
  prerollTimeoutMs: number;
}

export interface MonetizationState {
  planTier: PlanTier;
  entitlements: Entitlements;
  adPolicy: AdPolicyState;
}
