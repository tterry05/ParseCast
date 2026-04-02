interface GeminiApiErrorPayload {
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

function parseGeminiApiError(responsePreview: string | null): GeminiApiErrorPayload["error"] | null {
  if (!responsePreview || responsePreview.trim().length === 0) {
    return null;
  }

  try {
    const parsed = JSON.parse(responsePreview) as GeminiApiErrorPayload;
    if (!parsed.error || typeof parsed.error !== "object") {
      return null;
    }
    return parsed.error;
  } catch {
    return null;
  }
}

export function formatGeminiHttpFailure(params: {
  phase: "transcript" | "tts";
  status: number;
  statusText: string;
  model: string;
  responsePreview: string | null;
}): string {
  if (params.status === 429) {
    return "upstream-gemini-timeout";
  }

  if (params.status >= 500) {
    return `Gemini upstream error (${params.status}).`;
  }

  const parsedError = parseGeminiApiError(params.responsePreview);
  const statusLabel = params.statusText || "unknown";
  const base = `Gemini ${params.phase} request failed (${params.status} ${statusLabel}).`;

  if (params.status === 404) {
    const diagnostic = parsedError?.message ?? "model endpoint not found";
    return `${base} Invalid or unavailable model '${params.model}' for generateContent endpoint. Upstream detail: ${diagnostic}`;
  }

  if (parsedError?.message && parsedError.message.trim().length > 0) {
    return `${base} Upstream detail: ${parsedError.message.trim()}`;
  }

  return base;
}
