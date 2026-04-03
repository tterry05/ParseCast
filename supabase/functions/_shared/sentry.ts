import * as Sentry from "npm:@sentry/deno";
import { buildCorsHeaders } from "./http.ts";

export type SentryMessageLevel = "info" | "warning" | "error";
export type SentryBreadcrumbLevel = "debug" | "info" | "warning" | "error";

export interface SentryBreadcrumb {
  category: string;
  message: string;
  level?: SentryBreadcrumbLevel;
  data?: Record<string, unknown>;
}

export interface SentryCaptureContext {
  functionName?: string;
  requestPath?: string;
  method?: string;
  userId?: string | null;
  statusCode?: number;
  requestId?: string | null;
  level?: SentryMessageLevel;
  tags?: Record<string, string | number | boolean | null | undefined>;
  contexts?: Record<string, Record<string, unknown>>;
}

export type EdgeRequestHandler = (request: Request) => Promise<Response> | Response;

interface SentryScope {
  setLevel: (level: string) => void;
  setTag: (key: string, value: string) => void;
  setContext: (name: string, context: Record<string, unknown>) => void;
  setUser: (user: { id: string } | null) => void;
}

let sentryInitialized = false;
let sentryEnabled = false;

function parseDelimitedHeaderValues(value: string | null): string[] {
  if (!value) {
    return [];
  }

  return value
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry.length > 0);
}

function mergeHeaderValues(first: string | null, second: string | null): string | null {
  const merged = new Set<string>([
    ...parseDelimitedHeaderValues(first),
    ...parseDelimitedHeaderValues(second),
  ]);
  if (merged.size === 0) {
    return null;
  }

  return [...merged].join(", ");
}

