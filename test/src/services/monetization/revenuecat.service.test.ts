import { jest } from "@jest/globals";
import { PACKAGE_TYPE } from "@revenuecat/purchases-typescript-internal/dist/offerings";

interface RuntimeConfigMock {
  supabaseUrl: string;
  supabaseAnonKey: string;
  hcaptchaSiteKey: string;
  hcaptchaBaseUrl: string;
  admobAndroidAppId: string;
  admobIosAppId: string;
  admobAndroidBannerId: string;
  admobIosBannerId: string;
  admobAndroidInterstitialId: string;
  admobIosInterstitialId: string;
  admobAndroidRewardedId: string;
  admobIosRewardedId: string;
  revenueCatAppleApiKey: string;
  revenueCatGoogleApiKey: string;
}

interface CustomerInfoMock {
  entitlements: {
    active: Record<string, object>;
  };
}

interface PurchasesPackageMock {
  identifier: string;
  product: {
    identifier: string;
    priceString: string;
  };
}

interface PurchasesOfferingsMock {
  current: {
    identifier: string;
    availablePackages: PurchasesPackageMock[];
  } | null;
}

interface PurchasesMockModule {
  configure: jest.MockedFunction<(config: { apiKey: string }) => Promise<void>>;
  getCustomerInfo: jest.MockedFunction<() => Promise<CustomerInfoMock>>;
  getOfferings: jest.MockedFunction<() => Promise<PurchasesOfferingsMock>>;
  purchasePackage: jest.MockedFunction<
    (aPackage: PurchasesPackageMock) => Promise<{ customerInfo: CustomerInfoMock }>
  >;
  restorePurchases: jest.MockedFunction<() => Promise<CustomerInfoMock>>;
  logIn: jest.MockedFunction<
    (appUserID: string) => Promise<{ customerInfo: CustomerInfoMock; created: boolean }>
  >;
}

type RevenueCatServiceModule = typeof import("@/src/services/monetization/revenuecat.service");

const NATIVE_REVENUECAT_UNAVAILABLE_PREFIX = "RevenueCat native module is unavailable in this app binary.";

const baseRuntimeConfig: RuntimeConfigMock = {
  supabaseUrl: "https://supabase.example.com",
  supabaseAnonKey: "supabase-anon-key",
  hcaptchaSiteKey: "",
  hcaptchaBaseUrl: "",
  admobAndroidAppId: "android-app-id",
  admobIosAppId: "ios-app-id",
  admobAndroidBannerId: "android-banner-id",
  admobIosBannerId: "ios-banner-id",
  admobAndroidInterstitialId: "android-interstitial-id",
  admobIosInterstitialId: "ios-interstitial-id",
  admobAndroidRewardedId: "android-rewarded-id",
  admobIosRewardedId: "ios-rewarded-id",
  revenueCatAppleApiKey: "apple-key",
  revenueCatGoogleApiKey: "google-key",
};

function mockRuntimeConfig(overrides: Partial<RuntimeConfigMock> = {}): void {
  const runtimeConfig: RuntimeConfigMock = {
    ...baseRuntimeConfig,
    ...overrides,
  };

  jest.doMock("@/src/config/runtime", () => ({ runtimeConfig }));
}

function createPurchasesMock(
  overrides: Partial<PurchasesMockModule> = {}
): PurchasesMockModule {
  const module: PurchasesMockModule = {
    configure: jest.fn(async (): Promise<void> => undefined),
    getCustomerInfo: jest.fn(async (): Promise<CustomerInfoMock> => ({
      entitlements: {
        active: {},
      },
    })),
    getOfferings: jest.fn(async (): Promise<PurchasesOfferingsMock> => ({
      current: {
        identifier: "default",
        availablePackages: [],
      },
    })),
    purchasePackage: jest.fn(
      async (): Promise<{ customerInfo: CustomerInfoMock }> => ({
        customerInfo: {
          entitlements: {
            active: {},
          },
        },
      })
    ),
    restorePurchases: jest.fn(async (): Promise<CustomerInfoMock> => ({
      entitlements: {
        active: {},
      },
    })),
    logIn: jest.fn(
      async (): Promise<{ customerInfo: CustomerInfoMock; created: boolean }> => ({
        customerInfo: {
          entitlements: {
            active: {},
          },
        },
        created: false,
      })
    ),
    ...overrides,
  };

  jest.doMock("react-native-purchases", () => ({
    __esModule: true,
    default: module,
  }));

  return module;
}

