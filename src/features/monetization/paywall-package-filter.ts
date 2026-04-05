import type { RevenueCatOfferingPackage } from "@/src/services/monetization";

const PREMIUM_PACKAGE_KEYWORDS = [
  "premium",
  "pro",
  "subscription",
  "monthly",
  "annual",
  "yearly",
];

function normalizePackageIdentifier(value: string): string {
  return value.trim().toLowerCase();
}

export function isPremiumSubscriptionPackage(
  packageItem: RevenueCatOfferingPackage
): boolean {
  const packageId = normalizePackageIdentifier(packageItem.packageIdentifier);
  const productId = normalizePackageIdentifier(packageItem.productIdentifier);
  const title = packageItem.revenueCatPackage.product.title.toLowerCase();
  const description = packageItem.revenueCatPackage.product.description.toLowerCase();
  const combined = `${packageId} ${productId} ${title} ${description}`;

  return PREMIUM_PACKAGE_KEYWORDS.some((keyword) => combined.includes(keyword));
}

export function getGenerationTierCount(
  packageItem: RevenueCatOfferingPackage
): number | null {
  const fields = [
    packageItem.packageIdentifier,
    packageItem.productIdentifier,
    packageItem.revenueCatPackage.product.title,
    packageItem.revenueCatPackage.product.description,
  ];

  for (const field of fields) {
    const lower = field.toLowerCase();
    if (lower.includes("100")) {
      return 100;
    }
    if (lower.includes("25")) {
      return 25;
    }
  }

  return null;
}
