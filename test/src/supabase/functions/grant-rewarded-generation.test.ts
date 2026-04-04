import path from "node:path";
import { jest } from "@jest/globals";

type GrantRewardedGenerationHandler = (request: Request) => Promise<Response> | Response;

interface RewardedGrantInsertRow {
  id: string;
  user_id: string;
  ad_impression_id: string;
  granted_at: string;
}

interface QueryResult<Row> {
  data: Row[] | null;
  error: { message: string; code?: string; hint?: string; details?: string } | null;
}

interface UpsertBuilder<Row> {
  select: jest.MockedFunction<(columns: string) => UpsertBuilder<Row>>;
  returns: jest.MockedFunction<() => Promise<QueryResult<Row>>>;
}

interface SelectBuilder<Row> {
  eq: jest.MockedFunction<(column: string, value: unknown) => SelectBuilder<Row>>;
  limit: jest.MockedFunction<(count: number) => SelectBuilder<Row>>;
  maybeSingle: jest.MockedFunction<() => Promise<{ data: Row | null; error: { message: string } | null }>>;
}

interface GrantTableMock {
  upsert: jest.MockedFunction<
    (payload: Record<string, unknown>, opts: Record<string, unknown>) => UpsertBuilder<RewardedGrantInsertRow>
  >;
  select: jest.MockedFunction<(columns: string) => SelectBuilder<RewardedGrantInsertRow>>;
}

function createUpsertBuilder<Row>(result: QueryResult<Row>): UpsertBuilder<Row> {
  const builder = {} as UpsertBuilder<Row>;
  builder.select = jest.fn(() => builder);
  builder.returns = jest.fn<() => Promise<QueryResult<Row>>>().mockResolvedValue(result);
  return builder;
}

function createSelectBuilder<Row>(
  result: { data: Row | null; error: { message: string } | null }
): SelectBuilder<Row> {
  const builder = {} as SelectBuilder<Row>;
  builder.eq = jest.fn(() => builder);
  builder.limit = jest.fn(() => builder);
  builder.maybeSingle = jest.fn(async () => result);
  return builder;
}

interface ServiceClientMock {
  from: jest.MockedFunction<(table: string) => GrantTableMock>;
}

interface AuthContextMock {
  serviceClient: ServiceClientMock;
  userId: string;
  isAnonymous: boolean;
}

const mockRequireAuthContext = jest.fn<(request: Request, requestId: string) => Promise<AuthContextMock | Response>>();

let capturedHandler: GrantRewardedGenerationHandler | null = null;

function createServiceClient(): ServiceClientMock {
  return {
    from: jest.fn(),
  };
}

function loadHandler(): GrantRewardedGenerationHandler {
  capturedHandler = null;
  const authModulePath = path.resolve(__dirname, "../../../../supabase/functions/_shared/auth.ts");
  const sentryModulePath = path.resolve(__dirname, "../../../../supabase/functions/_shared/sentry.ts");
  const functionModulePath = path.resolve(__dirname, "../../../../supabase/functions/grant-rewarded-generation/index.ts");

  jest.isolateModules(() => {
    jest.doMock("jsr:@supabase/functions-js/edge-runtime.d.ts", () => ({}), { virtual: true });
    jest.doMock(authModulePath, () => ({
      requireAuthContext: (request: Request, requestId: string) => mockRequireAuthContext(request, requestId),
    }));
    jest.doMock(sentryModulePath, () => ({
      initSentry: jest.fn(),
      serveWithSentry: (_functionName: string, handler: GrantRewardedGenerationHandler) => {
        capturedHandler = handler;
      },
    }));
    require(functionModulePath);
  });

  if (!capturedHandler) {
    throw new Error("grant-rewarded-generation handler was not registered.");
  }

  return capturedHandler;
}

