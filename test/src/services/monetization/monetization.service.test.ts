import { resolvePremiumAccountSummary } from "@/src/services/monetization/monetization.service";

describe("resolvePremiumAccountSummary - simplified entitlement detail", () => {
  describe("active premium with remaining generations", () => {
    it("shows singular generation when exactly 1 remains", () => {
      const summary = resolvePremiumAccountSummary({
        planTier: "pro",
        isPremium: true,
        premiumExpiresAt: "2026-05-13T00:00:00Z",
        entitlementStatus: "active",
        generationAccess: "allowed",
        trialGenerationsRemaining: 0,
        subscriptionCredits: 1,
        rewardedGrantCount: 0,
      });

      expect(summary.entitlementDetail).toContain("1 generation remaining");
      expect(summary.entitlementDetail).not.toContain("generations remaining");
    });

    it("shows plural generations when multiple remain", () => {
      const summary = resolvePremiumAccountSummary({
        planTier: "pro",
        isPremium: true,
        premiumExpiresAt: "2026-05-13T00:00:00Z",
        entitlementStatus: "active",
        generationAccess: "allowed",
        trialGenerationsRemaining: 5,
        subscriptionCredits: 15,
        rewardedGrantCount: 0,
      });

      expect(summary.entitlementDetail).toContain("20 generations remaining");
    });

    it("combines trial and subscription credits into total remaining", () => {
      const summary = resolvePremiumAccountSummary({
        planTier: "pro",
        isPremium: true,
        premiumExpiresAt: "2026-05-13T00:00:00Z",
        entitlementStatus: "active",
        generationAccess: "allowed",
        trialGenerationsRemaining: 3,
        subscriptionCredits: 7,
        rewardedGrantCount: 0,
      });

      expect(summary.entitlementDetail).toContain("10 generations remaining");
    });
  });

  describe("no remaining generations", () => {
    it("shows zero remaining message when both trial and credits are 0", () => {
      const summary = resolvePremiumAccountSummary({
        planTier: "free",
        isPremium: false,
        premiumExpiresAt: null,
        entitlementStatus: "inactive",
        generationAccess: "blocked",
        trialGenerationsRemaining: 0,
        subscriptionCredits: 0,
        rewardedGrantCount: 0,
      });

      expect(summary.entitlementDetail).toContain("No generations remaining");
    });
  });

  describe("trial active state", () => {
    it("still simplifies entitlementDetail when trial is active", () => {
      const summary = resolvePremiumAccountSummary({
        planTier: "pro",
        isPremium: true,
        premiumExpiresAt: "2026-05-13T00:00:00Z", // future date ensures trial reads as active
        entitlementStatus: "active",
        generationAccess: "allowed",
        trialGenerationsRemaining: 25,
        subscriptionCredits: 0,
        rewardedGrantCount: 0,
      });

      expect(summary.entitlementDetail).toContain("25 generations remaining");
      expect(summary.entitlementDetail).not.toContain("trial");
      expect(summary.entitlementDetail).not.toContain("subscription credit");
    });
  });
});
