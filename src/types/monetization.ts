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

export interface PremiumFeatureFlags {
  downloads: boolean;
  playlists: boolean;
  analytics: boolean;
  premiumVoices: boolean;
  unlimitedLibrary: boolean;
  priorityQueue: boolean;
  exportEpisodes: boolean;
}

export interface LibraryLimits {
  maxItems: number; // -1 = unlimited
  currentCount: number;
  canAddMore: boolean;
}

export interface DownloadLimits {
  quotaBytes: number; // 0 = unlimited
  usedBytes: number;
  remainingBytes: number;
  canDownload: boolean;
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
  features: PremiumFeatureFlags;
  libraryLimits: LibraryLimits;
  downloadLimits: DownloadLimits;
}
