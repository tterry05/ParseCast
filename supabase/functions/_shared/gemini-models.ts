export const DEFAULT_GEMINI_TEXT_MODEL = "gemini-3.1-flash-lite-preview";
export const DEFAULT_GEMINI_TTS_MODEL = "gemini-2.5-flash-preview-tts";

export const LEGACY_GEMINI_TEXT_MODEL_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  "gemini-3.1-flash-lite": "gemini-3.1-flash-lite-preview",
  "gemini 3.1 flash lite": "gemini-3.1-flash-lite-preview",
  "gemini-3-flash": "gemini-3-flash-preview",
  "gemini 3 flash": "gemini-3-flash-preview",
});

const GEMINI_TEXT_MODELS = [
  DEFAULT_GEMINI_TEXT_MODEL,
  "gemini-3-flash-preview",
  "gemini-2.5-flash-lite",
  "gemini-2.5-flash",
] as const;

const GEMINI_TTS_MODELS = [DEFAULT_GEMINI_TTS_MODEL, "gemini-2.5-flash-tts"] as const;

export const ALLOWED_GEMINI_TEXT_MODELS: ReadonlySet<string> = new Set<string>(GEMINI_TEXT_MODELS);
export const ALLOWED_GEMINI_TTS_MODELS: ReadonlySet<string> = new Set<string>(GEMINI_TTS_MODELS);

export interface ResolvedGeminiModel {
  configuredModel: string | null;
  resolvedModel: string;
  aliasApplied: boolean;
}

function normalizeConfiguredModel(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }

  return trimmed.toLowerCase();
}

export function resolveGeminiTextModel(configuredValue: unknown): ResolvedGeminiModel {
  const configuredModel = normalizeConfiguredModel(configuredValue);
  if (!configuredModel) {
    return {
      configuredModel: null,
      resolvedModel: DEFAULT_GEMINI_TEXT_MODEL,
      aliasApplied: false,
    };
  }

  const aliasedModel = LEGACY_GEMINI_TEXT_MODEL_ALIASES[configuredModel] ?? configuredModel;
  return {
    configuredModel,
    resolvedModel: aliasedModel,
    aliasApplied: aliasedModel !== configuredModel,
  };
}

export function resolveGeminiTtsModel(configuredValue: unknown): ResolvedGeminiModel {
  const configuredModel = normalizeConfiguredModel(configuredValue);
  if (!configuredModel) {
    return {
      configuredModel: null,
      resolvedModel: DEFAULT_GEMINI_TTS_MODEL,
      aliasApplied: false,
    };
  }

  return {
    configuredModel,
    resolvedModel: configuredModel,
    aliasApplied: false,
  };
}