const packageToBuy = {
  identifier: "postcast_premium_launch",
  packageType: PACKAGE_TYPE.CUSTOM,
  product: { identifier: "postcast.premium.launch", priceString: "$7.00" },
  offeringIdentifier: "default",
  presentedOfferingContext: {
    offeringIdentifier: "default",
    placementIdentifier: null,
    targetingContext: null,
  },
  webCheckoutUrl: null,
} as unknown as import("react-native-purchases").PurchasesPackage;

function loadRevenueCatService(): RevenueCatServiceModule {
  return require("@/src/services/monetization/revenuecat.service") as RevenueCatServiceModule;
}

describe("revenuecat.service", () => {
  beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
  });

  it("configures purchases once and is idempotent on repeated configure calls", async () => {
    mockRuntimeConfig();
    const purchasesMock = createPurchasesMock();
    const revenuecat = loadRevenueCatService();
    const service = new revenuecat.RevenueCatService();

    await service.configure("rc-key");
    await service.configure("rc-key");

    expect(purchasesMock.configure).toHaveBeenCalledTimes(1);
    expect(purchasesMock.configure).toHaveBeenCalledWith({ apiKey: "rc-key" });
  });

  it("skips configure when the service is already configured with a prior key", async () => {
    mockRuntimeConfig();
    const purchasesMock = createPurchasesMock();
    const revenuecat = loadRevenueCatService();
    const service = new revenuecat.RevenueCatService();

    await service.configure("first-key");
    await service.configure("second-key");

    expect(purchasesMock.configure).toHaveBeenCalledTimes(1);
    expect(purchasesMock.configure).toHaveBeenNthCalledWith(1, { apiKey: "first-key" });
  });

  it("skips configure when the provided api key is blank", async () => {
    mockRuntimeConfig();
    const purchasesMock = createPurchasesMock();
    const revenuecat = loadRevenueCatService();
    const service = new revenuecat.RevenueCatService();

    await service.configure("   ");

    expect(purchasesMock.configure).not.toHaveBeenCalled();
  });

  it("propagates configure failures and retries later because state is still unconfigured", async () => {
    mockRuntimeConfig();
    const purchasesMock = createPurchasesMock({
      configure: jest
        .fn<(_: { apiKey: string }) => Promise<void>>()
        .mockRejectedValueOnce(new Error("configure failed"))
        .mockResolvedValueOnce(undefined),
    });
    const revenuecat = loadRevenueCatService();
    const service = new revenuecat.RevenueCatService();

    await expect(service.configure("rc-key")).rejects.toThrow("configure failed");
    await service.configure("rc-key");

    expect(purchasesMock.configure).toHaveBeenCalledTimes(2);
  });

  it("returns entitlement snapshot and package count", async () => {
    mockRuntimeConfig();
    const purchasesMock = createPurchasesMock({
      getCustomerInfo: jest.fn(async (): Promise<CustomerInfoMock> => ({
        entitlements: {
          active: {
            pro_access: { source: "mock" },
          },
        },
      })),
      getOfferings: jest.fn(async (): Promise<PurchasesOfferingsMock> => ({
        current: {
          identifier: "default",
          availablePackages: [
            { identifier: "monthly", product: { identifier: "prod.monthly", priceString: "$12.00" } },
            { identifier: "annual", product: { identifier: "prod.annual", priceString: "$99.00" } },
          ],
        },
      })),
    });
    const revenuecat = loadRevenueCatService();
    const service = new revenuecat.RevenueCatService();

    const snapshot = await service.getSnapshot();

    expect(snapshot).toEqual({
      entitlementStatus: "active",
      availablePackageCount: 2,
    });
    expect(purchasesMock.getCustomerInfo).toHaveBeenCalledTimes(1);
    expect(purchasesMock.getOfferings).toHaveBeenCalledTimes(1);
  });

  it("propagates getSnapshot failures from getCustomerInfo", async () => {
    mockRuntimeConfig();
    createPurchasesMock({
      getCustomerInfo: jest.fn(async (): Promise<CustomerInfoMock> => {
        throw new Error("customer info failed");
      }),
    });
    const revenuecat = loadRevenueCatService();
    const service = new revenuecat.RevenueCatService();

    await expect(service.getSnapshot()).rejects.toThrow("customer info failed");
  });

  it("propagates getSnapshot failures from getOfferings", async () => {
    mockRuntimeConfig();
    createPurchasesMock({
      getOfferings: jest.fn(async (): Promise<PurchasesOfferingsMock> => {
        throw new Error("offerings failed");
      }),
    });
    const revenuecat = loadRevenueCatService();
    const service = new revenuecat.RevenueCatService();

    await expect(service.getSnapshot()).rejects.toThrow("offerings failed");
  });

  it("returns inactive snapshot when entitlement is absent and offerings current is null", async () => {
    mockRuntimeConfig();
    createPurchasesMock({
      getCustomerInfo: jest.fn(async (): Promise<CustomerInfoMock> => ({
        entitlements: {
          active: {},
        },
      })),
      getOfferings: jest.fn(async (): Promise<PurchasesOfferingsMock> => ({
        current: null,
      })),
    });
    const revenuecat = loadRevenueCatService();
    const service = new revenuecat.RevenueCatService();

    const snapshot = await service.getSnapshot();

    expect(snapshot).toEqual({
      entitlementStatus: "inactive",
      availablePackageCount: 0,
    });
  });

  it("returns current packages when available", async () => {
    mockRuntimeConfig();
    createPurchasesMock({
      getOfferings: jest.fn(async (): Promise<PurchasesOfferingsMock> => ({
        current: {
          identifier: "default",
          availablePackages: [
            { identifier: "monthly", product: { identifier: "prod.monthly", priceString: "$12.00" } },
            { identifier: "annual", product: { identifier: "prod.annual", priceString: "$99.00" } },
          ],
        },
      })),
    });
    const revenuecat = loadRevenueCatService();
    const service = new revenuecat.RevenueCatService();

    const packages = await service.getCurrentPackages();

    expect(packages).toEqual([
      { identifier: "monthly", product: { identifier: "prod.monthly", priceString: "$12.00" } },
      { identifier: "annual", product: { identifier: "prod.annual", priceString: "$99.00" } },
    ]);
  });

  it("returns empty package list when there is no current offering", async () => {
    mockRuntimeConfig();
    createPurchasesMock({
      getOfferings: jest.fn(async (): Promise<PurchasesOfferingsMock> => ({
        current: null,
      })),
    });
    const revenuecat = loadRevenueCatService();
    const service = new revenuecat.RevenueCatService();

    const packages = await service.getCurrentPackages();

    expect(packages).toEqual([]);
  });

  it("propagates getCurrentPackages failures from getOfferings", async () => {
    mockRuntimeConfig();
    createPurchasesMock({
      getOfferings: jest.fn(async (): Promise<PurchasesOfferingsMock> => {
        throw new Error("offerings request failed");
      }),
    });
    const revenuecat = loadRevenueCatService();
    const service = new revenuecat.RevenueCatService();

    await expect(service.getCurrentPackages()).rejects.toThrow(
      "offerings request failed"
    );
  });

  it("throws an explicit error when the purchases module is unavailable", async () => {
    mockRuntimeConfig();
    jest.doMock("react-native-purchases", () => {
      throw new Error("Purchases module missing in native binary");
    });

    const revenuecat = loadRevenueCatService();
    const service = new revenuecat.RevenueCatService();

    await expect(service.configure("rc-key")).rejects.toThrow(NATIVE_REVENUECAT_UNAVAILABLE_PREFIX);
    await expect(service.getSnapshot()).rejects.toThrow("Purchases module missing in native binary");
    await expect(service.getCurrentPackages()).rejects.toThrow(NATIVE_REVENUECAT_UNAVAILABLE_PREFIX);
  });

  it("returns mapped current offering details with localized prices", async () => {
    mockRuntimeConfig();
    createPurchasesMock({
      getOfferings: jest.fn(async (): Promise<PurchasesOfferingsMock> => ({
        current: {
          identifier: "default",
          availablePackages: [
            { identifier: "postcast_premium_launch", product: { identifier: "postcast.premium.launch", priceString: "$7.00" } },
            { identifier: "postcast_credits_10", product: { identifier: "postcast.credits.10", priceString: "$3.99" } },
          ],
        },
      })),
    });
    const revenuecat = loadRevenueCatService();
    const service = new revenuecat.RevenueCatService();

    const currentOffering = await service.getCurrentOffering();

    expect(currentOffering.offeringIdentifier).toBe("default");
    expect(currentOffering.packages).toEqual([
      {
        revenueCatPackage: {
          identifier: "postcast_premium_launch",
          product: { identifier: "postcast.premium.launch", priceString: "$7.00" },
        },
        packageIdentifier: "postcast_premium_launch",
        productIdentifier: "postcast.premium.launch",
        localizedPrice: "$7.00",
      },
      {
        revenueCatPackage: {
          identifier: "postcast_credits_10",
          product: { identifier: "postcast.credits.10", priceString: "$3.99" },
        },
        packageIdentifier: "postcast_credits_10",
        productIdentifier: "postcast.credits.10",
        localizedPrice: "$3.99",
      },
    ]);
  });

  it("purchases selected package and returns customer info payload", async () => {
    mockRuntimeConfig();
    const purchasesMock = createPurchasesMock();
    const revenuecat = loadRevenueCatService();
    const service = new revenuecat.RevenueCatService();

    const result = await service.purchasePackage(packageToBuy);

    expect(purchasesMock.purchasePackage).toHaveBeenCalledWith(packageToBuy);
    expect(result.customerInfo).toEqual({
      entitlements: {
        active: {},
      },
    });
  });

  it("restores purchases through purchases sdk", async () => {
    mockRuntimeConfig();
    const purchasesMock = createPurchasesMock({
      restorePurchases: jest.fn(async (): Promise<CustomerInfoMock> => ({
        entitlements: {
          active: {
            pro_access: {},
          },
        },
      })),
    });
    const revenuecat = loadRevenueCatService();
    const service = new revenuecat.RevenueCatService();

    const restored = await service.restorePurchases();

    expect(purchasesMock.restorePurchases).toHaveBeenCalledTimes(1);
    expect(restored.entitlements.active).toHaveProperty("pro_access");
  });

  it("binds signed-in users and ignores blank user ids", async () => {
    mockRuntimeConfig();
    const purchasesMock = createPurchasesMock({
      logIn: jest.fn(async (): Promise<{ customerInfo: CustomerInfoMock; created: boolean }> => ({
        customerInfo: {
          entitlements: {
            active: {},
          },
        },
        created: true,
      })),
    });
    const revenuecat = loadRevenueCatService();
    const service = new revenuecat.RevenueCatService();

    const loginResult = await service.bindUser("  user-123  ");
    const blankResult = await service.bindUser("   ");

    expect(purchasesMock.logIn).toHaveBeenCalledWith("user-123");
    expect(loginResult).toEqual({
      customerInfo: {
        entitlements: {
          active: {},
        },
      },
      created: true,
    });
    expect(blankResult).toBeNull();
  });

  it("selects RevenueCat keys by platform and validates key presence", () => {
    mockRuntimeConfig({
      revenueCatAppleApiKey: " apple-key ",
      revenueCatGoogleApiKey: "   ",
    });

    const revenuecat = loadRevenueCatService();

    expect(revenuecat.getRevenueCatApiKey("ios")).toBe(" apple-key ");
    expect(revenuecat.getRevenueCatApiKey("android")).toBe("   ");
    expect(revenuecat.hasRevenueCatKey("ios")).toBe(true);
    expect(revenuecat.hasRevenueCatKey("android")).toBe(false);
  });

  it("handles platform key edge cases when only one platform key is present", () => {
    mockRuntimeConfig({
      revenueCatAppleApiKey: "",
      revenueCatGoogleApiKey: " google-key ",
    });
    const revenuecat = loadRevenueCatService();

    expect(revenuecat.getRevenueCatApiKey("ios")).toBe("");
    expect(revenuecat.getRevenueCatApiKey("android")).toBe(" google-key ");
    expect(revenuecat.hasRevenueCatKey("ios")).toBe(false);
    expect(revenuecat.hasRevenueCatKey("android")).toBe(true);
  });
});
