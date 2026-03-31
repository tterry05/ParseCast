import path from "node:path";
import { jest } from "@jest/globals";

type ConfigClientHandler = (request: Request) => Promise<Response> | Response;

interface RemoteConfigRow {
  key: string;
  value: unknown;
  version: number;
  updated_at: string;
}

interface FeatureFlagRow {
  key: string;
  enabled: boolean;
  updated_at: string;
}

interface QueryError {
  message: string;
}

interface QueryResult<Row> {
  data: Row[] | null;
  error: QueryError | null;
}

interface QueryBuilder<Row> {
  select: jest.MockedFunction<(columns: string) => QueryBuilder<Row>>;
  eq: jest.MockedFunction<(column: string, value: boolean) => QueryBuilder<Row>>;
  order: jest.MockedFunction<
    (column: string, options: { ascending: boolean }) => Promise<QueryResult<Row>>
  >;
}

type FromTable = "remote_config" | "feature_flags";

interface ServiceClientMock {
  from: jest.MockedFunction<(table: FromTable) => QueryBuilder<RemoteConfigRow> | QueryBuilder<FeatureFlagRow>>;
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
  configQuery: QueryBuilder<RemoteConfigRow>;
  flagsQuery: QueryBuilder<FeatureFlagRow>;
}

const originalDeno = (globalThis as { Deno?: unknown }).Deno;

function createQueryBuilder<Row>(result: QueryResult<Row>): QueryBuilder<Row> {
  const builder = {} as QueryBuilder<Row>;

  builder.select = jest.fn(() => builder);
  builder.eq = jest.fn(() => builder);
  builder.order = jest.fn(async () => result);

  return builder;
}

function createServiceClient(
  configResult: QueryResult<RemoteConfigRow>,
  flagsResult: QueryResult<FeatureFlagRow>
): ServiceClientSetup {
  const configQuery = createQueryBuilder(configResult);
  const flagsQuery = createQueryBuilder(flagsResult);

  const fromMock = jest.fn((table: FromTable) => {
    if (table === "remote_config") {
      return configQuery;
    }
    return flagsQuery;
  }) as ServiceClientMock["from"];

  return {
    serviceClient: {
      from: fromMock,
    },
    fromMock,
    configQuery,
    flagsQuery,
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
    const serviceSetup = createServiceClient(
      { data: [], error: null },
      { data: [], error: null }
    );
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

    expect(response).toBe(authResponse);
    expect(response.status).toBe(401);
    expect(requireAuthContextMock).toHaveBeenCalledTimes(1);
  });

  it("returns 500 problem details when remote_config query fails", async () => {
    const serviceSetup = createServiceClient(
      {
        data: null,
        error: {
          message: "remote_config exploded",
        },
      },
      {
        data: [],
        error: null,
      }
    );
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
        detail: "remote_config exploded",
        instance: expect.stringMatching(/^urn:parsecast:req:/),
      })
    );
    expect(serviceSetup.fromMock).toHaveBeenNthCalledWith(1, "remote_config");
    expect(serviceSetup.fromMock).toHaveBeenNthCalledWith(2, "feature_flags");
  });

  it("returns 500 problem details when feature_flags query fails", async () => {
    const serviceSetup = createServiceClient(
      {
        data: [
          {
            key: "minimum_text_length",
            value: 120,
            version: 7,
            updated_at: "2026-01-05T00:00:00.000Z",
          },
        ],
        error: null,
      },
      {
        data: null,
        error: {
          message: "feature_flags unavailable",
        },
      }
    );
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
        detail: "feature_flags unavailable",
        instance: expect.stringMatching(/^urn:parsecast:req:/),
      })
    );
  });

  it("merges remote_config and feature_flags, computes max version, and returns request metadata", async () => {
    jest.useFakeTimers().setSystemTime(new Date("2026-02-03T04:05:06.000Z"));
    const randomUuidSpy = jest
      .spyOn(globalThis.crypto, "randomUUID")
      .mockReturnValue("123e4567-e89b-12d3-a456-426614174000");

    const serviceSetup = createServiceClient(
      {
        data: [
          {
            key: "hard_daily_limit",
            value: 25,
            version: 2,
            updated_at: "2026-02-01T00:00:00.000Z",
          },
          {
            key: "cache_precedence_mode",
            value: "return_cached_any_voice",
            version: 9,
            updated_at: "2026-02-02T00:00:00.000Z",
          },
        ],
        error: null,
      },
      {
        data: [
          {
            key: "voice_picker_v2",
            enabled: true,
            updated_at: "2026-02-02T10:00:00.000Z",
          },
          {
            key: "new_player_ui",
            enabled: false,
            updated_at: "2026-02-03T10:00:00.000Z",
          },
        ],
        error: null,
      }
    );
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
          key: "hard_daily_limit",
          value: 25,
        },
        {
          key: "cache_precedence_mode",
          value: "return_cached_any_voice",
        },
        {
          key: "feature:voice_picker_v2",
          value: true,
        },
        {
          key: "feature:new_player_ui",
          value: false,
        },
      ],
    });

    expect(serviceSetup.configQuery.select).toHaveBeenCalledWith("key, value, version, updated_at");
    expect(serviceSetup.configQuery.eq).toHaveBeenCalledWith("is_public", true);
    expect(serviceSetup.configQuery.order).toHaveBeenCalledWith("key", { ascending: true });

    expect(serviceSetup.flagsQuery.select).toHaveBeenCalledWith("key, enabled, updated_at");
    expect(serviceSetup.flagsQuery.eq).toHaveBeenCalledWith("is_public", true);
    expect(serviceSetup.flagsQuery.order).toHaveBeenCalledWith("key", { ascending: true });
  });

  it("uses a v1 baseline version when no remote_config rows exist", async () => {
    jest.useFakeTimers().setSystemTime(new Date("2026-02-03T04:05:06.000Z"));
    jest
      .spyOn(globalThis.crypto, "randomUUID")
      .mockReturnValue("123e4567-e89b-12d3-a456-426614174001");

    const serviceSetup = createServiceClient(
      {
        data: [],
        error: null,
      },
      {
        data: [
          {
            key: "voice_picker_v2",
            enabled: true,
            updated_at: "2026-02-03T10:00:00.000Z",
          },
        ],
        error: null,
      }
    );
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
      config: [
        {
          key: "feature:voice_picker_v2",
          value: true,
        },
      ],
    });
  });
});
