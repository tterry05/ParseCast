import { runtimeConfig } from "@/src/config/runtime";
import type { PlaybackVideoAdOutcome } from "@/src/types";

const WEB_ADS_UNAVAILABLE_REASON = "AdMob is unavailable on web.";
const DEV_TEST_BANNER_UNIT_ID = "ca-app-pub-3940256099942544/6300978111";
const DEV_TEST_INTERSTITIAL_UNIT_ID = "ca-app-pub-3940256099942544/1033173712";
const DEV_TEST_REWARDED_UNIT_ID = "ca-app-pub-3940256099942544/5224354917";
const FULL_BANNER_SIZE = "FULL_BANNER" as const;

export interface AdInitializationState {
  initialized: boolean;
  reason?: string;
}

export interface AdPlacementConfig {
  bannerUnitId: string;
  interstitialUnitId: string;
  rewardedUnitId: string;
  bannerSize: typeof FULL_BANNER_SIZE;
}

export interface RewardedAdEventTypes {
  adEventType: string;
  rewardedAdEventType: string;
}

export interface RewardedAdOutcome {
  completed: boolean;
  adNetwork: string;
  adUnitId: string;
  errorReason?: string;
}

export function hasAdMobAppId(): boolean {
  return false;
}

function getBannerUnitId(): string {
  return __DEV__ ? DEV_TEST_BANNER_UNIT_ID : runtimeConfig.admobAndroidBannerId || runtimeConfig.admobIosBannerId;
}

function getInterstitialUnitId(): string {
  return __DEV__ ? DEV_TEST_INTERSTITIAL_UNIT_ID : runtimeConfig.admobAndroidInterstitialId || runtimeConfig.admobIosInterstitialId;
}

function getRewardedUnitId(): string {
  return __DEV__ ? DEV_TEST_REWARDED_UNIT_ID : runtimeConfig.admobAndroidRewardedId || runtimeConfig.admobIosRewardedId;
}

export async function initializeAds(): Promise<AdInitializationState> {
  return { initialized: false, reason: WEB_ADS_UNAVAILABLE_REASON };
}

export function getAdPlacementConfig(): AdPlacementConfig {
  return {
    bannerUnitId: getBannerUnitId(),
    interstitialUnitId: getInterstitialUnitId(),
    rewardedUnitId: getRewardedUnitId(),
    bannerSize: FULL_BANNER_SIZE,
  };
}

export function createInterstitialAd(): never {
  throw new Error(WEB_ADS_UNAVAILABLE_REASON);
}

export function getRewardedAdEventTypes(): RewardedAdEventTypes {
  return {
    adEventType: "loaded",
    rewardedAdEventType: "earnedReward",
  };
}

export function createRewardedAd(): never {
  throw new Error(WEB_ADS_UNAVAILABLE_REASON);
}

export async function showPlaybackVideoAd(): Promise<PlaybackVideoAdOutcome> {
  return {
    completed: false,
    adNetwork: "admob",
    adUnitId: getInterstitialUnitId(),
    durationSeconds: 30,
    errorReason: WEB_ADS_UNAVAILABLE_REASON,
  };
}
