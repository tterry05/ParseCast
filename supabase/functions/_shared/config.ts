import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

export interface RemoteConfigEntry {
  key: string;
  value: unknown;
  is_public: boolean;
  version: number;
  effective_at: string;
}

interface FeatureFlagEntry {
  key: string;
  enabled: boolean;
}

const configCache = new Map<string, { expiresAt: number; value: unknown }>();
const featureFlagCache = new Map<string, { expiresAt: number; value: boolean }>();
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

async function readFeatureFlagRow(serviceClient: SupabaseClient, key: string): Promise<FeatureFlagEntry | null> {
  const { data, error } = await serviceClient
    .from("feature_flags")
    .select("key, enabled")
    .eq("key", key)
    .limit(1)
    .maybeSingle<FeatureFlagEntry>();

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

export async function getFeatureFlagValue(
  serviceClient: SupabaseClient,
  key: string,
  fallback = false
): Promise<boolean> {
  const cached = featureFlagCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const row = await readFeatureFlagRow(serviceClient, key);
  const nextValue = typeof row?.enabled === "boolean" ? row.enabled : fallback;
  featureFlagCache.set(key, {
    value: nextValue,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });

  return nextValue;
}

export function clearConfigCache(): void {
  configCache.clear();
  featureFlagCache.clear();
}
