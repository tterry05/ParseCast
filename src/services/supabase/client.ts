import "react-native-url-polyfill/auto";

import { createClient } from "@supabase/supabase-js";

import { runtimeConfig } from "@/src/config/runtime";

export const supabase = createClient(runtimeConfig.supabaseUrl, runtimeConfig.supabaseAnonKey, {
  auth: {
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
