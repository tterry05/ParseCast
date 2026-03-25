import { Platform } from "react-native";

import { runtimeConfig } from "@/src/config/runtime";

type GoogleMobileAdsModule = typeof import("react-native-google-mobile-ads");
type InterstitialAd = import("react-native-google-mobile-ads").InterstitialAd;

const NATIVE_ADS_UNAVAILABLE_PREFIX = "RN Google Mobile Ads native module is unavailable in this app binary.";
const DEV_TEST_BANNER_UNIT_ID = "ca-app-pub-3940256099942544/6300978111";
const DEV_TEST_INTERSTITIAL_UNIT_ID = "ca-app-pub-3940256099942544/1033173712";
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

  if (Platform.OS === "ios") {
    return runtimeConfig.admobIosBannerId;
  }

  return runtimeConfig.admobAndroidBannerId;
}

function getInterstitialUnitId(): string {
  if (__DEV__) {
    return DEV_TEST_INTERSTITIAL_UNIT_ID;
  }

  if (Platform.OS === "ios") {
    return runtimeConfig.admobIosInterstitialId;
  }

  return runtimeConfig.admobAndroidInterstitialId;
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
  bannerSize: typeof FULL_BANNER_SIZE;
}

export function getAdPlacementConfig(): AdPlacementConfig {
  return {
    bannerUnitId: getBannerUnitId(),
    interstitialUnitId: getInterstitialUnitId(),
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
