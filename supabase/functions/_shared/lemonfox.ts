import { elapsedMs, errorToLog, sanitizeUrl, type RequestLogger } from "./log.ts";

const RESPONSE_PREVIEW_LIMIT = 800;

// Lemonfox TTS supported voice IDs
const LEMONFOX_VOICE_IDS = ["Heart", "Aoede", "Nova", "River", "Echo", "Liam", "Adam"] as const;
type LemonfoxVoiceId = (typeof LEMONFOX_VOICE_IDS)[number];
const LEMONFOX_VOICE_ID_SET = new Set<string>(LEMONFOX_VOICE_IDS);
const DEFAULT_LEMONFOX_VOICE: LemonfoxVoiceId = "Heart";
const SECONDARY_LEMONFOX_VOICE: LemonfoxVoiceId = "Echo";
const TERTIARY_LEMONFOX_VOICE: LemonfoxVoiceId = "Adam";

const UPSTREAM_DIAGNOSTIC_HEADERS = [
  "retry-after",
  "x-ratelimit-limit",
  "x-ratelimit-remaining",
  "x-ratelimit-reset",
  "x-request-id",
  "cf-ray",
  "server",
  "content-type",
] as const;

export interface LemonfoxAudioPayload {
  mimeType: string;
  bytes: Uint8Array;
}

export interface LemonfoxTtsRequest {
  input: string;
  voice: string;
  response_format: "mp3";
}

export class LemonfoxApiError extends Error {
  readonly statusCode: number;
  readonly responsePreview: string | null;
  readonly diagnosticHeaders: Record<string, string>;

  constructor(params: {
    message: string;
    statusCode: number;
    responsePreview: string | null;
    diagnosticHeaders: Record<string, string>;
  }) {
    super(params.message);
    this.name = "LemonfoxApiError";
    this.statusCode = params.statusCode;
    this.responsePreview = params.responsePreview;
    this.diagnosticHeaders = params.diagnosticHeaders;
  }
}

