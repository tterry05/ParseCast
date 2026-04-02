import {
  ALLOWED_GEMINI_TEXT_MODELS,
  ALLOWED_GEMINI_TTS_MODELS,
  DEFAULT_GEMINI_TEXT_MODEL,
  DEFAULT_GEMINI_TTS_MODEL,
  resolveGeminiTextModel,
  resolveGeminiTtsModel,
} from "../../../../../supabase/functions/_shared/gemini-models";

describe("supabase/functions/_shared/gemini-models", () => {
  it("uses preview text model default when config is missing", () => {
    expect(resolveGeminiTextModel(undefined)).toEqual({
      configuredModel: null,
      resolvedModel: DEFAULT_GEMINI_TEXT_MODEL,
      aliasApplied: false,
    });
  });

  it("maps legacy text model ids to supported preview ids", () => {
    expect(resolveGeminiTextModel(" gemini-3.1-flash-lite ")).toEqual({
      configuredModel: "gemini-3.1-flash-lite",
      resolvedModel: "gemini-3.1-flash-lite-preview",
      aliasApplied: true,
    });
    expect(resolveGeminiTextModel("gemini 3 flash")).toEqual({
      configuredModel: "gemini 3 flash",
      resolvedModel: "gemini-3-flash-preview",
      aliasApplied: true,
    });
  });

  it("preserves supported non-aliased models", () => {
    expect(resolveGeminiTextModel("gemini-2.5-flash")).toEqual({
      configuredModel: "gemini-2.5-flash",
      resolvedModel: "gemini-2.5-flash",
      aliasApplied: false,
    });
    expect(resolveGeminiTtsModel(undefined)).toEqual({
      configuredModel: null,
      resolvedModel: DEFAULT_GEMINI_TTS_MODEL,
      aliasApplied: false,
    });
  });

  it("allowlists only supported models after alias resolution", () => {
    expect(ALLOWED_GEMINI_TEXT_MODELS.has("gemini-3.1-flash-lite-preview")).toBe(true);
    expect(ALLOWED_GEMINI_TEXT_MODELS.has("gemini-3-flash-preview")).toBe(true);
    expect(ALLOWED_GEMINI_TEXT_MODELS.has("gemini-3.1-flash-lite")).toBe(false);
    expect(ALLOWED_GEMINI_TTS_MODELS.has("gemini-2.5-flash-preview-tts")).toBe(true);
  });
});
