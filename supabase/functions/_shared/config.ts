import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

export interface RemoteConfigEntry {
  key: string;
  value: unknown;
  is_public: boolean;
  version: number;
  effective_at: string;
}

const configCache = new Map<string, { expiresAt: number; value: unknown }>();
const CACHE_TTL_MS = 30_000;

async function readConfigRow(serviceClient: SupabaseClient, key: string): Promise<RemoteConfigEntry | null> {
  const { data, error } = await serviceClient
    .from("remote_config")
    .select("key, value, is_public, version, effective_at")
    .eq("key", key)
    .limit(1)
    .maybeSingle<RemoteConfigEntry>();

  if (error || !data) {
    return null;
  }

  return data;
}

export async function getConfigValue<TValue>(
  serviceClient: SupabaseClient,
  key: string,
  fallback: TValue
): Promise<TValue> {
  const cached = configCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value as TValue;
  }

  const row = await readConfigRow(serviceClient, key);
  const nextValue = (row?.value as TValue | undefined) ?? fallback;
  configCache.set(key, {
    value: nextValue,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
  return nextValue;
}

export function clearConfigCache(): void {
  configCache.clear();
}
