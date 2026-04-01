import "react-native-url-polyfill/auto";

import { createClient } from "@supabase/supabase-js";

import { runtimeConfig } from "@/src/config/runtime";

function requireSupabaseClientConfig(): { supabaseUrl: string; supabaseAnonKey: string } {
  const missingEnvKeys: string[] = [];

  if (runtimeConfig.supabaseUrl.length === 0) {
    missingEnvKeys.push("EXPO_PUBLIC_SUPABASE_URL");
  }

  if (runtimeConfig.supabaseAnonKey.length === 0) {
    missingEnvKeys.push("EXPO_PUBLIC_SUPABASE_ANON_KEY");
  }

  if (missingEnvKeys.length > 0) {
    throw new Error(
      `Supabase client is not configured. Missing environment variable${missingEnvKeys.length === 1 ? "" : "s"}: ${missingEnvKeys.join(", ")}.`
    );
  }

  return {
    supabaseUrl: runtimeConfig.supabaseUrl,
    supabaseAnonKey: runtimeConfig.supabaseAnonKey,
  };
}

const { supabaseUrl, supabaseAnonKey } = requireSupabaseClientConfig();

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
