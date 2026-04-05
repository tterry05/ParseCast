export const CLIENT_CONFIG_KEYS = {
  hotStoriesEnabled: "hot_stories_enabled",
  accountTabEnabled: "account_tab_enabled",
  sessionDiagnosticsEnabled: "session_diagnostics_enabled",
  requestedVoiceVariantGenerationEnabled: "requested_voice_variant_generation_enabled",
  storageProbeEnabled: "storage_probe_enabled",
  bannerMessage: "banner_message",
  bannerType: "banner_type",
  readOnlyModeEnabled: "read_only_mode_enabled",
  adsEnabled: "ads_enabled",
} as const;

export interface ClientConfigToggles {
  hotStoriesEnabled: boolean;
  accountTabEnabled: boolean;
  sessionDiagnosticsEnabled: boolean;
  requestedVoiceVariantGenerationEnabled: boolean;
  storageProbeEnabled: boolean;
  bannerMessage: string | null;
  bannerType: "info" | "warning" | "error" | null;
  readOnlyModeEnabled: boolean;
  adsEnabled: boolean;
}

export const DEFAULT_CLIENT_CONFIG_TOGGLES: ClientConfigToggles = {
  hotStoriesEnabled: true,
  accountTabEnabled: true,
  sessionDiagnosticsEnabled: false,
  requestedVoiceVariantGenerationEnabled: false,
  storageProbeEnabled: false,
  bannerMessage: null,
  bannerType: null,
  readOnlyModeEnabled: false,
  adsEnabled: true,
};

function readBooleanConfig(
  configMap: ReadonlyMap<string, unknown>,
  key: string,
  fallbackValue: boolean
): boolean {
  const value = configMap.get(key);
  return typeof value === "boolean" ? value : fallbackValue;
}

function readStringConfig(
  configMap: ReadonlyMap<string, unknown>,
  key: string,
  fallbackValue: string | null
): string | null {
  const value = configMap.get(key);
  if (typeof value === "string" && value.trim().length > 0) {
    return value.trim();
  }
  return fallbackValue;
}

function readBannerType(value: unknown): "info" | "warning" | "error" | null {
  if (typeof value === "string") {
    const lower = value.toLowerCase();
    if (lower === "info" || lower === "warning" || lower === "error") {
      return lower as "info" | "warning" | "error";
    }
  }
  return null;
}

export function readClientConfigToggles(configMap: ReadonlyMap<string, unknown>): ClientConfigToggles {
  return {
    hotStoriesEnabled: readBooleanConfig(
      configMap,
      CLIENT_CONFIG_KEYS.hotStoriesEnabled,
      DEFAULT_CLIENT_CONFIG_TOGGLES.hotStoriesEnabled
    ),
    accountTabEnabled: readBooleanConfig(
      configMap,
      CLIENT_CONFIG_KEYS.accountTabEnabled,
      DEFAULT_CLIENT_CONFIG_TOGGLES.accountTabEnabled
    ),
    sessionDiagnosticsEnabled: readBooleanConfig(
      configMap,
      CLIENT_CONFIG_KEYS.sessionDiagnosticsEnabled,
      DEFAULT_CLIENT_CONFIG_TOGGLES.sessionDiagnosticsEnabled
    ),
    requestedVoiceVariantGenerationEnabled: readBooleanConfig(
      configMap,
      CLIENT_CONFIG_KEYS.requestedVoiceVariantGenerationEnabled,
      DEFAULT_CLIENT_CONFIG_TOGGLES.requestedVoiceVariantGenerationEnabled
    ),
    storageProbeEnabled: readBooleanConfig(
      configMap,
      CLIENT_CONFIG_KEYS.storageProbeEnabled,
      DEFAULT_CLIENT_CONFIG_TOGGLES.storageProbeEnabled
    ),
    bannerMessage: readStringConfig(
      configMap,
      CLIENT_CONFIG_KEYS.bannerMessage,
      DEFAULT_CLIENT_CONFIG_TOGGLES.bannerMessage
    ),
    bannerType: readBannerType(configMap.get(CLIENT_CONFIG_KEYS.bannerType)),
    readOnlyModeEnabled: readBooleanConfig(
      configMap,
      CLIENT_CONFIG_KEYS.readOnlyModeEnabled,
      DEFAULT_CLIENT_CONFIG_TOGGLES.readOnlyModeEnabled
    ),
    adsEnabled: readBooleanConfig(
      configMap,
      CLIENT_CONFIG_KEYS.adsEnabled,
      DEFAULT_CLIENT_CONFIG_TOGGLES.adsEnabled
    ),
  };
}
