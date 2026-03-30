import { jest } from "@jest/globals";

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
  revenueCatAppleApiKey: string;
  revenueCatGoogleApiKey: string;
}

type AdsServiceModule = typeof import("@/src/services/monetization/ads.service");
type DevGlobal = typeof globalThis & { __DEV__?: boolean };

const DEV_TEST_BANNER_UNIT_ID = "ca-app-pub-3940256099942544/6300978111";
const DEV_TEST_INTERSTITIAL_UNIT_ID = "ca-app-pub-3940256099942544/1033173712";
const DEV_TEST_REWARDED_UNIT_ID = "ca-app-pub-3940256099942544/5224354917";
const NATIVE_ADS_UNAVAILABLE_PREFIX = "RN Google Mobile Ads native module is unavailable in this app binary.";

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
  revenueCatAppleApiKey: "apple-key",
  revenueCatGoogleApiKey: "google-key",
};

const originalExpoOs = process.env.EXPO_OS;
const originalDev = (globalThis as DevGlobal).__DEV__;

function setDev(value: boolean): void {
  Object.defineProperty(globalThis, "__DEV__", {
    value,
    configurable: true,
    writable: true,
  });
}

function restoreDev(): void {
  if (typeof originalDev === "undefined") {
    Reflect.deleteProperty(globalThis, "__DEV__");
    return;
  }

  Object.defineProperty(globalThis, "__DEV__", {
    value: originalDev,
    configurable: true,
    writable: true,
  });
}

function mockRuntimeConfig(overrides: Partial<RuntimeConfigMock> = {}): void {
  const runtimeConfig: RuntimeConfigMock = {
    ...baseRuntimeConfig,
    ...overrides,
  };

  jest.doMock("@/src/config/runtime", () => ({ runtimeConfig }));
}

function loadAdsService(): AdsServiceModule {
  return require("@/src/services/monetization/ads.service") as AdsServiceModule;
}

