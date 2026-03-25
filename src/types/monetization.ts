import type { PlanTier } from "@/src/types/profile";

export type EntitlementStatus = "active" | "inactive" | "unknown";

export interface Entitlements {
  proAccess: EntitlementStatus;
}

export interface AdPolicyState {
  enabled: boolean;
  showInterstitialOnGeneration: boolean;
  interstitialFrequency: number;
  interstitialCounter: number;
}

export interface MonetizationState {
  planTier: PlanTier;
  entitlements: Entitlements;
  adPolicy: AdPolicyState;
}
