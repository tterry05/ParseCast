import mobileAds, { BannerAdSize, InterstitialAd, TestIds } from "react-native-google-mobile-ads";
import { Platform } from "react-native";

import { runtimeConfig } from "@/src/config/runtime";

export interface AdInitializationState {
  initialized: boolean;
  reason?: string;
}

export function hasAdMobAppId(): boolean {
  return runtimeConfig.admobAndroidAppId.length > 0 || runtimeConfig.admobIosAppId.length > 0;
}

function getBannerUnitId(): string {
  if (__DEV__) {
    return TestIds.BANNER;
  }

  if (Platform.OS === "ios") {
    return runtimeConfig.admobIosBannerId;
  }

  return runtimeConfig.admobAndroidBannerId;
}

function getInterstitialUnitId(): string {
  if (__DEV__) {
    return TestIds.INTERSTITIAL;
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

  await mobileAds().initialize();
  adsInitialized = true;

  return { initialized: true };
}

export interface AdPlacementConfig {
  bannerUnitId: string;
  interstitialUnitId: string;
  bannerSize: BannerAdSize;
}

export function getAdPlacementConfig(): AdPlacementConfig {
  return {
    bannerUnitId: getBannerUnitId(),
    interstitialUnitId: getInterstitialUnitId(),
    bannerSize: BannerAdSize.FULL_BANNER,
  };
}

export function createInterstitialAd(): InterstitialAd {
  return InterstitialAd.createForAdRequest(getInterstitialUnitId());
}
