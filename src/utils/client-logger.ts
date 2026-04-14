type ClientLogLevel = "debug" | "info" | "warn" | "error";

const REDACTED_VALUE = "[redacted]";
const MAX_LOG_DEPTH = 5;
const MAX_ARRAY_ITEMS = 20;
const MAX_OBJECT_KEYS = 30;
const MAX_STRING_LENGTH = 400;
const SENSITIVE_KEY_MARKERS = [
  "token",
  "secret",
  "password",
  "authorization",
  "api_key",
  "apikey",
  "service_role",
  "anon_key",
];

interface ClientLogPayload {
  timestamp: string;
  level: ClientLogLevel;
  context: string;
  event: string;
  metadata?: Record<string, unknown>;
}

function isSensitiveKey(key: string): boolean {
  const normalized = key.trim().toLowerCase();
  return SENSITIVE_KEY_MARKERS.some((marker) => normalized.includes(marker));
}

function truncateString(value: string): string {
  if (value.length <= MAX_STRING_LENGTH) {
    return value;
  }

  return `${value.slice(0, MAX_STRING_LENGTH)}...`;
}

function sanitizeUnknown(value: unknown, depth = 0): unknown {
  if (depth >= MAX_LOG_DEPTH) {
    return "[max-depth]";
  }

  if (value === null || typeof value === "number" || typeof value === "boolean") {
    return value;
  }

  if (typeof value === "string") {
    return truncateString(value);
  }

  if (value instanceof Error) {
    return {
      name: value.name,
      message: truncateString(value.message),
      stack: value.stack ? truncateString(value.stack) : null,
    };
  }

  if (Array.isArray(value)) {
    return value.slice(0, MAX_ARRAY_ITEMS).map((item) => sanitizeUnknown(item, depth + 1));
  }

  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    const entries = Object.entries(record).slice(0, MAX_OBJECT_KEYS);
    const output: Record<string, unknown> = {};

    for (const [key, entryValue] of entries) {
      output[key] = isSensitiveKey(key) ? REDACTED_VALUE : sanitizeUnknown(entryValue, depth + 1);
    }

    return output;
  }

  return String(value);
}

function sanitizeMetadata(metadata: Record<string, unknown> | undefined): Record<string, unknown> | undefined {
  if (!metadata) {
    return undefined;
  }

  return sanitizeUnknown(metadata) as Record<string, unknown>;
}

function logWithLevel(level: ClientLogLevel, payload: ClientLogPayload): void {
  if (level === "error") {
    console.error(`[parsecast:${payload.context}]`, payload);
    return;
  }

  if (level === "warn") {
    console.warn(`[parsecast:${payload.context}]`, payload);
    return;
  }

  console.log(`[parsecast:${payload.context}]`, payload);
}

// Severity conventions:
// - debug: expected skips/retries and noisy control-flow diagnostics (dev-only)
// - info: successful lifecycle transitions and user-visible state changes
// - warn: recoverable degradations that still need operator attention
// - error: failed actions where the user flow could not complete
export class ClientLogger {
  constructor(private readonly context: string) {}

  debug(event: string, metadata?: Record<string, unknown>): void {
    if (!__DEV__) {
      return;
    }

    this.write("debug", event, metadata);
  }

  info(event: string, metadata?: Record<string, unknown>): void {
    this.write("info", event, metadata);
  }

  warn(event: string, metadata?: Record<string, unknown>): void {
    this.write("warn", event, metadata);
  }

  error(event: string, error: unknown, metadata?: Record<string, unknown>): void {
    this.write("error", event, {
      ...metadata,
      error: sanitizeUnknown(error),
    });
  }

  private write(level: ClientLogLevel, event: string, metadata?: Record<string, unknown>): void {
    const sanitizedMetadata = sanitizeMetadata(metadata);
    const payload: ClientLogPayload = {
      timestamp: new Date().toISOString(),
      level,
      context: this.context,
      event,
      ...(sanitizedMetadata ? { metadata: sanitizedMetadata } : {}),
    };

    logWithLevel(level, payload);
  }
}

export function createClientLogger(context: string): ClientLogger {
  return new ClientLogger(context);
}
