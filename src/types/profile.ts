export type UserRole = "user" | "admin" | "owner";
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
  role: UserRole;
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
  // Premium feature fields
  libraryItemCount: number;
  totalDownloadsBytes: number;
  preferredVoice: string | null;
  preferredPlaybackSpeed: number;
  preferredAudioQuality: AudioQuality;
  downloadQuotaBytes: number;
}