function withCorsHeaders(response: Response, request: Request): Response {
  const corsHeaders = buildCorsHeaders(request);
  const headers = new Headers(response.headers);
  const existingVary = headers.get("vary");

  for (const key of [...headers.keys()]) {
    if (key.toLowerCase().startsWith("access-control-")) {
      headers.delete(key);
    }
  }
  headers.delete("vary");

  for (const [key, value] of Object.entries(corsHeaders)) {
    if (key.toLowerCase() !== "vary") {
      headers.set(key, value);
    }
  }

  const mergedVary = mergeHeaderValues(existingVary, corsHeaders["vary"] ?? null);
  if (mergedVary) {
    headers.set("vary", mergedVary);
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function readEnvVariable(name: string): string | undefined {
  const deno = (globalThis as { Deno?: { env?: { get?: (key: string) => string | undefined } } }).Deno;
  const get = deno?.env?.get;
  if (!get) {
    return undefined;
  }

  try {
    return get(name);
  } catch {
    return undefined;
  }
}

function toNonEmptyString(value: string | undefined): string | undefined {
  if (!value) {
    return undefined;
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function applyContextToScope(scope: SentryScope, context: SentryCaptureContext | undefined): void {
  if (!context) {
    return;
  }

  scope.setTag("runtime", "supabase-edge");

  if (context.functionName) {
    scope.setTag("edge.function", context.functionName);
  }

  if (typeof context.statusCode === "number") {
    scope.setTag("http.status_code", String(context.statusCode));
  }

  if (context.requestId) {
    scope.setTag("request_id", context.requestId);
  }

  const requestData: Record<string, unknown> = {};
  if (context.method) {
    requestData.method = context.method;
  }
  if (context.requestPath) {
    requestData.path = context.requestPath;
  }
  if (context.requestId) {
    requestData.requestId = context.requestId;
  }
  if (Object.keys(requestData).length > 0) {
    scope.setContext("request", requestData);
  }

  if (context.tags) {
    for (const [key, value] of Object.entries(context.tags)) {
      if (typeof value === "string") {
        if (value.trim().length > 0) {
          scope.setTag(key, value);
        }
        continue;
      }

      if (typeof value === "number" || typeof value === "boolean") {
        scope.setTag(key, String(value));
      }
    }
  }

  if (context.contexts) {
    for (const [name, value] of Object.entries(context.contexts)) {
      if (!value || typeof value !== "object") {
        continue;
      }
      scope.setContext(name, value);
    }
  }

  if (context.userId) {
    scope.setUser({
      id: context.userId,
    });
    return;
  }

  scope.setUser(null);
}

function toError(error: unknown): Error {
  if (error instanceof Error) {
    return error;
  }

  if (typeof error === "string") {
    return new Error(error);
  }

  try {
    return new Error(JSON.stringify(error));
  } catch {
    return new Error(String(error));
  }
}

function parseRequestPath(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return "unknown";
  }
}

function toBoundedString(value: string, maxLength: number): string {
  return value.length <= maxLength ? value : `${value.slice(0, maxLength)}…`;
}

function isJsonContentType(contentType: string | undefined): boolean {
  if (!contentType) {
    return false;
  }

  const mimeType = contentType.split(";", 1)[0]?.trim().toLowerCase();
  if (!mimeType) {
    return false;
  }

  return mimeType.endsWith("/json") || mimeType.endsWith("+json");
}

async function readResponseProblemContext(response: Response): Promise<Record<string, unknown>> {
  const context: Record<string, unknown> = {};
  const contentTypeHeader = response.headers.get("content-type");
  const contentType = contentTypeHeader?.toLowerCase();
  if (contentTypeHeader) {
    context.contentType = contentTypeHeader;
  }

  let responseClone: Response;
  try {
    responseClone = response.clone();
  } catch {
    context.responsePreview = "[unavailable]";
    return context;
  }

  try {
    const rawText = (await responseClone.text()).trim();
    if (rawText.length === 0) {
      return context;
    }

    if (isJsonContentType(contentType)) {
      try {
        const payload = JSON.parse(rawText) as unknown;
        if (payload && typeof payload === "object") {
          const record = payload as Record<string, unknown>;
          if (typeof record.type === "string") {
            context.problemType = record.type;
          }
          if (typeof record.title === "string") {
            context.problemTitle = toBoundedString(record.title, 240);
          }
          if (typeof record.detail === "string") {
            context.problemDetail = toBoundedString(record.detail, 480);
          }
          if (typeof record.instance === "string") {
            context.problemInstance = toBoundedString(record.instance, 240);
          }
        }
        return context;
      } catch {
        context.responsePreview = toBoundedString(rawText, 480);
        return context;
      }
    }

    context.responsePreview = toBoundedString(rawText, 480);
  } catch {
    context.responsePreview = "[unavailable]";
  }

  return context;
}

function decodeBase64Url(value: string): string {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const paddingLength = base64.length % 4;
  const padded = paddingLength === 0 ? base64 : `${base64}${"=".repeat(4 - paddingLength)}`;
  return atob(padded);
}

function parseUserIdFromAuthorizationHeader(authorization: string | null): string | null {
  if (!authorization) {
    return null;
  }

  const [scheme, token] = authorization.trim().split(/\s+/, 2);
  if (!scheme || !token || scheme.toLowerCase() !== "bearer") {
    return null;
  }

  const tokenParts = token.split(".");
  if (tokenParts.length < 2) {
    return null;
  }

  try {
    const payload = JSON.parse(decodeBase64Url(tokenParts[1])) as { sub?: unknown };
    return typeof payload.sub === "string" && payload.sub.length > 0 ? payload.sub : null;
  } catch {
    return null;
  }
}

async function flushSentry(): Promise<void> {
  if (!sentryEnabled) {
    return;
  }

  try {
    await Sentry.flush(2_000);
  } catch (error) {
    console.warn(
      "[sentry] flush-failed",
      error instanceof Error ? error.message : String(error)
    );
  }
}

export function initSentry(): void {
  if (sentryInitialized) {
    return;
  }

  sentryInitialized = true;

  const primaryDsn = toNonEmptyString(readEnvVariable("SENTRY_DSN"));
  const legacyDsn = toNonEmptyString(readEnvVariable("SENTRY_DNS"));
  const dsn = primaryDsn ?? legacyDsn;
  if (!dsn) {
    console.warn("[sentry] disabled-missing-dsn", "SENTRY_DSN");
    return;
  }

  if (!primaryDsn && legacyDsn) {
    console.warn("[sentry] using-legacy-env-name", "SENTRY_DNS");
  }

  const environment = toNonEmptyString(readEnvVariable("SENTRY_ENVIRONMENT"));
  const release = toNonEmptyString(readEnvVariable("SENTRY_RELEASE"));

  const options: {
    dsn: string;
    defaultIntegrations: boolean;
    environment?: string;
    release?: string;
  } = {
    dsn,
    defaultIntegrations: false,
  };

  if (environment) {
    options.environment = environment;
  }

  if (release) {
    options.release = release;
  }

  try {
    Sentry.init(options);
    const region = toNonEmptyString(readEnvVariable("SB_REGION"));
    if (region) {
      Sentry.setTag("region", region);
    }
    const executionId = toNonEmptyString(readEnvVariable("SB_EXECUTION_ID"));
    if (executionId) {
      Sentry.setTag("execution_id", executionId);
    }
    sentryEnabled = true;
  } catch (error) {
    console.error(
      "[sentry] init-failed",
      error instanceof Error ? error.message : String(error)
    );
  }
}

export async function captureException(
  error: unknown,
  context?: SentryCaptureContext
): Promise<void> {
  initSentry();
  if (!sentryEnabled) {
    return;
  }

  try {
    Sentry.withScope((scope) => {
      if (context?.level) {
        scope.setLevel(context.level);
      }
      applyContextToScope(scope as SentryScope, context);
      Sentry.captureException(toError(error));
    });
  } catch (captureError) {
    console.warn(
      "[sentry] capture-exception-failed",
      captureError instanceof Error ? captureError.message : String(captureError)
    );
    return;
  }

  await flushSentry();
}

export async function captureMessage(
  message: string,
  context?: SentryCaptureContext
): Promise<void> {
  initSentry();
  if (!sentryEnabled) {
    return;
  }

  try {
    Sentry.withScope((scope) => {
      if (context?.level) {
        scope.setLevel(context.level);
      }
      applyContextToScope(scope as SentryScope, context);
      Sentry.captureMessage(message);
    });
  } catch (captureError) {
    console.warn(
      "[sentry] capture-message-failed",
      captureError instanceof Error ? captureError.message : String(captureError)
    );
    return;
  }

  await flushSentry();
}

export function addBreadcrumb(breadcrumb: SentryBreadcrumb): void {
  initSentry();
  if (!sentryEnabled) {
    return;
  }

  const sanitizedCategory = breadcrumb.category.trim();
  const sanitizedMessage = breadcrumb.message.trim();
  if (sanitizedCategory.length === 0 || sanitizedMessage.length === 0) {
    return;
  }

  const payload: {
    category: string;
    message: string;
    level: SentryBreadcrumbLevel;
    data?: Record<string, unknown>;
  } = {
    category: sanitizedCategory,
    message: sanitizedMessage,
    level: breadcrumb.level ?? "info",
  };

  if (breadcrumb.data && Object.keys(breadcrumb.data).length > 0) {
    payload.data = breadcrumb.data;
  }

  try {
    Sentry.addBreadcrumb(payload);
  } catch (error) {
    console.warn(
      "[sentry] breadcrumb-failed",
      error instanceof Error ? error.message : String(error)
    );
  }
}

export function serveWithSentry(
  functionName: string,
  handler: EdgeRequestHandler
): void {
  initSentry();

  Deno.serve(async (request) => {
    const requestPath = parseRequestPath(request.url);
    const method = request.method;
    const userId = parseUserIdFromAuthorizationHeader(
      request.headers.get("authorization")
    );

    try {
      const rawResponse = await handler(request);
      const response = withCorsHeaders(rawResponse, request);

      if (response.status >= 400) {
        const responseRequestId = response.headers.get("x-parsecast-request-id");
        const problemContext = await readResponseProblemContext(response);
        await captureMessage(`Edge function returned HTTP ${response.status}`, {
          functionName,
          requestPath,
          method,
          userId,
          requestId: responseRequestId,
          statusCode: response.status,
          level: response.status >= 500 ? "error" : "warning",
          contexts: {
            response: {
              status: response.status,
              ...(Object.keys(problemContext).length > 0 ? problemContext : {}),
            },
          },
        });
      }

      return response;
    } catch (error) {
      await captureException(error, {
        functionName,
        requestPath,
        method,
        userId,
        level: "error",
      });
      throw error;
    }
  });
}