describe("ads.service", () => {
  beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    process.env.EXPO_OS = "android";
    setDev(false);
  });

  afterEach(() => {
    if (typeof originalExpoOs === "undefined") {
      Reflect.deleteProperty(process.env, "EXPO_OS");
    } else {
      process.env.EXPO_OS = originalExpoOs;
    }
    restoreDev();
  });

  it("checks app id presence and short-circuits initialization when app ids are missing", async () => {
    mockRuntimeConfig({
      admobAndroidAppId: "",
      admobIosAppId: "",
    });

    const initializeMock = jest.fn(async (): Promise<void> => undefined);
    jest.doMock("react-native-google-mobile-ads", () => ({
      __esModule: true,
      default: (): { initialize: () => Promise<void> } => ({
        initialize: initializeMock,
      }),
      InterstitialAd: {
        createForAdRequest: jest.fn((unitId: string): { unitId: string } => ({ unitId })),
      },
    }));

    const adsService = loadAdsService();
    expect(adsService.hasAdMobAppId()).toBe(false);

    const result = await adsService.initializeAds();
    expect(result).toEqual({
      initialized: false,
      reason: "AdMob app IDs are missing.",
    });
    expect(initializeMock).not.toHaveBeenCalled();
  });

  it("uses development test ad units in development mode", () => {
    setDev(true);
    process.env.EXPO_OS = "ios";
    mockRuntimeConfig({
      admobIosBannerId: "prod-ios-banner",
      admobIosInterstitialId: "prod-ios-interstitial",
      admobAndroidBannerId: "prod-android-banner",
      admobAndroidInterstitialId: "prod-android-interstitial",
    });

    const adsService = loadAdsService();
    expect(adsService.getAdPlacementConfig()).toEqual({
      bannerUnitId: DEV_TEST_BANNER_UNIT_ID,
      interstitialUnitId: DEV_TEST_INTERSTITIAL_UNIT_ID,
      rewardedUnitId: DEV_TEST_REWARDED_UNIT_ID,
      bannerSize: "FULL_BANNER",
    });
  });

  it("uses iOS production ad units outside development", () => {
    setDev(false);
    process.env.EXPO_OS = "ios";
    mockRuntimeConfig({
      admobIosBannerId: "prod-ios-banner",
      admobIosInterstitialId: "prod-ios-interstitial",
      admobAndroidBannerId: "prod-android-banner",
      admobAndroidInterstitialId: "prod-android-interstitial",
    });

    const adsService = loadAdsService();
    expect(adsService.getAdPlacementConfig()).toEqual({
      bannerUnitId: "prod-ios-banner",
      interstitialUnitId: "prod-ios-interstitial",
      rewardedUnitId: undefined,
      bannerSize: "FULL_BANNER",
    });
  });

  it("uses configured production ad units outside development", () => {
    setDev(false);
    mockRuntimeConfig({
      admobIosBannerId: "prod-ios-banner",
      admobIosInterstitialId: "prod-ios-interstitial",
      admobAndroidBannerId: "prod-android-banner",
      admobAndroidInterstitialId: "prod-android-interstitial",
    });

    const adsService = loadAdsService();
    const config = adsService.getAdPlacementConfig();

    expect(config.bannerSize).toBe("FULL_BANNER");
    expect(config.bannerUnitId).not.toBe(DEV_TEST_BANNER_UNIT_ID);
    expect(config.interstitialUnitId).not.toBe(DEV_TEST_INTERSTITIAL_UNIT_ID);
    expect(["prod-ios-banner", "prod-android-banner"]).toContain(config.bannerUnitId);
    expect(["prod-ios-interstitial", "prod-android-interstitial"]).toContain(config.interstitialUnitId);
  });

  it("initializes ads once and treats later calls as idempotent", async () => {
    mockRuntimeConfig({
      admobAndroidAppId: "android-live-app-id",
      admobIosAppId: "",
    });

    const initializeMock = jest.fn(async (): Promise<void> => undefined);
    jest.doMock("react-native-google-mobile-ads", () => ({
      __esModule: true,
      default: (): { initialize: () => Promise<void> } => ({
        initialize: initializeMock,
      }),
      InterstitialAd: {
        createForAdRequest: jest.fn((unitId: string): { unitId: string } => ({ unitId })),
      },
    }));

    const adsService = loadAdsService();
    const first = await adsService.initializeAds();
    const second = await adsService.initializeAds();

    expect(first).toEqual({ initialized: true });
    expect(second).toEqual({ initialized: true });
    expect(initializeMock).toHaveBeenCalledTimes(1);
  });

  it("returns a native-unavailable reason when the ads module cannot be loaded", async () => {
    mockRuntimeConfig({
      admobAndroidAppId: "android-live-app-id",
      admobIosAppId: "",
    });

    jest.doMock("react-native-google-mobile-ads", () => {
      throw new Error("Google Mobile Ads module load failed");
    });

    const adsService = loadAdsService();
    const result = await adsService.initializeAds();

    expect(result.initialized).toBe(false);
    expect(result.reason).toContain(NATIVE_ADS_UNAVAILABLE_PREFIX);
    expect(result.reason).toContain("Google Mobile Ads module load failed");
  });

  it("creates an interstitial ad using the resolved unit id", () => {
    setDev(false);
    process.env.EXPO_OS = "ios";
    mockRuntimeConfig({
      admobIosInterstitialId: "prod-ios-interstitial",
    });

    const createdAd = { kind: "interstitial-ad" };
    const createForAdRequestMock = jest.fn((unitId: string): { kind: string } => {
      if (unitId === "") {
        throw new Error("unit id must be present");
      }

      return createdAd;
    });

    jest.doMock("react-native-google-mobile-ads", () => ({
      __esModule: true,
      default: (): { initialize: () => Promise<void> } => ({
        initialize: jest.fn(async (): Promise<void> => undefined),
      }),
      InterstitialAd: {
        createForAdRequest: createForAdRequestMock,
      },
    }));

    const adsService = loadAdsService();
    const result = adsService.createInterstitialAd();

    expect(createForAdRequestMock).toHaveBeenCalledWith("prod-ios-interstitial");
    expect(result).toBe(createdAd);
  });

  it("throws when interstitial creation is requested but the ads module is unavailable", () => {
    mockRuntimeConfig({
      admobAndroidAppId: "android-live-app-id",
    });

    jest.doMock("react-native-google-mobile-ads", () => {
      throw new Error("Google Mobile Ads module load failed");
    });

    const adsService = loadAdsService();
    expect(() => adsService.createInterstitialAd()).toThrow(NATIVE_ADS_UNAVAILABLE_PREFIX);
  });
});

