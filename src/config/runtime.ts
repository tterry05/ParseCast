export interface PublicRuntimeConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
  admobAndroidAppId: string;
  admobIosAppId: string;
  admobAndroidBannerId: string;
  admobIosBannerId: string;
  admobAndroidInterstitialId: string;
  admobIosInterstitialId: string;
  revenueCatAppleApiKey: string;
  revenueCatGoogleApiKey: string;
  voiceSamplePuckUrl: string;
  voiceSampleNovaUrl: string;
  voiceSampleSageUrl: string;
  voiceSampleAoedeUrl: string;
  voiceSampleCharonUrl: string;
  voiceSampleKoreUrl: string;
}

function readValue(key: string): string {
  const value = process.env[key];
  if (!value || value.trim().length === 0) {
    return "";
  }

  return value.trim();
}

export const runtimeConfig: PublicRuntimeConfig = {
  supabaseUrl: readValue("EXPO_PUBLIC_SUPABASE_URL"),
  supabaseAnonKey: readValue("EXPO_PUBLIC_SUPABASE_ANON_KEY"),
  admobAndroidAppId: readValue("EXPO_PUBLIC_ADMOB_ANDROID_APP_ID"),
  admobIosAppId: readValue("EXPO_PUBLIC_ADMOB_IOS_APP_ID"),
  admobAndroidBannerId: readValue("EXPO_PUBLIC_ADMOB_ANDROID_BANNER_ID"),
  admobIosBannerId: readValue("EXPO_PUBLIC_ADMOB_IOS_BANNER_ID"),
  admobAndroidInterstitialId: readValue("EXPO_PUBLIC_ADMOB_ANDROID_INTERSTITIAL_ID"),
  admobIosInterstitialId: readValue("EXPO_PUBLIC_ADMOB_IOS_INTERSTITIAL_ID"),
  revenueCatAppleApiKey: readValue("EXPO_PUBLIC_REVENUECAT_APPLE_KEY"),
  revenueCatGoogleApiKey: readValue("EXPO_PUBLIC_REVENUECAT_GOOGLE_KEY"),
  voiceSamplePuckUrl: readValue("EXPO_PUBLIC_VOICE_SAMPLE_PUCK_URL"),
  voiceSampleNovaUrl: readValue("EXPO_PUBLIC_VOICE_SAMPLE_NOVA_URL"),
  voiceSampleSageUrl: readValue("EXPO_PUBLIC_VOICE_SAMPLE_SAGE_URL"),
  voiceSampleAoedeUrl: readValue("EXPO_PUBLIC_VOICE_SAMPLE_AOEDE_URL"),
  voiceSampleCharonUrl: readValue("EXPO_PUBLIC_VOICE_SAMPLE_CHARON_URL"),
  voiceSampleKoreUrl: readValue("EXPO_PUBLIC_VOICE_SAMPLE_KORE_URL"),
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
