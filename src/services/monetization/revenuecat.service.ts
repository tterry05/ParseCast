import type {
  CustomerInfo,
  LogInResult,
  MakePurchaseResult,
  PurchasesOffering,
  PurchasesOfferings,
  PurchasesPackage,
} from "react-native-purchases";

import { runtimeConfig } from "@/src/config/runtime";
import type { EntitlementStatus } from "@/src/types";
import { PRO_TRIAL_DAYS, PRO_TRIAL_GENERATION_CAP } from "@/src/services/monetization/trial";

const PRO_ENTITLEMENT_ID = "pro_access";
const NATIVE_REVENUECAT_UNAVAILABLE_PREFIX = "RevenueCat native module is unavailable in this app binary.";
const MS_PER_DAY = 86_400_000;

type PurchasesModule = typeof import("react-native-purchases");

interface LoadedPurchasesModule {
  module: PurchasesModule | null;
  reason?: string;
}

function loadPurchasesModule(): LoadedPurchasesModule {
  try {
    return {
      module: require("react-native-purchases") as PurchasesModule,
    };
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown load error.";
    return {
      module: null,
      reason: `${NATIVE_REVENUECAT_UNAVAILABLE_PREFIX} ${detail}`,
    };
  }
}

function getPurchasesOrThrow(): PurchasesModule["default"] {
  const loaded = loadPurchasesModule();
  if (!loaded.module) {
    throw new Error(loaded.reason ?? NATIVE_REVENUECAT_UNAVAILABLE_PREFIX);
  }

  return loaded.module.default;
}

export interface MonetizationSnapshot {
  entitlementStatus: EntitlementStatus;
  availablePackageCount: number;
}

export interface RevenueCatOfferingPackage {
  revenueCatPackage: PurchasesPackage;
  packageIdentifier: string;
  productIdentifier: string;
  localizedPrice: string;
}

export interface RevenueCatCurrentOffering {
  offering: PurchasesOffering | null;
  offeringIdentifier: string | null;
  packages: RevenueCatOfferingPackage[];
}

export interface RevenueCatTrialWindow {
  isTrial: boolean;
  trialStartsAt: string | null;
  trialEndsAt: string | null;
  trialGenerationCap: number;
}

function readOptionalIso(value: unknown): string | null {
  if (typeof value !== "string" || value.trim().length === 0) {
    return null;
  }

  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? value : null;
}

export function resolveRevenueCatTrialWindow(customerInfo: CustomerInfo): RevenueCatTrialWindow {
  const entitlement = customerInfo.entitlements.active[PRO_ENTITLEMENT_ID] as Record<string, unknown> | undefined;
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

    const purchases = getPurchasesOrThrow();
    await purchases.configure({ apiKey });
    this.configured = true;
  }

  async getSnapshot(): Promise<MonetizationSnapshot> {
    const purchases = getPurchasesOrThrow();
    const customerInfo: CustomerInfo = await purchases.getCustomerInfo();
    const offerings: PurchasesOfferings = await purchases.getOfferings();
    const proEntitlement = customerInfo.entitlements.active[PRO_ENTITLEMENT_ID];

    return {
      entitlementStatus: proEntitlement ? "active" : "inactive",
      availablePackageCount: offerings.current?.availablePackages.length ?? 0,
    };
  }

  async getCurrentPackages(): Promise<PurchasesPackage[]> {
    const purchases = getPurchasesOrThrow();
    const offerings: PurchasesOfferings = await purchases.getOfferings();
    return offerings.current?.availablePackages ?? [];
  }

  async getCurrentOffering(): Promise<RevenueCatCurrentOffering> {
    const purchases = getPurchasesOrThrow();
    const offerings: PurchasesOfferings = await purchases.getOfferings();
    const currentOffering = offerings.current;
    const packages = currentOffering?.availablePackages ?? [];

    return {
      offering: currentOffering,
      offeringIdentifier: currentOffering?.identifier ?? null,
      packages: packages.map((revenueCatPackage) => ({
        revenueCatPackage,
        packageIdentifier: revenueCatPackage.identifier,
        productIdentifier: revenueCatPackage.product.identifier,
        localizedPrice: revenueCatPackage.product.priceString,
      })),
    };
  }

  async purchasePackage(revenueCatPackage: PurchasesPackage): Promise<MakePurchaseResult> {
    const purchases = getPurchasesOrThrow();
    return purchases.purchasePackage(revenueCatPackage);
  }

  async restorePurchases(): Promise<CustomerInfo> {
    const purchases = getPurchasesOrThrow();
    return purchases.restorePurchases();
  }

  async bindUser(appUserId: string): Promise<LogInResult | null> {
    const trimmedAppUserId = appUserId.trim();
    if (trimmedAppUserId.length === 0) {
      return null;
    }

    const purchases = getPurchasesOrThrow();
    return purchases.logIn(trimmedAppUserId);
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
