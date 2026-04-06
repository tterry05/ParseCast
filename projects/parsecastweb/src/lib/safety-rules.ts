import { createClient } from "@supabase/supabase-js";

const SAFETY_RULE_KEYS = ["nsfw_allowed", "minimum_text_length"] as const;
type SafetyRuleKey = (typeof SAFETY_RULE_KEYS)[number];

interface RemoteConfigRow {
  key: string;
  value: unknown;
  version: number | null;
  updated_at: string | null;
}

export interface SafetyRulesSnapshot {
  nsfwAllowed: boolean;
  minimumTextLength: number;
  nsfwAllowedVersion: number;
  minimumTextLengthVersion: number;
  updatedAt: string | null;
}

interface SafetyRulesUpdateInput {
  nsfwAllowed: boolean;
  minimumTextLength: number;
}

function resolveSupabaseUrl(): string {
  return (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim();
}

function resolveServiceRoleKey(): string {
  return (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
}

function parseBooleanConfigValue(value: unknown, fallback: boolean): boolean {
  if (typeof value === "boolean") {
    return value;
  }

  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (normalized === "true") {
      return true;
    }
    if (normalized === "false") {
      return false;
    }
  }

  return fallback;
}

function parseNonNegativeInteger(value: unknown, fallback: number): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.max(0, Math.round(value));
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

export function parseSafetyRulesRows(rows: readonly unknown[]): SafetyRulesSnapshot {
  let nsfwAllowed = false;
  let minimumTextLength = 0;
  let nsfwAllowedVersion = 0;
  let minimumTextLengthVersion = 0;
  let updatedAt: string | null = null;
  let latestUpdatedAtMs = Number.NEGATIVE_INFINITY;

  for (const candidate of rows) {
    if (!candidate || typeof candidate !== "object") {
      continue;
    }

    const row = candidate as Partial<RemoteConfigRow>;
    if (typeof row.key !== "string") {
      continue;
    }

    if (row.key === "nsfw_allowed") {
      nsfwAllowed = parseBooleanConfigValue(row.value, false);
      nsfwAllowedVersion = parseNonNegativeInteger(row.version, 0);
    } else if (row.key === "minimum_text_length") {
      minimumTextLength = parseNonNegativeInteger(row.value, 0);
      minimumTextLengthVersion = parseNonNegativeInteger(row.version, 0);
    } else {
      continue;
    }

    if (typeof row.updated_at === "string" && row.updated_at.trim().length > 0) {
      const updatedAtMs = Date.parse(row.updated_at);
      if (Number.isFinite(updatedAtMs) && updatedAtMs > latestUpdatedAtMs) {
        latestUpdatedAtMs = updatedAtMs;
        updatedAt = row.updated_at;
      }
    }
  }

  return {
    nsfwAllowed,
    minimumTextLength,
    nsfwAllowedVersion,
    minimumTextLengthVersion,
    updatedAt,
  };
}

function createSafetyRulesAdminClient() {
  const supabaseUrl = resolveSupabaseUrl();
  const serviceRoleKey = resolveServiceRoleKey();

  if (supabaseUrl.length === 0 || serviceRoleKey.length === 0) {
    throw new Error("Safety rules admin is not configured. Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

async function listSafetyRuleRows(): Promise<RemoteConfigRow[]> {
  const supabase = createSafetyRulesAdminClient();
  const { data, error } = await supabase
    .from("remote_config")
    .select("key, value, version, updated_at")
    .in("key", [...SAFETY_RULE_KEYS]);

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []) as RemoteConfigRow[];
}

async function loadCurrentVersions(): Promise<Record<SafetyRuleKey, number>> {
  const rows = await listSafetyRuleRows();
  const versions: Record<SafetyRuleKey, number> = {
    nsfw_allowed: 0,
    minimum_text_length: 0,
  };

  for (const row of rows) {
    if (row.key === "nsfw_allowed") {
      versions.nsfw_allowed = parseNonNegativeInteger(row.version, 0);
    } else if (row.key === "minimum_text_length") {
      versions.minimum_text_length = parseNonNegativeInteger(row.version, 0);
    }
  }

  return versions;
}

export async function getSafetyRulesSnapshot(): Promise<SafetyRulesSnapshot> {
  const rows = await listSafetyRuleRows();
  return parseSafetyRulesRows(rows);
}

export async function updateSafetyRules(input: SafetyRulesUpdateInput): Promise<SafetyRulesSnapshot> {
  const normalizedMinimumTextLength = Math.max(0, Math.round(input.minimumTextLength));
  const versions = await loadCurrentVersions();
  const nowIso = new Date().toISOString();
  const supabase = createSafetyRulesAdminClient();

  const { error } = await supabase.from("remote_config").upsert(
    [
      {
        key: "nsfw_allowed",
        value: input.nsfwAllowed,
        is_public: false,
        description: "Allow NSFW generation output when true.",
        version: versions.nsfw_allowed + 1,
        effective_at: nowIso,
      },
      {
        key: "minimum_text_length",
        value: normalizedMinimumTextLength,
        is_public: false,
        description: "Minimum transcript length required by safety policy checks.",
        version: versions.minimum_text_length + 1,
        effective_at: nowIso,
      },
    ],
    {
      onConflict: "key",
    }
  );

  if (error) {
    throw new Error(error.message);
  }

  return getSafetyRulesSnapshot();
}
