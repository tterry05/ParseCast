import type { PurchasesPackage } from "react-native-purchases";

import {
  isPremiumSubscriptionPackage,
  getGenerationTierCount,
} from "@/src/features/monetization/paywall-package-filter";
import type { RevenueCatOfferingPackage } from "@/src/services/monetization";

type PackageInput = {
  packageIdentifier: string;
  productIdentifier: string;
  title: string;
  description: string;
  localizedPrice?: string;
};

function createPackage(input: PackageInput): RevenueCatOfferingPackage {
  return {
    packageIdentifier: input.packageIdentifier,
    productIdentifier: input.productIdentifier,
    localizedPrice: input.localizedPrice ?? "$7.99",
    revenueCatPackage: {
      identifier: input.packageIdentifier,
      product: {
        identifier: input.productIdentifier,
        title: input.title,
        description: input.description,
        priceString: input.localizedPrice ?? "$7.99",
      },
    } as unknown as PurchasesPackage,
  };
}

describe("paywall package filter", () => {
  it("keeps premium subscription packages", () => {
    const premiumPackage = createPackage({
      packageIdentifier: "postcast_premium_monthly",
      productIdentifier: "postcast.premium.monthly",
      title: "ParseCast Premium Monthly",
      description: "Unlimited listening and downloads",
    });

    expect(isPremiumSubscriptionPackage(premiumPackage)).toBe(true);
  });

  it("excludes retired credit-pack products", () => {
    const creditPack = createPackage({
      packageIdentifier: "postcast_credits_10",
      productIdentifier: "postcast.credits.10",
      title: "10 Credits",
      description: "One-time credit pack",
    });

    expect(isPremiumSubscriptionPackage(creditPack)).toBe(false);
  });

  it("extracts episode-tier count from package copy", () => {
    const tieredPackage = createPackage({
      packageIdentifier: "postcast_premium_100",
      productIdentifier: "postcast.premium.100",
      title: "Premium 100 episodes",
      description: "100 episodes/month",
    });

    expect(getGenerationTierCount(tieredPackage)).toBe(100);
  });
});
