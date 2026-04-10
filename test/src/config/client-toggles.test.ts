import {
  CLIENT_CONFIG_KEYS,
  DEFAULT_CLIENT_CONFIG_TOGGLES,
  readClientConfigToggles,
  readClientConfigVoiceDefaults,
} from "@/src/config/client-toggles";

describe("client config toggles", () => {
  it("reads configured booleans and keeps defaults for invalid entries", () => {
    const configMap = new Map<string, unknown>([
      [CLIENT_CONFIG_KEYS.hotStoriesEnabled, false],
      [CLIENT_CONFIG_KEYS.accountTabEnabled, true],
      [CLIENT_CONFIG_KEYS.sessionDiagnosticsEnabled, "yes"],
      ["requested_voice_variant_generation_enabled", true],
      ["storage_probe_enabled", true],
      [CLIENT_CONFIG_KEYS.readOnlyModeEnabled, true],
      [CLIENT_CONFIG_KEYS.bannerMessage, "  Maintenance underway  "],
      [CLIENT_CONFIG_KEYS.bannerType, "WARNING"],
    ]);

    const toggles = readClientConfigToggles(configMap);

    expect(toggles.hotStoriesEnabled).toBe(false);
    expect(toggles.accountTabEnabled).toBe(true);
    expect(toggles.sessionDiagnosticsEnabled).toBe(DEFAULT_CLIENT_CONFIG_TOGGLES.sessionDiagnosticsEnabled);
    expect(toggles.readOnlyModeEnabled).toBe(true);
    expect(toggles.bannerMessage).toBe("Maintenance underway");
    expect(toggles.bannerType).toBe("warning");
    expect(toggles.adsEnabled).toBe(DEFAULT_CLIENT_CONFIG_TOGGLES.adsEnabled);
    expect(toggles).not.toHaveProperty("requestedVoiceVariantGenerationEnabled");
    expect(toggles).not.toHaveProperty("storageProbeEnabled");
  });

  it("does not expose removed server-only keys in client config helpers", () => {
    expect(CLIENT_CONFIG_KEYS).not.toHaveProperty("requestedVoiceVariantGenerationEnabled");
    expect(CLIENT_CONFIG_KEYS).not.toHaveProperty("storageProbeEnabled");
  });
});

describe("readClientConfigVoiceDefaults", () => {
  it("uses configured voice ids exactly when valid", () => {
    const defaults = readClientConfigVoiceDefaults(
      new Map<string, unknown>([[CLIENT_CONFIG_KEYS.defaultVoiceId, "Laomedeia"]])
    );

    expect(defaults).toEqual({
      defaultVoiceId: "Laomedeia",
      configuredDefaultVoiceIdRaw: "Laomedeia",
      usedFallback: false,
    });
  });

  it("normalizes lowercase configured voices to supported casing", () => {
    const defaults = readClientConfigVoiceDefaults(
      new Map<string, unknown>([[CLIENT_CONFIG_KEYS.defaultVoiceId, "  zephyr  "]])
    );

    expect(defaults).toEqual({
      defaultVoiceId: "Zephyr",
      configuredDefaultVoiceIdRaw: "zephyr",
      usedFallback: false,
    });
  });

  it("falls back to Puck when configured voice is missing or invalid", () => {
    const missingDefaults = readClientConfigVoiceDefaults(new Map<string, unknown>());
    const invalidDefaults = readClientConfigVoiceDefaults(
      new Map<string, unknown>([[CLIENT_CONFIG_KEYS.defaultVoiceId, "voice-does-not-exist"]])
    );

    expect(missingDefaults).toEqual({
      defaultVoiceId: "Puck",
      configuredDefaultVoiceIdRaw: null,
      usedFallback: true,
    });
    expect(invalidDefaults).toEqual({
      defaultVoiceId: "Puck",
      configuredDefaultVoiceIdRaw: "voice-does-not-exist",
      usedFallback: true,
    });
  });
});
