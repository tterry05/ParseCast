import { runtimeConfig } from "@/src/config/runtime";
import { PRO_TRIAL_DAYS, PRO_TRIAL_GENERATION_CAP } from "@/src/services/monetization/trial";

const PRO_ENTITLEMENT_ID = "pro_access";
const WEB_REVENUECAT_UNAVAILABLE_REASON = "RevenueCat is unavailable on web.";
const MS_PER_DAY = 86_400_000;

export interface MonetizationSnapshot {
  entitlementStatus: "active" | "inactive";
  availablePackageCount: number;
}

export interface RevenueCatPackage {
  identifier: string;
  product: {
    identifier: string;
    priceString: string;
  };
}

export interface RevenueCatOfferingPackage {
  revenueCatPackage: RevenueCatPackage;
  packageIdentifier: string;
  productIdentifier: string;
  localizedPrice: string;
}

export interface RevenueCatCurrentOffering {
  offering: { identifier: string; availablePackages: RevenueCatPackage[] } | null;
  offeringIdentifier: string | null;
  packages: RevenueCatOfferingPackage[];
}

export interface RevenueCatTrialWindow {
  isTrial: boolean;
  trialStartsAt: string | null;
  trialEndsAt: string | null;
  trialGenerationCap: number;
}

interface RevenueCatCustomerInfo {
  entitlements: {
    active: Record<
      string,
      {
        periodType?: string;
        expirationDate?: string | null;
        purchaseDate?: string | null;
        latestPurchaseDate?: string | null;
      }
    >;
  };
}

function readOptionalIso(value: unknown): string | null {
  if (typeof value !== "string" || value.trim().length === 0) {
    return null;
  }

  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? value : null;
}

export function resolveRevenueCatTrialWindow(customerInfo: RevenueCatCustomerInfo): RevenueCatTrialWindow {
  const entitlement = customerInfo.entitlements.active[PRO_ENTITLEMENT_ID];
  if (!entitlement) {
    return {
      isTrial: false,
      trialStartsAt: null,
      trialEndsAt: null,
      trialGenerationCap: 0,
    };
  }

  const periodTypeRaw = typeof entitlement.periodType === "string" ? entitlement.periodType.toLowerCase() : "";
  const isTrial = periodTypeRaw === "trial";
  if (!isTrial) {
    return {
      isTrial: false,
      trialStartsAt: null,
      trialEndsAt: null,
      trialGenerationCap: 0,
    };
  }

  const trialEndsAt = readOptionalIso(entitlement.expirationDate);
  const purchaseDate = readOptionalIso(entitlement.purchaseDate);
  const latestPurchaseDate = readOptionalIso(entitlement.latestPurchaseDate);
  const fallbackStart =
    trialEndsAt && Number.isFinite(Date.parse(trialEndsAt))
      ? new Date(Date.parse(trialEndsAt) - PRO_TRIAL_DAYS * MS_PER_DAY).toISOString()
      : null;

  return {
    isTrial: true,
    trialStartsAt: purchaseDate ?? latestPurchaseDate ?? fallbackStart,
    trialEndsAt,
    trialGenerationCap: PRO_TRIAL_GENERATION_CAP,
  };
}

export function getSubscriptionStoreLabel(platform: "ios" | "android"): string {
  return platform === "ios" ? "App Store" : "Google Play";
}

export function getRecurringSubscriptionDisclosure(platform: "ios" | "android"): string {
  const storeLabel = getSubscriptionStoreLabel(platform);
  return `Auto-renewing monthly subscription. Cancel anytime in ${storeLabel} subscriptions.`;
}

export function getSubscriptionManageLabel(platform: "ios" | "android"): string {
  const storeLabel = getSubscriptionStoreLabel(platform);
  return `Manage in ${storeLabel} subscriptions`;
}

export class RevenueCatService {
  private configured = false;

  async configure(apiKey: string): Promise<void> {
    if (this.configured || apiKey.trim().length === 0) {
      return;
    }

    this.configured = true;
  }

  async getSnapshot(): Promise<MonetizationSnapshot> {
    return {
      entitlementStatus: "inactive",
      availablePackageCount: 0,
    };
  }

  async getCurrentPackages(): Promise<RevenueCatPackage[]> {
    return [];
  }

  async getCurrentOffering(): Promise<RevenueCatCurrentOffering> {
    return {
      offering: null,
      offeringIdentifier: null,
      packages: [],
    };
  }

  async purchasePackage(): Promise<never> {
    throw new Error(WEB_REVENUECAT_UNAVAILABLE_REASON);
  }

  async restorePurchases(): Promise<never> {
    throw new Error(WEB_REVENUECAT_UNAVAILABLE_REASON);
  }

  async bindUser(appUserId: string): Promise<null> {
    if (appUserId.trim().length === 0) {
      return null;
    }

    return null;
  }
}

export function getRevenueCatApiKey(platform: "ios" | "android"): string {
  return platform === "ios"
    ? runtimeConfig.revenueCatAppleApiKey
    : runtimeConfig.revenueCatGoogleApiKey;
}

export function hasRevenueCatKey(platform: "ios" | "android"): boolean {
  return getRevenueCatApiKey(platform).trim().length > 0;
}
