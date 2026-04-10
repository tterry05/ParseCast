import path from "node:path";
import { jest } from "@jest/globals";

type ConfigClientHandler = (request: Request) => Promise<Response> | Response;

interface AppControlConfigRow {
  id: number;
  version: number;
  updated_at: string;
  updated_by: string | null;
  hard_daily_limit?: number;
  cache_precedence_mode?: string;
}

interface QueryError {
  message: string;
}

interface QueryResult<Row> {
  data: Row | null;
  error: QueryError | null;
}

interface QueryBuilder<Row> {
  select: jest.MockedFunction<(columns: string) => QueryBuilder<Row>>;
  eq: jest.MockedFunction<(column: string, value: number) => QueryBuilder<Row>>;
  limit: jest.MockedFunction<(count: number) => QueryBuilder<Row>>;
  maybeSingle: jest.MockedFunction<() => Promise<QueryResult<Row>>>;
}

interface ServiceClientMock {
  from: jest.MockedFunction<(table: "app_control_config") => QueryBuilder<AppControlConfigRow>>;
}

interface AuthContextMock {
  serviceClient: ServiceClientMock;
}

interface LoadedHandler {
  handler: ConfigClientHandler;
  requireAuthContextMock: jest.MockedFunction<(request: Request, requestId: string) => Promise<AuthContextMock | Response>>;
}

interface ServiceClientSetup {
  serviceClient: ServiceClientMock;
  fromMock: ServiceClientMock["from"];
  configQuery: QueryBuilder<AppControlConfigRow>;
}

const originalDeno = (globalThis as { Deno?: unknown }).Deno;

function createQueryBuilder<Row>(result: QueryResult<Row>): QueryBuilder<Row> {
  const builder = {} as QueryBuilder<Row>;

  builder.select = jest.fn(() => builder);
  builder.eq = jest.fn(() => builder);
  builder.limit = jest.fn(() => builder);
  builder.maybeSingle = jest.fn(async () => result);

  return builder;
}

function createServiceClient(configResult: QueryResult<AppControlConfigRow>): ServiceClientSetup {
  const configQuery = createQueryBuilder(configResult);
  const fromMock = jest.fn((_table: "app_control_config") => configQuery) as ServiceClientMock["from"];

  return {
    serviceClient: {
      from: fromMock,
    },
    fromMock,
    configQuery,
  };
}

async function loadConfigClientHandler(authResult: AuthContextMock | Response): Promise<LoadedHandler> {
  jest.resetModules();

  let capturedHandler: ConfigClientHandler | null = null;
  const serveMock = jest.fn((handler: ConfigClientHandler) => {
    capturedHandler = handler;
    return undefined;
  });

  Object.defineProperty(globalThis, "Deno", {
    value: {
      serve: serveMock,
    },
    configurable: true,
    writable: true,
  });

  const requireAuthContextMock = jest.fn(async () => authResult) as LoadedHandler["requireAuthContextMock"];

  const authModulePath = path.resolve(__dirname, "../../../../supabase/functions/_shared/auth.ts");
  const configClientModulePath = path.resolve(__dirname, "../../../../supabase/functions/config-client/index.ts");

  jest.doMock("jsr:@supabase/functions-js/edge-runtime.d.ts", () => ({}), {
    virtual: true,
  });
  jest.doMock(authModulePath, () => ({
    requireAuthContext: requireAuthContextMock,
  }));

  require(configClientModulePath);

  if (!capturedHandler) {
    throw new Error("Failed to capture Deno.serve handler for config-client.");
  }

  return {
    handler: capturedHandler,
    requireAuthContextMock,
  };
}

function createRequest(method: string): Request {
  return new Request("https://example.supabase.co/functions/v1/config-client", {
    method,
    headers: {
      authorization: "Bearer test-token",
    },
  });
}