function createRequest(method: string, body?: Record<string, unknown>): Request {
  return new Request("https://example.supabase.co/functions/v1/grant-rewarded-generation", {
    method,
    headers: {
      authorization: "Bearer test-token",
      "content-type": "application/json",
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

describe("supabase/functions/grant-rewarded-generation", () => {
  beforeEach(() => {
    jest.resetModules();
    mockRequireAuthContext.mockReset();
    capturedHandler = null;
  });

  afterEach(() => {
    delete (global as { Deno?: unknown }).Deno;
  });

  it("returns 405 for unsupported methods", async () => {
    const handler = loadHandler();
    const response = await handler(createRequest("GET"));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(405);
    expect(body).toEqual(
      expect.objectContaining({
        type: "urn:parsecast:problems:method-not-allowed",
        title: "Method Not Allowed",
        status: 405,
      })
    );
    expect(mockRequireAuthContext).not.toHaveBeenCalled();
  });

  it("short-circuits when requireAuthContext returns a response", async () => {
    const unauthorized = new Response("unauthorized", { status: 401 });
    mockRequireAuthContext.mockResolvedValueOnce(unauthorized);

    const handler = loadHandler();
    const response = await handler(
      createRequest("POST", { adImpressionId: "test-impression", ssvToken: "test-token-value" })
    );

    expect(response).toBe(unauthorized);
  });

  it("returns 403 when user is anonymous", async () => {
    const serviceClient = createServiceClient();
    mockRequireAuthContext.mockResolvedValueOnce({
      serviceClient,
      userId: "anon-user",
      isAnonymous: true,
    });

    const handler = loadHandler();
    const response = await handler(
      createRequest("POST", { adImpressionId: "test-impression", ssvToken: "test-token-value" })
    );
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(403);
    expect(body).toEqual(
      expect.objectContaining({
        type: "urn:parsecast:problems:anonymous-not-supported",
        title: "Anonymous rewarded grants are not supported",
        status: 403,
      })
    );
  });

  it("returns 400 when ad_impression_id is missing", async () => {
    const serviceClient = createServiceClient();
    mockRequireAuthContext.mockResolvedValueOnce({
      serviceClient,
      userId: "user-1",
      isAnonymous: false,
    });

    const handler = loadHandler();
    const response = await handler(createRequest("POST", { ssvToken: "test-token-value" }));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(400);
    expect(body).toEqual(
      expect.objectContaining({
        type: "urn:parsecast:problems:invalid-request",
        title: "Invalid request",
        status: 400,
        detail: "ad_impression_id is required.",
      })
    );
  });

  it("returns 400 when ssv_token is missing", async () => {
    const serviceClient = createServiceClient();
    mockRequireAuthContext.mockResolvedValueOnce({
      serviceClient,
      userId: "user-1",
      isAnonymous: false,
    });

    const handler = loadHandler();
    const response = await handler(createRequest("POST", { adImpressionId: "test-impression-12345" }));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(400);
    expect(body).toEqual(
      expect.objectContaining({
        type: "urn:parsecast:problems:invalid-request",
        title: "Invalid request",
        status: 400,
        detail: "ssv_token is required.",
      })
    );
  });

  it("returns 400 when ad_impression_id is too short", async () => {
    const serviceClient = createServiceClient();
    mockRequireAuthContext.mockResolvedValueOnce({
      serviceClient,
      userId: "user-1",
      isAnonymous: false,
    });

    const handler = loadHandler();
    const response = await handler(createRequest("POST", { adImpressionId: "short", ssvToken: "test-token-value" }));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(400);
    expect(body).toEqual(
      expect.objectContaining({
        type: "urn:parsecast:problems:invalid-request",
        title: "Invalid request",
        status: 400,
        detail: "ad_impression_id must be between 8 and 200 characters.",
      })
    );
  });

  it("returns 500 when ADMOB_SSV_SECRET is not configured", async () => {
    Object.defineProperty(global, "Deno", {
      value: {
        env: {
          get: jest.fn((key: string) => {
            if (key === "ADMOB_SSV_SECRET") return "";
            return undefined;
          }),
        },
      },
      configurable: true,
    });

    const serviceClient = createServiceClient();
    mockRequireAuthContext.mockResolvedValueOnce({
      serviceClient,
      userId: "user-1",
      isAnonymous: false,
    });

    const handler = loadHandler();
    const response = await handler(
      createRequest("POST", { adImpressionId: "test-impression-12345", ssvToken: "test-token-value" })
    );
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(500);
    expect(body).toEqual(
      expect.objectContaining({
        type: "urn:parsecast:problems:server-config",
        title: "Missing server configuration",
        status: 500,
      })
    );
  });

  it("returns 200 and creates grant when verification succeeds via shared secret", async () => {
    Object.defineProperty(global, "Deno", {
      value: {
        env: {
          get: jest.fn((key: string) => {
            if (key === "ADMOB_SSV_SECRET") return "test-secret-12";
            if (key === "ADMOB_SSV_VERIFY_URL") return "";
            return undefined;
          }),
        },
      },
      configurable: true,
    });

    const serviceClient = createServiceClient();
    const upsertBuilder = createUpsertBuilder({
        data: [
          {
            id: "grant-1",
            user_id: "user-1",
            ad_impression_id: "test-impression-12345",
            granted_at: "2026-01-01T00:00:00.000Z",
          },
        ],
        error: null,
    });
    const selectBuilder = createSelectBuilder<RewardedGrantInsertRow>({
      data: null,
      error: null,
    });

    const tableMock: GrantTableMock = {
      upsert: jest.fn<(payload: Record<string, unknown>, opts: Record<string, unknown>) => UpsertBuilder<RewardedGrantInsertRow>>()
        .mockReturnValue(upsertBuilder),
      select: jest.fn<(columns: string) => SelectBuilder<RewardedGrantInsertRow>>().mockReturnValue(selectBuilder),
    };
    serviceClient.from.mockReturnValueOnce(tableMock);

    mockRequireAuthContext.mockResolvedValueOnce({
      serviceClient,
      userId: "user-1",
      isAnonymous: false,
    });

    const handler = loadHandler();
    const response = await handler(
      createRequest("POST", { adImpressionId: "test-impression-12345", ssvToken: "test-secret-12" })
    );
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body).toEqual(
      expect.objectContaining({
        granted: true,
        already_granted: false,
        ad_impression_id: "test-impression-12345",
        grant_id: "grant-1",
      })
    );
  });

  it("returns 200 with already_granted when upsert finds existing grant", async () => {
    Object.defineProperty(global, "Deno", {
      value: {
        env: {
          get: jest.fn((key: string) => {
            if (key === "ADMOB_SSV_SECRET") return "test-secret-12";
            if (key === "ADMOB_SSV_VERIFY_URL") return "";
            return undefined;
          }),
        },
      },
      configurable: true,
    });

    const serviceClient = createServiceClient();
    const upsertBuilder = createUpsertBuilder({
      data: [],
      error: null,
    });

    const selectBuilder = createSelectBuilder({
      data: {
        id: "existing-grant",
        user_id: "user-1",
        ad_impression_id: "test-impression-12345",
        granted_at: "2026-01-01T00:00:00.000Z",
      },
      error: null,
    });

    const tableMock: GrantTableMock = {
      upsert: jest.fn<(payload: Record<string, unknown>, opts: Record<string, unknown>) => UpsertBuilder<RewardedGrantInsertRow>>()
        .mockReturnValue(upsertBuilder),
      select: jest.fn<(columns: string) => SelectBuilder<RewardedGrantInsertRow>>().mockReturnValue(selectBuilder),
    };
    serviceClient.from.mockReturnValue(tableMock);

    mockRequireAuthContext.mockResolvedValueOnce({
      serviceClient,
      userId: "user-1",
      isAnonymous: false,
    });

    const handler = loadHandler();
    const response = await handler(
      createRequest("POST", { adImpressionId: "test-impression-12345", ssvToken: "test-secret-12" })
    );
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body).toEqual(
      expect.objectContaining({
        granted: false,
        already_granted: true,
        ad_impression_id: "test-impression-12345",
        grant_id: "existing-grant",
      })
    );
  });
});
