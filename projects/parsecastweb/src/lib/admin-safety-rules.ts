import { createClient } from "@supabase/supabase-js";

const NSFW_ALLOWED_KEY = "nsfw_allowed";
const MINIMUM_TEXT_LENGTH_KEY = "minimum_text_length";
const SAFETY_RULE_KEYS = [NSFW_ALLOWED_KEY, MINIMUM_TEXT_LENGTH_KEY] as const;

interface RemoteConfigRow {
  key: string;
  value: unknown;
  version: number;
  updated_at: string;
}

interface RemoteConfigVersionRow {
  version: number;
}

interface SaveSafetyRulesInput {
  nsfwAllowed: boolean;
  minimumTextLength: number;
}

export interface SafetyRulesSnapshot {
  nsfwAllowed: boolean;
  minimumTextLength: number;
  lastUpdatedAt: string | null;
}

function resolveSupabaseUrl(): string {
  return (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim();
}

function resolveServiceRoleKey(): string {
  return (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
}

function normalizeBoolean(value: unknown, fallback: boolean): boolean {
  if (typeof value === "boolean") {
    return value;
  }

  return fallback;
}

function normalizeNonNegativeInteger(value: unknown, fallback: number): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.max(0, Math.trunc(value));
  }

  if (typeof value === "string") {
    const parsed = Number.parseInt(value.trim(), 10);
    if (Number.isFinite(parsed)) {
      return Math.max(0, parsed);
    }
  }

  return fallback;
}

export function hasSafetyRulesAdminConfig(): boolean {
  return resolveSupabaseUrl().length > 0 && resolveServiceRoleKey().length > 0;
}

function createSafetyRulesAdminClient() {
  const supabaseUrl = resolveSupabaseUrl();
  const serviceRoleKey = resolveServiceRoleKey();

  if (supabaseUrl.length === 0 || serviceRoleKey.length === 0) {
    throw new Error("Safety rules dashboard is not configured. Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export async function readSafetyRulesSnapshot(): Promise<SafetyRulesSnapshot> {
  const supabase = createSafetyRulesAdminClient();
  const { data, error } = await supabase
    .from("remote_config")
    .select("key, value, version, updated_at")
    .in("key", SAFETY_RULE_KEYS)
    .returns<RemoteConfigRow[]>();

  if (error) {
    throw new Error(error.message);
  }

  let nsfwAllowed = false;
  let minimumTextLength = 0;
  let lastUpdatedAt: string | null = null;

  for (const row of data ?? []) {
    if (row.key === NSFW_ALLOWED_KEY) {
      nsfwAllowed = normalizeBoolean(row.value, false);
    }
    if (row.key === MINIMUM_TEXT_LENGTH_KEY) {
      minimumTextLength = normalizeNonNegativeInteger(row.value, 0);
    }

    if (!lastUpdatedAt || Date.parse(row.updated_at) > Date.parse(lastUpdatedAt)) {
      lastUpdatedAt = row.updated_at;
    }
  }

  return {
    nsfwAllowed,
    minimumTextLength,
    lastUpdatedAt,
  };
}

export async function saveSafetyRules(input: SaveSafetyRulesInput): Promise<void> {
  const supabase = createSafetyRulesAdminClient();
  const normalizedInput: SaveSafetyRulesInput = {
    nsfwAllowed: input.nsfwAllowed,
    minimumTextLength: normalizeNonNegativeInteger(input.minimumTextLength, 0),
  };

  const updates: ReadonlyArray<{ key: string; value: unknown; description: string }> = [
    {
      key: NSFW_ALLOWED_KEY,
      value: normalizedInput.nsfwAllowed,
      description: "Allows NSFW transcript generation when true.",
    },
    {
      key: MINIMUM_TEXT_LENGTH_KEY,
      value: normalizedInput.minimumTextLength,
      description: "Minimum transcript length required before generation.",
    },
  ];

  for (const update of updates) {
    const { data: currentRow, error: currentError } = await supabase
      .from("remote_config")
      .select("version")
      .eq("key", update.key)
      .limit(1)
      .maybeSingle<RemoteConfigVersionRow>();

    if (currentError) {
      throw new Error(currentError.message);
    }

    const { error } = await supabase.from("remote_config").upsert(
      {
        key: update.key,
        value: update.value,
        is_public: false,
        description: update.description,
        changed_by: null,
        version: (currentRow?.version ?? 0) + 1,
        effective_at: new Date().toISOString(),
      },
      {
        onConflict: "key",
      }
    );

    if (error) {
      throw new Error(error.message);
    }
  }
}
