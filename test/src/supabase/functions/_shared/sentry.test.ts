import path from "node:path";
import { jest } from "@jest/globals";

type EdgeRequestHandler = (request: Request) => Promise<Response> | Response;

interface SentryInitOptions {
  dsn: string;
  defaultIntegrations: boolean;
  environment?: string;
  release?: string;
}

interface SentryScopeMock {
  setLevel: jest.MockedFunction<(level: string) => void>;
  setTag: jest.MockedFunction<(key: string, value: string) => void>;
  setContext: jest.MockedFunction<(name: string, context: Record<string, unknown>) => void>;
  setUser: jest.MockedFunction<(user: { id: string } | null) => void>;
}

interface SentryMock {
  init: jest.MockedFunction<(options: SentryInitOptions) => void>;
  flush: jest.MockedFunction<(timeout?: number) => Promise<boolean>>;
  withScope: jest.MockedFunction<(callback: (scope: SentryScopeMock) => void) => void>;
  setTag: jest.MockedFunction<(key: string, value: string) => void>;
  captureException: jest.MockedFunction<(error: Error) => void>;
  captureMessage: jest.MockedFunction<(message: string) => void>;
  addBreadcrumb: jest.MockedFunction<
    (breadcrumb: {
      category: string;
      message: string;
      level: "debug" | "info" | "warning" | "error";
      data?: Record<string, unknown>;
    }) => void
  >;
}

interface SentrySharedModule {
  captureException: (error: unknown) => Promise<void>;
  captureMessage: (message: string, context?: Record<string, unknown>) => Promise<void>;
  addBreadcrumb: (breadcrumb: {
    category: string;
    message: string;
    level?: "debug" | "info" | "warning" | "error";
    data?: Record<string, unknown>;
  }) => void;
  serveWithSentry: (functionName: string, handler: EdgeRequestHandler) => void;
}

const modulePath = path.resolve(__dirname, "../../../../../supabase/functions/_shared/sentry.ts");
const originalDeno = (globalThis as { Deno?: unknown }).Deno;

function createScopeMock(): SentryScopeMock {
  return {
    setLevel: jest.fn(),
    setTag: jest.fn(),
    setContext: jest.fn(),
    setUser: jest.fn(),
  };
}

function createSentryMock(scope: SentryScopeMock): SentryMock {
  return {
    init: jest.fn(),
    flush: jest.fn(async () => true),
    withScope: jest.fn((callback) => {
      callback(scope);
    }),
    setTag: jest.fn(),
    captureException: jest.fn(),
    captureMessage: jest.fn(),
    addBreadcrumb: jest.fn(),
  };
}

function setMockDeno(
  envValues: Record<string, string | undefined>,
  serve?: jest.MockedFunction<(handler: EdgeRequestHandler) => void>
): void {
  const denoMock: {
    env: { get: (key: string) => string | undefined };
    serve?: jest.MockedFunction<(handler: EdgeRequestHandler) => void>;
  } = {
    env: {
      get: (key: string) => envValues[key],
    },
  };

  if (serve) {
    denoMock.serve = serve;
  }

  Object.defineProperty(globalThis, "Deno", {
    value: denoMock,
    configurable: true,
    writable: true,
  });
}

function loadModuleWithMock(sentryMock: SentryMock): SentrySharedModule {
  jest.doMock("npm:@sentry/deno", () => sentryMock, { virtual: true });
  return require(modulePath) as SentrySharedModule;
}

function createBearerToken(payload: Record<string, unknown>): string {
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `eyJhbGciOiJub25lIn0.${encodedPayload}.signature`;
}

