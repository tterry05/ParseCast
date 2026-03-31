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
  admobAndroidRewardedId: string;
  admobIosRewardedId: string;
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
  admobAndroidRewardedId: "android-rewarded-id",
  admobIosRewardedId: "ios-rewarded-id",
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

interface MockRewardedAd {
  addAdEventListener: jest.MockedFunction<
    (
      eventType: string,
      listener: (payload?: unknown) => void
    ) => () => void
  >;
  load: jest.MockedFunction<() => void>;
  show: jest.MockedFunction<() => void>;
  emit(eventType: string, payload?: unknown): void;
  activeListenerCount(): number;
}

interface RewardedAdsModuleMocks {
  createRewardedAdRequestMock: jest.MockedFunction<
    (unitId: string) => MockRewardedAd
  >;
  adEventType: { ERROR: string; CLOSED: string };
  rewardedAdEventType: { LOADED: string; EARNED_REWARD: string };
}

function createMockRewardedAd(): MockRewardedAd {
  const listeners = new Map<string, Set<(payload?: unknown) => void>>();

  const addAdEventListener = jest.fn(
    (
      eventType: string,
      listener: (payload?: unknown) => void
    ): (() => void) => {
      const listenersForEvent = listeners.get(eventType) ?? new Set();
      listenersForEvent.add(listener);
      listeners.set(eventType, listenersForEvent);

      return (): void => {
        listenersForEvent.delete(listener);
      };
    }
  );

  const load = jest.fn((): void => undefined);
  const show = jest.fn((): void => undefined);

  return {
    addAdEventListener,
    load,
    show,
    emit(eventType: string, payload?: unknown): void {
      const handlers = Array.from(listeners.get(eventType) ?? []);
      for (const handler of handlers) {
        handler(payload);
      }
    },
    activeListenerCount(): number {
      return Array.from(listeners.values()).reduce(
        (count, handlers) => count + handlers.size,
        0
      );
    },
  };
}

