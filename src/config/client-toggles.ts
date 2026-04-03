export const CLIENT_CONFIG_KEYS = {
  hotStoriesEnabled: "hot_stories_enabled",
  storyIntakeSearchEnabled: "story_intake_search_enabled",
  accountTabEnabled: "account_tab_enabled",
  sessionDiagnosticsEnabled: "session_diagnostics_enabled",
  requestedVoiceVariantGenerationEnabled: "requested_voice_variant_generation_enabled",
  storageProbeEnabled: "storage_probe_enabled",
  bannerMessage: "banner_message",
  bannerType: "banner_type",
} as const;

export interface ClientConfigToggles {
  hotStoriesEnabled: boolean;
  storyIntakeSearchEnabled: boolean;
  accountTabEnabled: boolean;
  sessionDiagnosticsEnabled: boolean;
  requestedVoiceVariantGenerationEnabled: boolean;
  storageProbeEnabled: boolean;
  bannerMessage: string | null;
  bannerType: "info" | "warning" | "error" | null;
}

export const DEFAULT_CLIENT_CONFIG_TOGGLES: ClientConfigToggles = {
  hotStoriesEnabled: true,
  storyIntakeSearchEnabled: true,
  accountTabEnabled: true,
  sessionDiagnosticsEnabled: false,
  requestedVoiceVariantGenerationEnabled: false,
  storageProbeEnabled: false,
  bannerMessage: null,
  bannerType: null,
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
    storyIntakeSearchEnabled: readBooleanConfig(
      configMap,
      CLIENT_CONFIG_KEYS.storyIntakeSearchEnabled,
      DEFAULT_CLIENT_CONFIG_TOGGLES.storyIntakeSearchEnabled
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
  };
}
