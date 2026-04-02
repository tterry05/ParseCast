import { formatGeminiHttpFailure } from "../../../../../supabase/functions/_shared/gemini-http";

describe("supabase/functions/_shared/gemini-http", () => {
  it("returns timeout sentinel for upstream 429 responses", () => {
    expect(
      formatGeminiHttpFailure({
        phase: "transcript",
        status: 429,
        statusText: "Too Many Requests",
        model: "gemini-3.1-flash-lite-preview",
        responsePreview: null,
      })
    ).toBe("upstream-gemini-timeout");
  });

  it("returns actionable model diagnostic for 404 responses", () => {
    expect(
      formatGeminiHttpFailure({
        phase: "transcript",
        status: 404,
        statusText: "Not Found",
        model: "gemini-3.1-flash-lite",
        responsePreview: JSON.stringify({
          error: {
            message: "models/gemini-3.1-flash-lite is not found for API version v1beta.",
          },
        }),
      })
    ).toContain("Invalid or unavailable model 'gemini-3.1-flash-lite'");
  });

  it("includes upstream error detail for non-404 client failures", () => {
    expect(
      formatGeminiHttpFailure({
        phase: "tts",
        status: 400,
        statusText: "Bad Request",
        model: "gemini-2.5-flash-preview-tts",
        responsePreview: JSON.stringify({
          error: {
            message: "Invalid generation_config",
          },
        }),
      })
    ).toContain("Upstream detail: Invalid generation_config");
  });
});
