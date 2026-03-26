export type LogLevel = "debug" | "info" | "warn" | "error";

export interface RequestLogger {
  debug: (event: string, data?: Record<string, unknown>) => void;
  info: (event: string, data?: Record<string, unknown>) => void;
  warn: (event: string, data?: Record<string, unknown>) => void;
  error: (event: string, data?: Record<string, unknown>) => void;
}

const MAX_STRING_LENGTH = 500;
const MAX_OBJECT_DEPTH = 5;
const MAX_OBJECT_KEYS = 50;
const MAX_ARRAY_LENGTH = 50;
const REDACTED = "[REDACTED]";
const TRUNCATED = "[TRUNCATED]";
const MAX_STACK_LENGTH = 1500;
const MAX_MESSAGE_LENGTH = 2000;
const SENSITIVE_QUERY_PARAM_KEYS = new Set<string>([
  "api_key",
  "apikey",
  "access_token",
  "refresh_token",
  "token",
  "authorization",
  "signature",
  "sig",
  "key",
  "secret",
]);

function truncate(value: string, maxLength = MAX_STRING_LENGTH): string {
  if (value.length <= maxLength) {
    return value;
  }
  return `${value.slice(0, maxLength)} ${TRUNCATED}(${value.length - maxLength} chars)`;
}

function isSensitiveKey(rawKey: string): boolean {
  const key = rawKey.trim().toLowerCase();
  return (
    key === "authorization" ||
    key === "cookie" ||
    key === "set-cookie" ||
    key === "apikey" ||
    key === "api-key" ||
    key === "api_key" ||
    key === "password" ||
    key === "secret" ||
    key === "x-supabase-auth" ||
    key === "x-api-key" ||
    key === "x-auth-token" ||
    key === "supabase_service_role_key" ||
    key === "gemini_api_key" ||
    key.endsWith("_token") ||
    key.endsWith("_secret") ||
    key.endsWith("_password") ||
    key.endsWith("_api_key") ||
    key.endsWith("_key")
  );
}

function sanitizePrimitive(value: string | number | boolean | null): string | number | boolean | null {
  if (typeof value === "string") {
    return truncate(value);
  }
  return value;
}

function sanitizeUnknown(value: unknown, depth = 0): unknown {
  if (value === null || typeof value === "number" || typeof value === "boolean") {
    return sanitizePrimitive(value);
  }

  if (typeof value === "string") {
    return sanitizePrimitive(value);
  }

  if (typeof value === "bigint") {
    return value.toString();
  }

  if (typeof value === "undefined") {
    return "[UNDEFINED]";
  }

  if (value instanceof URL) {
    return sanitizeUrl(value.toString());
  }

  if (value instanceof Error) {
    return errorToLog(value);
  }

  if (value instanceof Headers) {
    return sanitizeHeaders(value);
  }

  if (depth >= MAX_OBJECT_DEPTH) {
    return "[MAX_DEPTH_REACHED]";
  }

  if (Array.isArray(value)) {
    const bounded = value.slice(0, MAX_ARRAY_LENGTH).map((item) => sanitizeUnknown(item, depth + 1));
    if (value.length > MAX_ARRAY_LENGTH) {
      bounded.push(`[ARRAY_TRUNCATED:${value.length - MAX_ARRAY_LENGTH}]`);
    }
    return bounded;
  }

  if (typeof value === "object") {
    const source = value as Record<string, unknown>;
    const entries = Object.entries(source).slice(0, MAX_OBJECT_KEYS);
    const sanitized: Record<string, unknown> = {};

    for (const [key, nestedValue] of entries) {
      if (isSensitiveKey(key)) {
        sanitized[key] = REDACTED;
        continue;
      }
      sanitized[key] = sanitizeUnknown(nestedValue, depth + 1);
    }

    if (Object.keys(source).length > MAX_OBJECT_KEYS) {
      sanitized.__truncatedKeys = Object.keys(source).length - MAX_OBJECT_KEYS;
    }

    return sanitized;
  }

  return `[UNSUPPORTED:${typeof value}]`;
}

export function sanitizeHeaders(headers: HeadersInit | null | undefined): Record<string, string> {
  const source = new Headers(headers ?? {});
  const sanitized: Record<string, string> = {};

  for (const [key, value] of source.entries()) {
    sanitized[key] = isSensitiveKey(key) ? REDACTED : truncate(value);
  }

  return sanitized;
}

export function sanitizeUrl(rawUrl: string): string {
  try {
    const url = new URL(rawUrl);
    for (const key of Array.from(url.searchParams.keys())) {
      if (SENSITIVE_QUERY_PARAM_KEYS.has(key.toLowerCase())) {
        url.searchParams.set(key, REDACTED);
      }
    }
    return url.toString();
  } catch {
    return truncate(rawUrl, 1000);
  }
}

export function errorToLog(error: unknown): Record<string, unknown> {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: truncate(error.message, MAX_MESSAGE_LENGTH),
      stack: error.stack ? truncate(error.stack, MAX_STACK_LENGTH) : null,
    };
  }

  return {
    name: "UnknownError",
    message: truncate(String(error), MAX_MESSAGE_LENGTH),
  };
}

function writeLog(level: LogLevel, entry: Record<string, unknown>): void {
  const line = JSON.stringify(entry);
  if (level === "error") {
    console.error(line);
    return;
  }
  if (level === "warn") {
    console.warn(line);
    return;
  }
  console.log(line);
}

export function createRequestLogger(functionName: string, requestId: string): RequestLogger {
  const base = {
    requestId,
    functionName,
  };

  const makeWriter = (level: LogLevel) =>
    (event: string, data?: Record<string, unknown>): void => {
      const entry: Record<string, unknown> = {
        ts: new Date().toISOString(),
        ...base,
        level,
        event,
      };

      if (data) {
        entry.data = sanitizeUnknown(data);
      }

      writeLog(level, entry);
    };

  return {
    debug: makeWriter("debug"),
    info: makeWriter("info"),
    warn: makeWriter("warn"),
    error: makeWriter("error"),
  };
}

export function elapsedMs(startedAt: number): number {
  return Math.round(performance.now() - startedAt);
}
