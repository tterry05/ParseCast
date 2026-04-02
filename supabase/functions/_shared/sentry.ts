import * as Sentry from "npm:@sentry/deno";

export type SentryMessageLevel = "info" | "warning" | "error";

export interface SentryCaptureContext {
  functionName?: string;
  requestPath?: string;
  method?: string;
  userId?: string | null;
  statusCode?: number;
  requestId?: string | null;
  level?: SentryMessageLevel;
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

  Sentry.withScope((scope) => {
    if (context?.level) {
      scope.setLevel(context.level);
    }
    applyContextToScope(scope as SentryScope, context);
    Sentry.captureException(toError(error));
  });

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

  Sentry.withScope((scope) => {
    if (context?.level) {
      scope.setLevel(context.level);
    }
    applyContextToScope(scope as SentryScope, context);
    Sentry.captureMessage(message);
  });

  await flushSentry();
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
      const response = await handler(request);

      if (response.status >= 400) {
        const responseRequestId = response.headers.get("x-parsecast-request-id");
        await captureMessage(`Edge function returned HTTP ${response.status}`, {
          functionName,
          requestPath,
          method,
          userId,
          requestId: responseRequestId,
          statusCode: response.status,
          level: response.status >= 500 ? "error" : "warning",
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
