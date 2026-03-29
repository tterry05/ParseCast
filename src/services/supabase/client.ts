import "react-native-url-polyfill/auto";

import { createClient } from "@supabase/supabase-js";

import { hasSupabaseClientConfig, runtimeConfig } from "@/src/config/runtime";

const FALLBACK_SUPABASE_URL = "https://placeholder.supabase.co";
const FALLBACK_SUPABASE_ANON_KEY = "placeholder-anon-key";

const configuredSupabaseClient = hasSupabaseClientConfig();
const resolvedSupabaseUrl = configuredSupabaseClient ? runtimeConfig.supabaseUrl : FALLBACK_SUPABASE_URL;
const resolvedSupabaseAnonKey = configuredSupabaseClient ? runtimeConfig.supabaseAnonKey : FALLBACK_SUPABASE_ANON_KEY;

export const supabase = createClient(resolvedSupabaseUrl, resolvedSupabaseAnonKey, {
  auth: {
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
