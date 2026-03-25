import type { CustomerInfo, PurchasesOfferings, PurchasesPackage } from "react-native-purchases";

import { runtimeConfig } from "@/src/config/runtime";
import type { EntitlementStatus } from "@/src/types";

const PRO_ENTITLEMENT_ID = "pro_access";
const NATIVE_REVENUECAT_UNAVAILABLE_PREFIX = "RevenueCat native module is unavailable in this app binary.";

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
}

export function getRevenueCatApiKey(platform: "ios" | "android"): string {
  return platform === "ios"
    ? runtimeConfig.revenueCatAppleApiKey
    : runtimeConfig.revenueCatGoogleApiKey;
}

export function hasRevenueCatKey(platform: "ios" | "android"): boolean {
  return getRevenueCatApiKey(platform).trim().length > 0;
}
