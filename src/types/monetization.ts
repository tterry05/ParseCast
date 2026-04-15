import type { PlanTier } from "@/src/types/profile";

export type EntitlementStatus = "active" | "inactive" | "unknown";

export interface Entitlements {
  proAccess: EntitlementStatus;
  generationAccess: "allowed" | "blocked" | "unknown";
  trialGenerationsRemaining: number;
  subscriptionCredits: number;
  creditBalance?: number;
  proGenerationsRemaining?: number;
  proGenerationsUsed?: number;
  proGenerationsCap?: number;
  rewardedGrantCount: number;
  isPremium: boolean;
  premiumExpiresAt: string | null;
  trialStartsAt?: string | null;
  trialEndsAt?: string | null;
  trialGenerationCap?: number;
}

export type PremiumAccountStatus = "premium" | "free" | "pending" | "unknown";
export type PremiumAccountPrimaryAction = "purchase" | "manage";

export interface PremiumAccountSummary {
  status: PremiumAccountStatus;
  statusLabel: string;
  statusDetail: string;
  entitlementDetail: string;
  primaryAction: PremiumAccountPrimaryAction;
  primaryActionLabel: string;
  showManageAction: boolean;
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
