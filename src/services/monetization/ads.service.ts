import { runtimeConfig } from "@/src/config/runtime";
import type { PlaybackVideoAdOutcome } from "@/src/types";

type GoogleMobileAdsModule = typeof import("react-native-google-mobile-ads");
type InterstitialAd = import("react-native-google-mobile-ads").InterstitialAd;
type RewardedAd = import("react-native-google-mobile-ads").RewardedAd;
type MobileAdsRewardedAdEventType = typeof import("react-native-google-mobile-ads").RewardedAdEventType;
type MobileAdsAdEventType = typeof import("react-native-google-mobile-ads").AdEventType;

const NATIVE_ADS_UNAVAILABLE_PREFIX = "RN Google Mobile Ads native module is unavailable in this app binary.";
const DEV_TEST_BANNER_UNIT_ID = "ca-app-pub-3940256099942544/6300978111";
const DEV_TEST_INTERSTITIAL_UNIT_ID = "ca-app-pub-3940256099942544/1033173712";
const DEV_TEST_REWARDED_UNIT_ID = "ca-app-pub-3940256099942544/5224354917";
const FULL_BANNER_SIZE = "FULL_BANNER" as const;

interface LoadedGoogleMobileAdsModule {
  module: GoogleMobileAdsModule | null;
  reason?: string;
}

function loadGoogleMobileAdsModule(): LoadedGoogleMobileAdsModule {
  try {
    return {
      module: require("react-native-google-mobile-ads") as GoogleMobileAdsModule,
    };
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown load error.";
    return {
      module: null,
      reason: `${NATIVE_ADS_UNAVAILABLE_PREFIX} ${detail}`,
    };
  }
}

export interface AdInitializationState {
  initialized: boolean;
  reason?: string;
}

export function hasAdMobAppId(): boolean {
  return runtimeConfig.admobAndroidAppId.length > 0 || runtimeConfig.admobIosAppId.length > 0;
}

function getBannerUnitId(): string {
  if (__DEV__) {
    return DEV_TEST_BANNER_UNIT_ID;
  }

  if (process.env.EXPO_OS === "ios") {
    return runtimeConfig.admobIosBannerId;
  }

  return runtimeConfig.admobAndroidBannerId;
}

function getInterstitialUnitId(): string {
  if (__DEV__) {
    return DEV_TEST_INTERSTITIAL_UNIT_ID;
  }

  if (process.env.EXPO_OS === "ios") {
    return runtimeConfig.admobIosInterstitialId;
  }

  return runtimeConfig.admobAndroidInterstitialId;
}

function getRewardedUnitId(): string {
  if (__DEV__) {
    return DEV_TEST_REWARDED_UNIT_ID;
  }

  if (process.env.EXPO_OS === "ios") {
    return runtimeConfig.admobIosRewardedId;
  }

  return runtimeConfig.admobAndroidRewardedId;
}

let adsInitialized = false;

export async function initializeAds(): Promise<AdInitializationState> {
  if (adsInitialized) {
    return { initialized: true };
  }

  const hasAppId = hasAdMobAppId();
  if (!hasAppId) {
    return { initialized: false, reason: "AdMob app IDs are missing." };
  }

  const loaded = loadGoogleMobileAdsModule();
  if (!loaded.module) {
    return {
      initialized: false,
      reason: loaded.reason ?? NATIVE_ADS_UNAVAILABLE_PREFIX,
    };
  }

  await loaded.module.default().initialize();
  adsInitialized = true;

  return { initialized: true };
}

export interface AdPlacementConfig {
  bannerUnitId: string;
  interstitialUnitId: string;
  rewardedUnitId: string;
  bannerSize: typeof FULL_BANNER_SIZE;
}

export function getAdPlacementConfig(): AdPlacementConfig {
  return {
    bannerUnitId: getBannerUnitId(),
    interstitialUnitId: getInterstitialUnitId(),
    rewardedUnitId: getRewardedUnitId(),
    bannerSize: FULL_BANNER_SIZE,
  };
}

