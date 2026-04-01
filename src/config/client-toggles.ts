export const CLIENT_CONFIG_KEYS = {
  hotStoriesEnabled: "hot_stories_enabled",
  storyIntakeSearchEnabled: "story_intake_search_enabled",
  accountTabEnabled: "account_tab_enabled",
  sessionDiagnosticsEnabled: "session_diagnostics_enabled",
  requestedVoiceVariantGenerationEnabled: "requested_voice_variant_generation_enabled",
  storageProbeEnabled: "storage_probe_enabled",
} as const;

export interface ClientConfigToggles {
  hotStoriesEnabled: boolean;
  storyIntakeSearchEnabled: boolean;
  accountTabEnabled: boolean;
  sessionDiagnosticsEnabled: boolean;
  requestedVoiceVariantGenerationEnabled: boolean;
  storageProbeEnabled: boolean;
}

export const DEFAULT_CLIENT_CONFIG_TOGGLES: ClientConfigToggles = {
  hotStoriesEnabled: true,
  storyIntakeSearchEnabled: true,
  accountTabEnabled: true,
  sessionDiagnosticsEnabled: false,
  requestedVoiceVariantGenerationEnabled: false,
  storageProbeEnabled: false,
};

function readBooleanConfig(
  configMap: ReadonlyMap<string, unknown>,
  key: string,
  fallbackValue: boolean
): boolean {
  const value = configMap.get(key);
  return typeof value === "boolean" ? value : fallbackValue;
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
  };
}
