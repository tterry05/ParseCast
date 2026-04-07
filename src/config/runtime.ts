export interface PublicRuntimeConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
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

export const runtimeConfig: PublicRuntimeConfig = {
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() ?? "",
  supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? "",
  admobAndroidAppId: process.env.EXPO_PUBLIC_ADMOB_ANDROID_APP_ID?.trim() ?? "",
  admobIosAppId: process.env.EXPO_PUBLIC_ADMOB_IOS_APP_ID?.trim() ?? "",
  admobAndroidBannerId: process.env.EXPO_PUBLIC_ADMOB_ANDROID_BANNER_ID?.trim() ?? "",
  admobIosBannerId: process.env.EXPO_PUBLIC_ADMOB_IOS_BANNER_ID?.trim() ?? "",
  admobAndroidInterstitialId: process.env.EXPO_PUBLIC_ADMOB_ANDROID_INTERSTITIAL_ID?.trim() ?? "",
  admobIosInterstitialId: process.env.EXPO_PUBLIC_ADMOB_IOS_INTERSTITIAL_ID?.trim() ?? "",
  // Note: .env key is EXPO_PUBLIC_ADMOB_ANDROID_REWARD_ID (no 'ed')
  admobAndroidRewardedId: process.env.EXPO_PUBLIC_ADMOB_ANDROID_REWARD_ID?.trim() ?? "",
  admobIosRewardedId: process.env.EXPO_PUBLIC_ADMOB_IOS_REWARD_ID?.trim() ?? "",
  revenueCatAppleApiKey: process.env.EXPO_PUBLIC_REVENUECAT_APPLE_KEY?.trim() ?? "",
  revenueCatGoogleApiKey: process.env.EXPO_PUBLIC_REVENUECAT_GOOGLE_KEY?.trim() ?? "",
};

export function hasSupabaseClientConfig(): boolean {
  return runtimeConfig.supabaseUrl.length > 0 && runtimeConfig.supabaseAnonKey.length > 0;
}

export function hasMonetizationConfig(): boolean {
  const hasAdmob = runtimeConfig.admobAndroidAppId.length > 0 || runtimeConfig.admobIosAppId.length > 0;
  const hasRevenueCat =
    runtimeConfig.revenueCatAppleApiKey.length > 0 || runtimeConfig.revenueCatGoogleApiKey.length > 0;

  return hasAdmob && hasRevenueCat;
}
