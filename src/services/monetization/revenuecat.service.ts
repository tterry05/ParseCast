import type { PurchasesPackage } from "react-native-purchases";
import Purchases from "react-native-purchases";

import { runtimeConfig } from "@/src/config/runtime";
import type { EntitlementStatus } from "@/src/types";

const PRO_ENTITLEMENT_ID = "pro_access";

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

    await Purchases.configure({ apiKey });
    this.configured = true;
  }

  async getSnapshot(): Promise<MonetizationSnapshot> {
    const customerInfo = await Purchases.getCustomerInfo();
    const offerings = await Purchases.getOfferings();
    const proEntitlement = customerInfo.entitlements.active[PRO_ENTITLEMENT_ID];

    return {
      entitlementStatus: proEntitlement ? "active" : "inactive",
      availablePackageCount: offerings.current?.availablePackages.length ?? 0,
    };
  }

  async getCurrentPackages(): Promise<PurchasesPackage[]> {
    const offerings = await Purchases.getOfferings();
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
