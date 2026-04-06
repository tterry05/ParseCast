import { supabase } from "@/src/services/supabase/client";

export * from "@/src/services/supabase/client";

function hasSessionAccessToken(session: unknown): boolean {
  if (!session || typeof session !== "object") {
    return false;
  }

  const accessToken = (session as { access_token?: unknown }).access_token;
  return typeof accessToken === "string" && accessToken.trim().length > 0;
}

export async function hasActiveSupabaseSession(): Promise<boolean> {
  const { data } = await supabase.auth.getSession();
  return hasSessionAccessToken(data.session);
}