function mockGoogleMobileAdsWithRewarded(
  rewardedAd: MockRewardedAd
): RewardedAdsModuleMocks {
  const adEventType = {
    ERROR: "ERROR",
    CLOSED: "CLOSED",
  };
  const rewardedAdEventType = {
    LOADED: "LOADED",
    EARNED_REWARD: "EARNED_REWARD",
  };
  const createRewardedAdRequestMock = jest.fn(
    (unitId: string): MockRewardedAd => {
      if (unitId.length === 0) {
        throw new Error("unit id must be present");
      }

      return rewardedAd;
    }
  );

  jest.doMock("react-native-google-mobile-ads", () => ({
    __esModule: true,
    default: (): { initialize: () => Promise<void> } => ({
      initialize: jest.fn(async (): Promise<void> => undefined),
    }),
    InterstitialAd: {
      createForAdRequest: jest.fn((unitId: string): { unitId: string } => ({
        unitId,
      })),
    },
    RewardedAd: {
      createForAdRequest: createRewardedAdRequestMock,
    },
    AdEventType: adEventType,
    RewardedAdEventType: rewardedAdEventType,
  }));

  return {
    createRewardedAdRequestMock,
    adEventType,
    rewardedAdEventType,
  };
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
      admobIosRewardedId: "prod-ios-rewarded",
      admobAndroidBannerId: "prod-android-banner",
      admobAndroidInterstitialId: "prod-android-interstitial",
      admobAndroidRewardedId: "prod-android-rewarded",
    });

    const adsService = loadAdsService();
    expect(adsService.getAdPlacementConfig()).toEqual({
      bannerUnitId: "prod-ios-banner",
      interstitialUnitId: "prod-ios-interstitial",
      rewardedUnitId: "prod-ios-rewarded",
      bannerSize: "FULL_BANNER",
    });
  });

  it("uses configured production ad units outside development", () => {
    setDev(false);
    mockRuntimeConfig({
      admobIosBannerId: "prod-ios-banner",
      admobIosInterstitialId: "prod-ios-interstitial",
      admobIosRewardedId: "prod-ios-rewarded",
      admobAndroidBannerId: "prod-android-banner",
      admobAndroidInterstitialId: "prod-android-interstitial",
      admobAndroidRewardedId: "prod-android-rewarded",
    });

    const adsService = loadAdsService();
    const config = adsService.getAdPlacementConfig();

    expect(config.bannerSize).toBe("FULL_BANNER");
    expect(config.bannerUnitId).not.toBe(DEV_TEST_BANNER_UNIT_ID);
    expect(config.interstitialUnitId).not.toBe(DEV_TEST_INTERSTITIAL_UNIT_ID);
    expect(config.rewardedUnitId).not.toBe(DEV_TEST_REWARDED_UNIT_ID);
    expect(["prod-ios-banner", "prod-android-banner"]).toContain(config.bannerUnitId);
    expect(["prod-ios-interstitial", "prod-android-interstitial"]).toContain(config.interstitialUnitId);
    expect(["prod-ios-rewarded", "prod-android-rewarded"]).toContain(config.rewardedUnitId);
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

  it("returns rewarded ad event type constants from the ads module", () => {
    mockRuntimeConfig();
    const rewardedAd = createMockRewardedAd();
    const moduleMocks = mockGoogleMobileAdsWithRewarded(rewardedAd);
    const adsService = loadAdsService();

    const result = adsService.getRewardedAdEventTypes();

    expect(result).toEqual({
      adEventType: moduleMocks.adEventType,
      rewardedAdEventType: moduleMocks.rewardedAdEventType,
    });
  });

  it("throws when rewarded event types are requested but the ads module is unavailable", () => {
    mockRuntimeConfig();
    jest.doMock("react-native-google-mobile-ads", () => {
      throw new Error("Google Mobile Ads module load failed");
    });

    const adsService = loadAdsService();
    expect(() => adsService.getRewardedAdEventTypes()).toThrow(NATIVE_ADS_UNAVAILABLE_PREFIX);
  });

  it("creates a rewarded ad using the resolved rewarded unit id", () => {
    setDev(false);
    mockRuntimeConfig({
      admobAndroidRewardedId: "prod-rewarded-unit",
      admobIosRewardedId: "prod-rewarded-unit",
    });
    const rewardedAd = createMockRewardedAd();
    const moduleMocks = mockGoogleMobileAdsWithRewarded(rewardedAd);
    const adsService = loadAdsService();
    const expectedRewardedUnitId = adsService.getAdPlacementConfig().rewardedUnitId;

    const createdAd = adsService.createRewardedAd();

    expect(moduleMocks.createRewardedAdRequestMock).toHaveBeenCalledWith(expectedRewardedUnitId);
    expect(createdAd).toBe(rewardedAd);
  });

  it("throws when rewarded ad creation is requested but the ads module is unavailable", () => {
    mockRuntimeConfig();
    jest.doMock("react-native-google-mobile-ads", () => {
      throw new Error("Google Mobile Ads module load failed");
    });

    const adsService = loadAdsService();
    expect(() => adsService.createRewardedAd()).toThrow(NATIVE_ADS_UNAVAILABLE_PREFIX);
  });

  it("showRewardedAd resolves completed when reward is earned", async () => {
    setDev(false);
    mockRuntimeConfig({
      admobAndroidRewardedId: "prod-rewarded-unit",
      admobIosRewardedId: "prod-rewarded-unit",
    });
    const rewardedAd = createMockRewardedAd();
    const moduleMocks = mockGoogleMobileAdsWithRewarded(rewardedAd);
    const adsService = loadAdsService();
    const expectedRewardedUnitId = adsService.getAdPlacementConfig().rewardedUnitId;

    const outcomePromise = adsService.showRewardedAd();
    expect(rewardedAd.load).toHaveBeenCalledTimes(1);

    rewardedAd.emit(moduleMocks.rewardedAdEventType.LOADED);
    expect(rewardedAd.show).toHaveBeenCalledTimes(1);
    rewardedAd.emit(moduleMocks.rewardedAdEventType.EARNED_REWARD);

    await expect(outcomePromise).resolves.toEqual({
      completed: true,
      adNetwork: "admob",
      adUnitId: expectedRewardedUnitId,
    });
    expect(rewardedAd.activeListenerCount()).toBe(0);
  });

  it("showRewardedAd reports closed-before-reward outcomes", async () => {
    setDev(false);
    mockRuntimeConfig({
      admobAndroidRewardedId: "prod-rewarded-unit",
      admobIosRewardedId: "prod-rewarded-unit",
    });
    const rewardedAd = createMockRewardedAd();
    const moduleMocks = mockGoogleMobileAdsWithRewarded(rewardedAd);
    const adsService = loadAdsService();
    const expectedRewardedUnitId = adsService.getAdPlacementConfig().rewardedUnitId;

    const outcomePromise = adsService.showRewardedAd();
    rewardedAd.emit(moduleMocks.rewardedAdEventType.LOADED);
    rewardedAd.emit(moduleMocks.adEventType.CLOSED);

    await expect(outcomePromise).resolves.toEqual({
      completed: false,
      adNetwork: "admob",
      adUnitId: expectedRewardedUnitId,
      errorReason: "Rewarded ad closed before reward.",
    });
  });

  it("showRewardedAd reports ad error event failures", async () => {
    setDev(false);
    mockRuntimeConfig({
      admobAndroidRewardedId: "prod-rewarded-unit",
      admobIosRewardedId: "prod-rewarded-unit",
    });
    const rewardedAd = createMockRewardedAd();
    const moduleMocks = mockGoogleMobileAdsWithRewarded(rewardedAd);
    const adsService = loadAdsService();
    const expectedRewardedUnitId = adsService.getAdPlacementConfig().rewardedUnitId;

    const outcomePromise = adsService.showRewardedAd();
    rewardedAd.emit(moduleMocks.adEventType.ERROR, new Error("rewarded ad request failed"));

    await expect(outcomePromise).resolves.toEqual({
      completed: false,
      adNetwork: "admob",
      adUnitId: expectedRewardedUnitId,
      errorReason: "rewarded ad request failed",
    });
    expect(rewardedAd.show).not.toHaveBeenCalled();
  });

  it("showRewardedAd reports failures when rewarded load throws", async () => {
    setDev(false);
    mockRuntimeConfig({
      admobAndroidRewardedId: "prod-rewarded-unit",
      admobIosRewardedId: "prod-rewarded-unit",
    });
    const rewardedAd = createMockRewardedAd();
    rewardedAd.load.mockImplementation((): void => {
      throw new Error("load failed");
    });
    mockGoogleMobileAdsWithRewarded(rewardedAd);
    const adsService = loadAdsService();
    const expectedRewardedUnitId = adsService.getAdPlacementConfig().rewardedUnitId;

    await expect(adsService.showRewardedAd()).resolves.toEqual({
      completed: false,
      adNetwork: "admob",
      adUnitId: expectedRewardedUnitId,
      errorReason: "load failed",
    });
    expect(rewardedAd.show).not.toHaveBeenCalled();
    expect(rewardedAd.activeListenerCount()).toBe(0);
  });

  it("showRewardedAd reports failures when rewarded show throws", async () => {
    setDev(false);
    mockRuntimeConfig({
      admobAndroidRewardedId: "prod-rewarded-unit",
      admobIosRewardedId: "prod-rewarded-unit",
    });
    const rewardedAd = createMockRewardedAd();
    const moduleMocks = mockGoogleMobileAdsWithRewarded(rewardedAd);
    rewardedAd.show.mockImplementation((): void => {
      throw new Error("show failed");
    });
    const adsService = loadAdsService();
    const expectedRewardedUnitId = adsService.getAdPlacementConfig().rewardedUnitId;

    const outcomePromise = adsService.showRewardedAd();
    rewardedAd.emit(moduleMocks.rewardedAdEventType.LOADED);

    await expect(outcomePromise).resolves.toEqual({
      completed: false,
      adNetwork: "admob",
      adUnitId: expectedRewardedUnitId,
      errorReason: "show failed",
    });
  });

  it("showRewardedAd times out when no rewarded events arrive", async () => {
    jest.useFakeTimers();
    try {
      setDev(false);
      mockRuntimeConfig({
        admobAndroidRewardedId: "prod-rewarded-unit",
        admobIosRewardedId: "prod-rewarded-unit",
      });
      const rewardedAd = createMockRewardedAd();
      mockGoogleMobileAdsWithRewarded(rewardedAd);
      const adsService = loadAdsService();
      const expectedRewardedUnitId = adsService.getAdPlacementConfig().rewardedUnitId;

      const outcomePromise = adsService.showRewardedAd();
      await jest.advanceTimersByTimeAsync(60000);

      await expect(outcomePromise).resolves.toEqual({
        completed: false,
        adNetwork: "admob",
        adUnitId: expectedRewardedUnitId,
        errorReason: "Rewarded ad timed out.",
      });
      expect(rewardedAd.show).not.toHaveBeenCalled();
      expect(rewardedAd.activeListenerCount()).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  });
});