describe("supabase/functions/config-client", () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();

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

  it("returns 405 problem response for unsupported methods", async () => {
    const serviceSetup = createServiceClient({ data: null, error: null });
    const { handler, requireAuthContextMock } = await loadConfigClientHandler({
      serviceClient: serviceSetup.serviceClient,
    });

    const response = await handler(createRequest("PUT"));
    const payload = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(405);
    expect(response.headers.get("content-type")).toContain("application/problem+json");
    expect(payload).toEqual(
      expect.objectContaining({
        type: "urn:parsecast:problems:method-not-allowed",
        title: "Method Not Allowed",
        status: 405,
        detail: "Use GET or POST for this endpoint.",
        instance: expect.stringMatching(/^urn:parsecast:req:/),
      })
    );
    expect(requireAuthContextMock).not.toHaveBeenCalled();
  });

  it("short-circuits when requireAuthContext returns a response", async () => {
    const authResponse = new Response(
      JSON.stringify({
        type: "urn:parsecast:problems:unauthorized",
        title: "Unauthorized",
        status: 401,
      }),
      {
        status: 401,
        headers: {
          "content-type": "application/problem+json",
        },
      }
    );
    const { handler, requireAuthContextMock } = await loadConfigClientHandler(authResponse);

    const response = await handler(createRequest("GET"));
    const payload = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(401);
    expect(response.headers.get("content-type")).toContain("application/problem+json");
    expect(payload).toEqual(
      expect.objectContaining({
        type: "urn:parsecast:problems:unauthorized",
        title: "Unauthorized",
        status: 401,
      })
    );
    expect(requireAuthContextMock).toHaveBeenCalledTimes(1);
  });

  it("returns 500 problem details when config query fails", async () => {
    const serviceSetup = createServiceClient({
      data: null,
      error: {
        message: "app_control_config exploded",
      },
    });
    const { handler } = await loadConfigClientHandler({
      serviceClient: serviceSetup.serviceClient,
    });

    const response = await handler(createRequest("GET"));
    const payload = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(500);
    expect(response.headers.get("content-type")).toContain("application/problem+json");
    expect(payload).toEqual(
      expect.objectContaining({
        type: "urn:parsecast:problems:config-query-failed",
        title: "Config query failed",
        status: 500,
        detail: "app_control_config exploded",
        instance: expect.stringMatching(/^urn:parsecast:req:/),
      })
    );
    expect(serviceSetup.fromMock).toHaveBeenNthCalledWith(1, "app_control_config");
  });

  it("returns config entries and request metadata", async () => {
    jest.useFakeTimers().setSystemTime(new Date("2026-02-03T04:05:06.000Z"));
    const randomUuidSpy = jest
      .spyOn(globalThis.crypto, "randomUUID")
      .mockReturnValue("123e4567-e89b-12d3-a456-426614174000");

    const serviceSetup = createServiceClient({
      data: {
        id: 1,
        version: 9,
        updated_at: "2026-02-02T00:00:00.000Z",
        updated_by: "admin-1",
        hard_daily_limit: 25,
        cache_precedence_mode: "return_cached_any_voice",
      },
      error: null,
    });
    const { handler } = await loadConfigClientHandler({
      serviceClient: serviceSetup.serviceClient,
    });

    const response = await handler(createRequest("GET"));
    const payload = (await response.json()) as Record<string, unknown>;

    expect(randomUuidSpy).toHaveBeenCalledTimes(1);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(response.headers.get("x-parsecast-request-id")).toBe("123e4567-e89b-12d3-a456-426614174000");
    expect(payload).toEqual({
      version: "v9",
      fetchedAt: "2026-02-03T04:05:06.000Z",
      config: [
        {
          key: "cache_precedence_mode",
          value: "return_cached_any_voice",
        },
        {
          key: "hard_daily_limit",
          value: 25,
        },
      ],
    });

    expect(serviceSetup.configQuery.select).toHaveBeenCalledWith("*");
    expect(serviceSetup.configQuery.eq).toHaveBeenCalledWith("id", 1);
    expect(serviceSetup.configQuery.limit).toHaveBeenCalledWith(1);
  });

  it("filters deprecated keys from payload entries", async () => {
    jest.useFakeTimers().setSystemTime(new Date("2026-02-03T04:05:06.000Z"));
    jest
      .spyOn(globalThis.crypto, "randomUUID")
      .mockReturnValue("123e4567-e89b-12d3-a456-426614174002");

    const rowWithDeprecatedKeys = {
      id: 1,
      version: 9,
      updated_at: "2026-02-02T00:00:00.000Z",
      updated_by: "admin-1",
      hard_daily_limit: 25,
      cache_precedence_mode: "return_cached_any_voice",
      story_intake_search_enabled: true,
      free_voice_allowlist: ["Puck"],
    } as AppControlConfigRow & Record<string, unknown>;

    const serviceSetup = createServiceClient({
      data: rowWithDeprecatedKeys,
      error: null,
    });
    const { handler } = await loadConfigClientHandler({
      serviceClient: serviceSetup.serviceClient,
    });

    const response = await handler(createRequest("GET"));
    const payload = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(payload).toEqual({
      version: "v9",
      fetchedAt: "2026-02-03T04:05:06.000Z",
      config: [
        {
          key: "cache_precedence_mode",
          value: "return_cached_any_voice",
        },
        {
          key: "hard_daily_limit",
          value: 25,
        },
      ],
    });
  });

  it("uses a v1 baseline version when no config row exists", async () => {
    jest.useFakeTimers().setSystemTime(new Date("2026-02-03T04:05:06.000Z"));
    jest
      .spyOn(globalThis.crypto, "randomUUID")
      .mockReturnValue("123e4567-e89b-12d3-a456-426614174001");

    const serviceSetup = createServiceClient({
      data: null,
      error: null,
    });
    const { handler } = await loadConfigClientHandler({
      serviceClient: serviceSetup.serviceClient,
    });

    const response = await handler(createRequest("GET"));
    const payload = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(response.headers.get("x-parsecast-request-id")).toBe("123e4567-e89b-12d3-a456-426614174001");
    expect(payload).toEqual({
      version: "v1",
      fetchedAt: "2026-02-03T04:05:06.000Z",
      config: [],
    });
  });
});