function normalizeVoiceId(value: string | null | undefined): LemonfoxVoiceId | null {
  if (!value) {
    return null;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  return LEMONFOX_VOICE_ID_SET.has(trimmed) ? (trimmed as LemonfoxVoiceId) : null;
}

export function resolveLemonfoxVoiceId(requestedVoiceId: string | null | undefined): LemonfoxVoiceId {
  const normalized = normalizeVoiceId(requestedVoiceId);
  if (normalized) {
    return normalized;
  }
  return DEFAULT_LEMONFOX_VOICE;
}

export function validateLemonfoxVoiceId(voiceId: string | null | undefined): boolean {
  return normalizeVoiceId(voiceId) !== null;
}

export function getDefaultLemonfoxVoice(): LemonfoxVoiceId {
  return DEFAULT_LEMONFOX_VOICE;
}

export function getSecondaryLemonfoxVoice(): LemonfoxVoiceId {
  return SECONDARY_LEMONFOX_VOICE;
}

export function getTertiaryLemonfoxVoice(): LemonfoxVoiceId {
  return TERTIARY_LEMONFOX_VOICE;
}

export function getLemonfoxVoiceIds(): readonly LemonfoxVoiceId[] {
  return LEMONFOX_VOICE_IDS;
}

function previewText(value: string, maxLength = RESPONSE_PREVIEW_LIMIT): string {
  if (value.length <= maxLength) {
    return value;
  }
  return `${value.slice(0, maxLength)} [TRUNCATED:${value.length - maxLength}]`;
}

async function readResponsePreview(response: Response): Promise<string | null> {
  try {
    const text = await response.clone().text();
    if (text.length === 0) {
      return null;
    }
    return previewText(text);
  } catch {
    return null;
  }
}

function pickDiagnosticHeaders(headers: Headers): Record<string, string> {
  const selected: Record<string, string> = {};
  for (const key of UPSTREAM_DIAGNOSTIC_HEADERS) {
    const value = headers.get(key);
    if (value) {
      selected[key] = value;
    }
  }
  return selected;
}

function classifyResponsePreview(
  contentType: string | null,
  responsePreview: string | null
): "json" | "html" | "empty" | "unknown" {
  if (!responsePreview || responsePreview.trim().length === 0) {
    return "empty";
  }

  const normalizedContentType = contentType?.toLowerCase() ?? "";
  if (normalizedContentType.includes("application/json")) {
    return "json";
  }

  if (normalizedContentType.includes("text/html")) {
    return "html";
  }

  const normalizedPreview = responsePreview.trim().toLowerCase();
  if (normalizedPreview.startsWith("{") || normalizedPreview.startsWith("[")) {
    return "json";
  }

  if (normalizedPreview.startsWith("<!doctype html") || normalizedPreview.startsWith("<html")) {
    return "html";
  }

  return "unknown";
}

export async function callLemonfoxAudio(params: {
  apiKey: string;
  text: string;
  voiceId: string;
  logger: RequestLogger;
  fetchImpl?: typeof fetch;
}): Promise<LemonfoxAudioPayload> {
  const { apiKey, text, voiceId, logger, fetchImpl = fetch } = params;

  const requestId = crypto.randomUUID();
  const startTime = Date.now();
  const requestUrl = "https://api.lemonfox.ai/v1/audio/speech";

  const sanitizedUrl = sanitizeUrl(requestUrl);
  const resolvedVoiceId = resolveLemonfoxVoiceId(voiceId);
  const upstreamVoiceId = resolvedVoiceId.toLowerCase();

  logger.info("lemonfox-call-audio-start", {
    requestId,
    url: sanitizedUrl,
    textLength: text.length,
    voiceId: resolvedVoiceId,
  });

  try {
    const requestBody: LemonfoxTtsRequest = {
      input: text,
      voice: upstreamVoiceId,
      response_format: "mp3",
    };

    const response = await fetchImpl(requestUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
        "User-Agent": "parsecast/1.0",
      },
      body: JSON.stringify(requestBody),
    });

    const diagnosticHeaders = pickDiagnosticHeaders(response.headers);
    const contentType = response.headers.get("content-type");

    if (!response.ok) {
      const responsePreview = await readResponsePreview(response);
      const responseClass = classifyResponsePreview(contentType, responsePreview);
      logger.info("lemonfox-call-audio-error", {
        requestId,
        statusCode: response.status,
        statusText: response.statusText,
        responseClass,
        responsePreview: responsePreview ? previewText(responsePreview, 200) : null,
        diagnosticHeaders,
        elapsedMs: elapsedMs(startTime),
      });

      throw new LemonfoxApiError({
        message: `Lemonfox API returned ${response.status} ${response.statusText}`,
        statusCode: response.status,
        responsePreview,
        diagnosticHeaders,
      });
    }
    const audioBytes = new Uint8Array(await response.arrayBuffer());
    if (audioBytes.byteLength === 0) {
      logger.info("lemonfox-call-audio-empty-response", {
        requestId,
        diagnosticHeaders,
        elapsedMs: elapsedMs(startTime),
      });
      throw new Error("Lemonfox API returned empty audio payload");
    }

    const mimeType = contentType?.split(";")[0]?.trim() || "audio/mpeg";

    logger.info("lemonfox-call-audio-success", {
      requestId,
      mimeType,
      audioByteLength: audioBytes.byteLength,
      voiceId: resolvedVoiceId,
      diagnosticHeaders,
      elapsedMs: elapsedMs(startTime),
    });

    return {
      mimeType,
      bytes: audioBytes,
    };
  } catch (error) {
    if (error instanceof LemonfoxApiError) {
      throw error;
    }

    logger.info("lemonfox-call-audio-exception", {
      requestId,
      error: errorToLog(error),
      elapsedMs: elapsedMs(startTime),
    });

    const errorMessage = error instanceof Error ? error.message : String(error);
    throw new Error(`Lemonfox TTS generation failed: ${errorMessage}`);
  }
}