describe("supabase/functions/_shared/sentry", () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.resetModules();

    if (typeof originalDeno === "undefined") {
      delete (globalThis as { Deno?: unknown }).Deno;
      return;
    }

    Object.defineProperty(globalThis, "Deno", {
      value: originalDeno,
      configurable: true,
      writable: true,
    });
  });

  it("initializes Sentry when legacy SENTRY_DNS secret exists", async () => {
    const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => undefined);
    const scopeMock = createScopeMock();
    const sentryMock = createSentryMock(scopeMock);
    setMockDeno({
      SENTRY_DNS: "https://legacy-dsn@sentry.example/1",
    });

    const { captureException } = loadModuleWithMock(sentryMock);

    await captureException(new Error("legacy dsn test"));

    expect(sentryMock.init).toHaveBeenCalledTimes(1);
    expect(sentryMock.init).toHaveBeenCalledWith({
      dsn: "https://legacy-dsn@sentry.example/1",
      defaultIntegrations: false,
    });
    expect(warnSpy).toHaveBeenCalledWith("[sentry] using-legacy-env-name", "SENTRY_DNS");
    expect(sentryMock.captureException).toHaveBeenCalledTimes(1);
    expect(sentryMock.flush).toHaveBeenCalledTimes(1);
  });

  it("prefers SENTRY_DSN over SENTRY_DNS fallback when both are set", async () => {
    const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => undefined);
    const scopeMock = createScopeMock();
    const sentryMock = createSentryMock(scopeMock);
    setMockDeno({
      SENTRY_DSN: "https://primary-dsn@sentry.example/2",
      SENTRY_DNS: "https://legacy-dsn@sentry.example/1",
    });

    const { captureMessage } = loadModuleWithMock(sentryMock);

    await captureMessage("primary dsn test");

    expect(sentryMock.init).toHaveBeenCalledWith({
      dsn: "https://primary-dsn@sentry.example/2",
      defaultIntegrations: false,
    });
    expect(warnSpy).not.toHaveBeenCalledWith("[sentry] using-legacy-env-name", "SENTRY_DNS");
  });

  it("captures 4xx problem response context with request metadata", async () => {
    const scopeMock = createScopeMock();
    const sentryMock = createSentryMock(scopeMock);
    let registeredHandler: EdgeRequestHandler | undefined;
    const serveMock = jest.fn((handler: EdgeRequestHandler) => {
      registeredHandler = handler;
    });

    setMockDeno(
      {
        SENTRY_DSN: "https://dsn@sentry.example/3",
      },
      serveMock
    );

    const { serveWithSentry } = loadModuleWithMock(sentryMock);

    const problemPayload = {
      type: "urn:parsecast:problem:rate-limited",
      title: "Rate limit exceeded",
      detail: "Too many requests",
      instance: "urn:parsecast:req:abc123",
    };

    serveWithSentry("usage-quota", async () =>
      new Response(JSON.stringify(problemPayload), {
        status: 429,
        headers: {
          "content-type": "application/problem+json",
          "x-parsecast-request-id": "req-123",
        },
      })
    );

    expect(serveMock).toHaveBeenCalledTimes(1);
    expect(registeredHandler).toBeDefined();

    const authToken = createBearerToken({ sub: "user-42" });
    const response = await registeredHandler!(
      new Request("https://example.supabase.co/functions/v1/usage-quota", {
        method: "POST",
        headers: {
          authorization: `Bearer ${authToken}`,
        },
      })
    );

    expect(response.status).toBe(429);
    await expect(response.json()).resolves.toEqual(problemPayload);

    expect(sentryMock.captureMessage).toHaveBeenCalledWith("Edge function returned HTTP 429");
    expect(scopeMock.setLevel).toHaveBeenCalledWith("warning");
    expect(scopeMock.setTag).toHaveBeenCalledWith("runtime", "supabase-edge");
    expect(scopeMock.setTag).toHaveBeenCalledWith("edge.function", "usage-quota");
    expect(scopeMock.setTag).toHaveBeenCalledWith("http.status_code", "429");
    expect(scopeMock.setTag).toHaveBeenCalledWith("request_id", "req-123");
    expect(scopeMock.setContext).toHaveBeenCalledWith("request", {
      method: "POST",
      path: "/functions/v1/usage-quota",
      requestId: "req-123",
    });
    expect(scopeMock.setContext).toHaveBeenCalledWith(
      "response",
      expect.objectContaining({
        status: 429,
        contentType: "application/problem+json",
        problemType: problemPayload.type,
        problemTitle: problemPayload.title,
        problemDetail: problemPayload.detail,
        problemInstance: problemPayload.instance,
      })
    );
    expect(scopeMock.setUser).toHaveBeenCalledWith({ id: "user-42" });
    expect(sentryMock.flush).toHaveBeenCalledTimes(1);
  });

  it("captures 5xx non-json response previews at error level", async () => {
    const scopeMock = createScopeMock();
    const sentryMock = createSentryMock(scopeMock);
    let registeredHandler: EdgeRequestHandler | undefined;
    const serveMock = jest.fn((handler: EdgeRequestHandler) => {
      registeredHandler = handler;
    });

    setMockDeno(
      {
        SENTRY_DSN: "https://dsn@sentry.example/4",
      },
      serveMock
    );

    const { serveWithSentry } = loadModuleWithMock(sentryMock);

    serveWithSentry("hot-stories-current", async () =>
      new Response("upstream timeout", {
        status: 503,
        headers: {
          "content-type": "text/plain",
        },
      })
    );

    const response = await registeredHandler!(
      new Request("https://example.supabase.co/functions/v1/hot-stories-current", {
        method: "GET",
      })
    );

    expect(response.status).toBe(503);
    await expect(response.text()).resolves.toBe("upstream timeout");

    expect(scopeMock.setLevel).toHaveBeenCalledWith("error");
    expect(scopeMock.setContext).toHaveBeenCalledWith(
      "response",
      expect.objectContaining({
        status: 503,
        contentType: "text/plain",
        responsePreview: "upstream timeout",
      })
    );
  });

  it("supports breadcrumb capture with sanitized values", () => {
    const scopeMock = createScopeMock();
    const sentryMock = createSentryMock(scopeMock);
    setMockDeno({
      SENTRY_DSN: "https://dsn@sentry.example/5",
    });

    const { addBreadcrumb } = loadModuleWithMock(sentryMock);

    addBreadcrumb({
      category: " cache ",
      message: "  cache-hit  ",
      data: {
        episodeId: "episode-123",
      },
    });
    addBreadcrumb({
      category: "  ",
      message: "ignored",
    });
    addBreadcrumb({
      category: "cache",
      message: "   ",
    });

    expect(sentryMock.addBreadcrumb).toHaveBeenCalledTimes(1);
    expect(sentryMock.addBreadcrumb).toHaveBeenCalledWith({
      category: "cache",
      message: "cache-hit",
      level: "info",
      data: {
        episodeId: "episode-123",
      },
    });
  });

  it("treats application/problem+json as JSON when enriching response context", async () => {
    const scopeMock = createScopeMock();
    const sentryMock = createSentryMock(scopeMock);
    let registeredHandler: EdgeRequestHandler | undefined;
    const serveMock = jest.fn((handler: EdgeRequestHandler) => {
      registeredHandler = handler;
    });

    setMockDeno(
      {
        SENTRY_DSN: "https://dsn@sentry.example/6",
      },
      serveMock
    );

    const { serveWithSentry } = loadModuleWithMock(sentryMock);

    serveWithSentry("config-client", async () =>
      new Response(
        JSON.stringify({
          title: "Missing auth",
          detail: "Authorization header required",
        }),
        {
          status: 401,
          headers: {
            "content-type": "application/problem+json; charset=utf-8",
          },
        }
      )
    );

    await registeredHandler!(
      new Request("https://example.supabase.co/functions/v1/config-client", {
        method: "GET",
      })
    );

    expect(scopeMock.setContext).toHaveBeenCalledWith(
      "response",
      expect.objectContaining({
        status: 401,
        contentType: "application/problem+json; charset=utf-8",
        problemTitle: "Missing auth",
        problemDetail: "Authorization header required",
      })
    );
  });

  it("applies request-aware CORS headers to non-preflight responses", async () => {
    const scopeMock = createScopeMock();
    const sentryMock = createSentryMock(scopeMock);
    let registeredHandler: EdgeRequestHandler | undefined;
    const serveMock = jest.fn((handler: EdgeRequestHandler) => {
      registeredHandler = handler;
    });

    setMockDeno(
      {
        SENTRY_DSN: "https://dsn@sentry.example/7",
      },
      serveMock
    );

    const { serveWithSentry } = loadModuleWithMock(sentryMock);

    serveWithSentry("admin-dashboard-snapshot", async () =>
      new Response(
        JSON.stringify({
          ok: true,
        }),
        {
          status: 200,
          headers: {
            "content-type": "application/json",
            "x-parsecast-request-id": "req-admin-1",
          },
        }
      )
    );

    const allowedOriginResponse = await registeredHandler!(
      new Request("https://example.supabase.co/functions/v1/admin-dashboard-snapshot", {
        method: "GET",
        headers: {
          origin: "https://www.parsecast.app",
        },
      })
    );
    expect(allowedOriginResponse.status).toBe(200);
    expect(allowedOriginResponse.headers.get("access-control-allow-origin")).toBe("https://www.parsecast.app");
    expect(allowedOriginResponse.headers.get("access-control-allow-credentials")).toBe("true");
    expect(allowedOriginResponse.headers.get("x-parsecast-request-id")).toBe("req-admin-1");

    const disallowedOriginResponse = await registeredHandler!(
      new Request("https://example.supabase.co/functions/v1/admin-dashboard-snapshot", {
        method: "GET",
        headers: {
          origin: "https://malicious.example",
        },
      })
    );
    expect(disallowedOriginResponse.status).toBe(200);
    expect(disallowedOriginResponse.headers.get("access-control-allow-origin")).toBeNull();
    expect(disallowedOriginResponse.headers.get("access-control-allow-credentials")).toBeNull();
  });
});
