/**
 * Admin Dashboard module for ParseCastWeb
 * Handles parsing, validation, and transformation of admin configuration data
 */

/**
 * Valid voice names available in the system
 */
const VALID_VOICES = [
  "Iapetus",
  "Kore",
  "Puck",
  "Umbriel",
] as const;

/**
 * Valid banner type values
 */
const VALID_BANNER_TYPES = ["warning", "error", "info"] as const;

/**
 * Valid cache precedence mode values
 */
const VALID_CACHE_PRECEDENCE_MODES = [
  "match_requested_voice",
  "return_cached_any_voice",
] as const;

/**
 * Remote config entry from admin dashboard (snake_case from DB)
 */
interface RemoteConfigEntry {
  key: string;
  value: any;
  description: string | null;
  is_public: boolean;
  version: number;
  updated_at: string;
  effective_at: string;
  changed_by: string | null;
}

/**
 * Audit log entry from admin dashboard
 */
interface AuditLogEntry {
  id: string;
  actor_user_id: string;
  action: string;
  target: string;
  details: Record<string, any>;
  created_at: string;
}

/**
 * Lockdown status from admin dashboard
 */
interface LockdownStatus {
  id: number;
  is_enabled: boolean;
  reason: string | null;
  updated_at: string;
  updated_by: string | null;
}

/**
 * Raw admin dashboard snapshot from API
 */
interface RawAdminDashboardSnapshot {
  fetchedAt: string;
  remoteConfig: any[];
  auditLog: any[];
  lockdown: any;
}

/**
 * Parsed config entry (camelCase for UI)
 */
export interface ParsedConfigEntry {
  key: string;
  value: any;
  description: string | null;
  isPublic: boolean;
  version: number;
  updatedAt: string;
  effectiveAt: string;
  changedBy: string | null;
}

/**
 * Parsed admin dashboard snapshot
 */
export interface ParsedAdminDashboardSnapshot {
  fetchedAt: string;
  configEntries: ParsedConfigEntry[];
  auditLog: AuditLogEntry[];
  lockdown: LockdownStatus;
}

/**
 * Config value map for efficient lookups
 */
export type ConfigMap = Map<string, ParsedConfigEntry>;

/**
 * Parses a raw remote config entry and converts from snake_case to camelCase
 * @param entry - Raw config entry from DB
 * @returns Parsed config entry or null if invalid
 */
function parseConfigEntry(entry: any): ParsedConfigEntry | null {
  if (
    !entry ||
    typeof entry !== "object" ||
    !entry.key ||
    typeof entry.key !== "string"
  ) {
    return null;
  }

  return {
    key: entry.key,
    value: entry.value,
    description: entry.description ?? null,
    isPublic: entry.is_public ?? false,
    version: entry.version ?? 0,
    updatedAt: entry.updated_at ?? "",
    effectiveAt: entry.effective_at ?? "",
    changedBy: entry.changed_by ?? null,
  };
}

/**
 * Parses admin dashboard snapshot from raw API response
 * @param snapshot - Raw snapshot from API
 * @returns Parsed snapshot or null if invalid
 */
export function parseAdminDashboardSnapshot(
  snapshot: RawAdminDashboardSnapshot
): ParsedAdminDashboardSnapshot | null {
  // Validate basic structure
  if (!snapshot || typeof snapshot !== "object") {
    return null;
  }

  // Parse config entries
  const configEntries: ParsedConfigEntry[] = [];
  if (Array.isArray(snapshot.remoteConfig)) {
    for (const entry of snapshot.remoteConfig) {
      const parsed = parseConfigEntry(entry);
      if (parsed === null) {
        return null; // Invalid entry invalidates entire snapshot
      }
      configEntries.push(parsed);
    }
  }

  // Parse audit log
  const auditLog: AuditLogEntry[] = Array.isArray(snapshot.auditLog)
    ? snapshot.auditLog
    : [];

  // Parse lockdown status
  if (!snapshot.lockdown || typeof snapshot.lockdown !== "object") {
    return null;
  }

  const lockdown: LockdownStatus = {
    id: snapshot.lockdown.id ?? 0,
    is_enabled: snapshot.lockdown.is_enabled ?? false,
    reason: snapshot.lockdown.reason ?? null,
    updated_at: snapshot.lockdown.updated_at ?? "",
    updated_by: snapshot.lockdown.updated_by ?? null,
  };

  return {
    fetchedAt: snapshot.fetchedAt ?? "",
    configEntries,
    auditLog,
    lockdown,
  };
}