export function createInterstitialAd(): InterstitialAd {
  const loaded = loadGoogleMobileAdsModule();
  if (!loaded.module) {
    throw new Error(loaded.reason ?? NATIVE_ADS_UNAVAILABLE_PREFIX);
  }

  return loaded.module.InterstitialAd.createForAdRequest(getInterstitialUnitId());
}

export interface RewardedAdEventTypes {
  adEventType: MobileAdsAdEventType;
  rewardedAdEventType: MobileAdsRewardedAdEventType;
}

export function getRewardedAdEventTypes(): RewardedAdEventTypes {
  const loaded = loadGoogleMobileAdsModule();
  if (!loaded.module) {
    throw new Error(loaded.reason ?? NATIVE_ADS_UNAVAILABLE_PREFIX);
  }

  return {
    adEventType: loaded.module.AdEventType,
    rewardedAdEventType: loaded.module.RewardedAdEventType,
  };
}

export function createRewardedAd(): RewardedAd {
  const loaded = loadGoogleMobileAdsModule();
  if (!loaded.module) {
    throw new Error(loaded.reason ?? NATIVE_ADS_UNAVAILABLE_PREFIX);
  }

  return loaded.module.RewardedAd.createForAdRequest(getRewardedUnitId());
}

export interface RewardedAdOutcome {
  completed: boolean;
  adNetwork: string;
  adUnitId: string;
  errorReason?: string;
}

const REWARDED_AD_TIMEOUT_MS = 60000;
const PLAYBACK_VIDEO_AD_TIMEOUT_MS = 60000;
const PLAYBACK_VIDEO_AD_DURATION_SECONDS = 30 as const;

export async function showPlaybackVideoAd(): Promise<PlaybackVideoAdOutcome> {
  const adUnitId = getInterstitialUnitId();

  let initialization: Awaited<ReturnType<typeof initializeAds>>;
  try {
    initialization = await initializeAds();
  } catch (error) {
    return {
      completed: false,
      adNetwork: "admob",
      adUnitId,
      durationSeconds: PLAYBACK_VIDEO_AD_DURATION_SECONDS,
      errorReason: error instanceof Error ? error.message : "AdMob initialization failed.",
    };
  }

  if (!initialization.initialized) {
    return {
      completed: false,
      adNetwork: "admob",
      adUnitId,
      durationSeconds: PLAYBACK_VIDEO_AD_DURATION_SECONDS,
      errorReason: initialization.reason ?? "AdMob initialization failed.",
    };
  }

  const loaded = loadGoogleMobileAdsModule();
  if (!loaded.module) {
    return {
      completed: false,
      adNetwork: "admob",
      adUnitId,
      durationSeconds: PLAYBACK_VIDEO_AD_DURATION_SECONDS,
      errorReason: loaded.reason ?? NATIVE_ADS_UNAVAILABLE_PREFIX,
    };
  }

  let interstitial: InterstitialAd;
  try {
    interstitial = loaded.module.InterstitialAd.createForAdRequest(adUnitId);
  } catch (error) {
    return {
      completed: false,
      adNetwork: "admob",
      adUnitId,
      durationSeconds: PLAYBACK_VIDEO_AD_DURATION_SECONDS,
      errorReason: error instanceof Error ? error.message : "Failed to create interstitial ad.",
    };
  }

  const adEventType = loaded.module.AdEventType;

  return await new Promise<PlaybackVideoAdOutcome>((resolve) => {
    let settled = false;
    let didOpen = false;

    const cleanupFns: Array<() => void> = [];
    const settle = (outcome: PlaybackVideoAdOutcome): void => {
      if (settled) {
        return;
      }

      settled = true;
      clearTimeout(timeoutId);
      for (const cleanup of cleanupFns) {
        cleanup();
      }
      resolve(outcome);
    };

    const timeoutId = setTimeout(() => {
      settle({
        completed: false,
        adNetwork: "admob",
        adUnitId,
        durationSeconds: PLAYBACK_VIDEO_AD_DURATION_SECONDS,
        errorReason: "Playback video ad timed out.",
      });
    }, PLAYBACK_VIDEO_AD_TIMEOUT_MS);

    cleanupFns.push(
      interstitial.addAdEventListener(adEventType.LOADED, () => {
        try {
          interstitial.show();
        } catch (error) {
          settle({
            completed: false,
            adNetwork: "admob",
            adUnitId,
            durationSeconds: PLAYBACK_VIDEO_AD_DURATION_SECONDS,
            errorReason: error instanceof Error ? error.message : "Failed to show playback video ad.",
          });
        }
      }),
      interstitial.addAdEventListener(adEventType.OPENED, () => {
        didOpen = true;
      }),
      interstitial.addAdEventListener(adEventType.ERROR, (error) => {
        settle({
          completed: false,
          adNetwork: "admob",
          adUnitId,
          durationSeconds: PLAYBACK_VIDEO_AD_DURATION_SECONDS,
          errorReason: error instanceof Error ? error.message : "Playback video ad failed.",
        });
      }),
      interstitial.addAdEventListener(adEventType.CLOSED, () => {
        settle({
          completed: didOpen,
          adNetwork: "admob",
          adUnitId,
          durationSeconds: PLAYBACK_VIDEO_AD_DURATION_SECONDS,
          ...(didOpen ? {} : { errorReason: "Playback video ad closed before playback started." }),
        });
      })
    );

    try {
      interstitial.load();
    } catch (error) {
      settle({
        completed: false,
        adNetwork: "admob",
        adUnitId,
        durationSeconds: PLAYBACK_VIDEO_AD_DURATION_SECONDS,
        errorReason: error instanceof Error ? error.message : "Failed to load playback video ad.",
      });
    }
  });
}

