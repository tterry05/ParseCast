export const SITE_DISPLAY_NAME = "ParseCast";
export const PUBLIC_SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://www.parsecast.app";
export const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? "support@parsecast.app";
export const APP_ADS_TXT_CONTENT =
  process.env.APP_ADS_TXT_CONTENT?.trim() ??
  "google.com, pub-0000000000000000, DIRECT, f08c47fec0942fa0";
export const WEB_SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
export const WEB_SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? "";
