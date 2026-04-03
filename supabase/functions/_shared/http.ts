export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail?: string;
  instance?: string;
  retryAfterSeconds?: number;
  code?: string;
  limitKind?: "quota" | "abuse";
  resetAt?: string;
  blockedUntil?: string;
}

const DEFAULT_ALLOWED_ORIGINS = new Set(["https://www.parsecast.app", "https://parsecast.app"]);
const DEFAULT_ALLOWED_HEADERS = [
  "authorization",
  "x-client-info",
  "apikey",
  "content-type",
  "x-parsecast-anonymous-device-id",
];

function readEnvValue(name: string): string | undefined {
  const deno = globalThis as {
    Deno?: {
      env?: {
        get?: (key: string) => string | undefined;
      };
    };
  };
  const get = deno.Deno?.env?.get;
  if (!get) {
    return undefined;
  }

  try {
    return get(name);
  } catch {
    return undefined;
  }
}

function parseOrigin(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return null;
    }
    return url.origin.toLowerCase();
  } catch {
    return null;
  }
}

function parseAllowedOriginsFromEnv(): Set<string> {
  const parsed = new Set<string>(DEFAULT_ALLOWED_ORIGINS);
  for (const envName of ["PARSECAST_ALLOWED_CORS_ORIGINS", "CORS_ALLOWED_ORIGINS"]) {
    const rawValue = readEnvValue(envName);
    if (!rawValue) {
      continue;
    }

    for (const candidate of rawValue.split(",")) {
      const trimmed = candidate.trim();
      if (trimmed === "*") {
        parsed.add("*");
        continue;
      }

      const origin = parseOrigin(trimmed);
      if (origin) {
        parsed.add(origin);
      }
    }
  }

  return parsed;
}

function isLoopbackOrigin(origin: string): boolean {
  try {
    const url = new URL(origin);
    return url.hostname === "localhost" || url.hostname === "127.0.0.1";
  } catch {
    return false;
  }
}

function getRequestedAllowHeaders(request?: Request): string {
  const headers = new Set(DEFAULT_ALLOWED_HEADERS);
  const requestedHeaders = request?.headers.get("access-control-request-headers");
  if (requestedHeaders) {
    for (const candidate of requestedHeaders.split(",")) {
      const normalized = candidate.trim().toLowerCase();
      if (/^[a-z0-9-]+$/.test(normalized)) {
        headers.add(normalized);
      }
    }
  }

  return [...headers].join(", ");
}

function appendVary(base: string | null, value: string): string {
  const varyValues = new Set(
    (base ?? "")
      .split(",")
      .map((entry) => entry.trim().toLowerCase())
      .filter((entry) => entry.length > 0)
  );
  varyValues.add(value.toLowerCase());
  return [...varyValues].join(", ");
}

function resolveAllowedRequestOrigin(request?: Request): string | null {
  const requestOrigin = request?.headers.get("origin")?.trim();
  if (!requestOrigin) {
    return null;
  }

  const normalizedOrigin = parseOrigin(requestOrigin);
  if (!normalizedOrigin) {
    return null;
  }

  if (isLoopbackOrigin(normalizedOrigin)) {
    return normalizedOrigin;
  }

  const allowedOrigins = parseAllowedOriginsFromEnv();
  if (allowedOrigins.has("*") || allowedOrigins.has(normalizedOrigin)) {
    return normalizedOrigin;
  }

  return null;
}

export function buildCorsHeaders(request?: Request): Record<string, string> {
  const headers: Record<string, string> = {
    "access-control-allow-methods": "GET,POST,OPTIONS",
    "access-control-allow-headers": getRequestedAllowHeaders(request),
    "access-control-max-age": "86400",
    "access-control-expose-headers": "x-parsecast-request-id",
  };

  headers["vary"] = appendVary(headers["vary"] ?? null, "origin");
  headers["vary"] = appendVary(headers["vary"] ?? null, "access-control-request-headers");

  const requestHasOrigin = Boolean(request?.headers.get("origin"));
  const allowedOrigin = resolveAllowedRequestOrigin(request);
  if (allowedOrigin) {
    headers["access-control-allow-origin"] = allowedOrigin;
    headers["access-control-allow-credentials"] = "true";
  } else if (!requestHasOrigin) {
    headers["access-control-allow-origin"] = "*";
  }

  return headers;
}

export const corsHeaders: Record<string, string> = buildCorsHeaders();

export function handleCors(request: Request): Response | null {
  if (request.method !== "OPTIONS") {
    return null;
  }

  return new Response(null, {
    status: 204,
    headers: buildCorsHeaders(request),
  });
}

export function json(data: unknown, status = 200, headers: Record<string, string> = {}, request?: Request): Response {
  const resolvedCorsHeaders = request ? buildCorsHeaders(request) : corsHeaders;
  const responseHeaders: Record<string, string> = {
    ...resolvedCorsHeaders,
    "content-type": "application/json",
    ...headers,
  };
  responseHeaders["vary"] = appendVary(responseHeaders["vary"] ?? null, "origin");
  responseHeaders["vary"] = appendVary(responseHeaders["vary"] ?? null, "access-control-request-headers");

  return new Response(JSON.stringify(data), {
    status,
    headers: responseHeaders,
  });
}

export function problem(payload: ProblemDetails, request?: Request): Response {
  const resolvedCorsHeaders = request ? buildCorsHeaders(request) : corsHeaders;
  const headers: Record<string, string> = {
    ...resolvedCorsHeaders,
    "content-type": "application/problem+json",
  };
  headers["vary"] = appendVary(headers["vary"] ?? null, "origin");
  headers["vary"] = appendVary(headers["vary"] ?? null, "access-control-request-headers");

  if (typeof payload.retryAfterSeconds === "number") {
    headers["retry-after"] = payload.retryAfterSeconds.toString();
  }

  return new Response(JSON.stringify(payload), {
    status: payload.status,
    headers,
  });
}
