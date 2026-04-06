import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { WEB_SUPABASE_ANON_KEY, WEB_SUPABASE_URL } from "./site";

let cachedClient: SupabaseClient | null = null;

export function getBrowserSupabaseClient(): SupabaseClient | null {
  if (WEB_SUPABASE_URL.length === 0 || WEB_SUPABASE_ANON_KEY.length === 0) {
    return null;
  }

  if (cachedClient) {
    return cachedClient;
  }

  cachedClient = createClient(WEB_SUPABASE_URL, WEB_SUPABASE_ANON_KEY, {
    auth: {
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: true,
    },
  });

  return cachedClient;
}