export async function showRewardedAd(): Promise<RewardedAdOutcome> {
  const rewarded = createRewardedAd();
  const eventTypes = getRewardedAdEventTypes();
  const adUnitId = getRewardedUnitId();

  return await new Promise<RewardedAdOutcome>((resolve) => {
    let settled = false;
    let loaded = false;

    const cleanupFns: Array<() => void> = [];
    const settle = (outcome: RewardedAdOutcome): void => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timeoutId);
      for (const cleanup of cleanupFns) {
        cleanup();
      }
      resolve(outcome);
    };

    const timeoutId = setTimeout(() => {
      settle({
        completed: false,
        adNetwork: "admob",
        adUnitId,
        errorReason: "Rewarded ad timed out.",
      });
    }, REWARDED_AD_TIMEOUT_MS);

    cleanupFns.push(
      rewarded.addAdEventListener(eventTypes.rewardedAdEventType.LOADED, () => {
        loaded = true;
        try {
          rewarded.show();
        } catch (error) {
          settle({
            completed: false,
            adNetwork: "admob",
            adUnitId,
            errorReason: error instanceof Error ? error.message : "Failed to show rewarded ad.",
          });
        }
      }),
      rewarded.addAdEventListener(eventTypes.rewardedAdEventType.EARNED_REWARD, () => {
        settle({
          completed: true,
          adNetwork: "admob",
          adUnitId,
        });
      }),
      rewarded.addAdEventListener(eventTypes.adEventType.ERROR, (error) => {
        settle({
          completed: false,
          adNetwork: "admob",
          adUnitId,
          errorReason: error instanceof Error ? error.message : "Rewarded ad failed.",
        });
      }),
      rewarded.addAdEventListener(eventTypes.adEventType.CLOSED, () => {
        if (!settled) {
          settle({
            completed: false,
            adNetwork: "admob",
            adUnitId,
            errorReason: loaded ? "Rewarded ad closed before reward." : "Rewarded ad closed.",
          });
        }
      })
    );

    try {
      rewarded.load();
    } catch (error) {
      settle({
        completed: false,
        adNetwork: "admob",
        adUnitId,
        errorReason: error instanceof Error ? error.message : "Failed to load rewarded ad.",
      });
    }
  });
}

