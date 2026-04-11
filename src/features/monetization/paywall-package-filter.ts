import type { RevenueCatOfferingPackage } from "@/src/services/monetization";

const PREMIUM_PACKAGE_KEYWORDS = [
  "premium",
  "pro",
  "subscription",
  "monthly",
  "annual",
  "yearly",
];
const TRIAL_PACKAGE_KEYWORDS = ["trial", "intro", "free"];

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

function readTrialIndicator(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed.toLowerCase() : null;
}

export function isTrialEligiblePackage(
  packageItem: RevenueCatOfferingPackage
): boolean {
  const product = packageItem.revenueCatPackage.product as unknown as Record<string, unknown>;
  const introPrice = typeof product.introPrice === "number" ? product.introPrice : null;
  const introPriceString = readTrialIndicator(product.introPriceString);
  const introPricePeriod = readTrialIndicator(product.introPricePeriod);
  const title = readTrialIndicator(product.title) ?? "";
  const description = readTrialIndicator(product.description) ?? "";
  const combined = `${packageItem.packageIdentifier} ${packageItem.productIdentifier} ${title} ${description}`.toLowerCase();

  if (introPrice !== null && introPrice <= 0) {
    return true;
  }
  if (introPriceString && TRIAL_PACKAGE_KEYWORDS.some((keyword) => introPriceString.includes(keyword))) {
    return true;
  }
  if (introPricePeriod && TRIAL_PACKAGE_KEYWORDS.some((keyword) => introPricePeriod.includes(keyword))) {
    return true;
  }

  return TRIAL_PACKAGE_KEYWORDS.some((keyword) => combined.includes(keyword));
}