/**
 * Creates a config map from an array of config entries for efficient lookups
 * @param entries - Array of parsed config entries
 * @returns Map of key -> config entry
 */
export function createConfigMap(entries: ParsedConfigEntry[]): ConfigMap {
  const map = new Map<string, ParsedConfigEntry>();
  for (const entry of entries) {
    map.set(entry.key, entry);
  }
  return map;
}

/**
 * Reads a boolean value from config map with fallback
 * @param map - Config map
 * @param key - Config key
 * @param fallback - Default value if not found or invalid
 * @returns Boolean value
 */
export function readConfigBoolean(
  map: ConfigMap,
  key: string,
  fallback: boolean
): boolean {
  const entry = map.get(key);
  if (!entry) return fallback;
  if (typeof entry.value === "boolean") return entry.value;
  return fallback;
}

/**
 * Reads a number value from config map with fallback
 * @param map - Config map
 * @param key - Config key
 * @param fallback - Default value if not found or invalid
 * @returns Number value
 */
export function readConfigNumber(
  map: ConfigMap,
  key: string,
  fallback: number
): number {
  const entry = map.get(key);
  if (!entry) return fallback;
  const num = Number(entry.value);
  return !isNaN(num) ? num : fallback;
}

/**
 * Reads a string value from config map with fallback
 * @param map - Config map
 * @param key - Config key
 * @param fallback - Default value if not found or invalid
 * @returns String value
 */
export function readConfigString(
  map: ConfigMap,
  key: string,
  fallback: string
): string {
  const entry = map.get(key);
  if (!entry) return fallback;
  if (typeof entry.value === "string") return entry.value;
  return fallback;
}

/**
 * Reads and validates a voice allowlist from config
 * @param map - Config map
 * @param key - Config key for the voice allowlist
 * @returns Array of valid voices
 */
export function readConfigVoiceAllowlist(
  map: ConfigMap,
  key: string
): string[] {
  const entry = map.get(key);
  if (!entry) return [];

  if (!Array.isArray(entry.value)) return [];

  const allowlist: string[] = [];
  for (const voice of entry.value) {
    if (typeof voice === "string" && isValidVoice(voice)) {
      allowlist.push(voice);
    }
  }
  return allowlist;
}

/**
 * Checks if a voice name is valid
 * @param voice - Voice name to check
 * @returns True if voice is in the valid voices list
 */
function isValidVoice(voice: string): boolean {
  return (VALID_VOICES as readonly string[]).includes(voice);
}

/**
 * Parses and validates voice list input (comma-separated string)
 * @param input - Comma-separated voice names
 * @returns Array of valid voices (duplicates removed)
 */
export function parseVoiceListInput(input: string): string[] {
  const voices = input
    .split(",")
    .map((v) => v.trim())
    .filter((v) => isValidVoice(v));

  // Remove duplicates while preserving order
  return Array.from(new Set(voices));
}

/**
 * Formats voice list for display
 * @param voices - Array of voice names
 * @returns Comma-separated voice names
 */
export function formatVoiceList(voices: string[]): string {
  return voices.join(", ");
}

/**
 * Derives the list of free voices (voices not in the allowlist)
 * @param premiumVoices - Array of premium voice names
 * @returns Array of free voice names
 */
export function deriveFreeVoiceList(premiumVoices: string[]): string[] {
  const premiumSet = new Set(premiumVoices);
  return (VALID_VOICES as readonly string[]).filter(
    (v) => !premiumSet.has(v)
  );
}

/**
 * Normalizes a banner type value
 * @param value - Banner type value to normalize
 * @param fallback - Default value if invalid
 * @returns Valid banner type or fallback
 */
export function normalizeBannerType(
  value: string | undefined,
  fallback: string = "warning"
): string {
  if (!value || typeof value !== "string") return fallback;
  if ((VALID_BANNER_TYPES as readonly string[]).includes(value)) return value;
  return fallback;
}

/**
 * Normalizes a cache precedence mode value
 * @param value - Mode value to normalize
 * @returns Valid mode or default
 */
export function normalizeCachePrecedenceMode(
  value: string | undefined
): string {
  if (!value || typeof value !== "string") return "return_cached_any_voice";
  if (
    (VALID_CACHE_PRECEDENCE_MODES as readonly string[]).includes(value)
  ) {
    return value;
  }
  return "return_cached_any_voice";
}
