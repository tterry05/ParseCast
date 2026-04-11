export type PlanTier = "free" | "pro";
export type AudioQuality = "standard" | "high" | "premium";

export interface UsageQuota {
  charsUsedToday: number;
  baseCharLimit: number;
  adRewardChars: number;
  totalBudgetChars: number;
  remainingChars: number;
  resetAt: string | null;
}

export interface UserProfile {
  id: string;
  role: "user" | "admin" | "owner";
  planTier: PlanTier;
  dailyCount: number;
  dailyLimit: number;
  dailyCharsUsed: number;
  dailyCharLimit: number;
  adRewardChars: number;
  adRewardCounter: number;
  lastResetAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  quota: UsageQuota;
  trialGenerationsRemaining: number;
  trialStartsAt?: string | null;
  trialEndsAt?: string | null;
  trialGenerationCap?: number;
  subscriptionCredits: number;
  creditBalance: number;
  isPremium: boolean;
  premiumExpiresAt: string | null;
  rewardedGrantCount: number;
  libraryItemCount: number;
  preferredVoice: string | null;
  preferredPlaybackSpeed: number;
  preferredAudioQuality: AudioQuality;
}

