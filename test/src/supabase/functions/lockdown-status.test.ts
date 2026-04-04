import path from "node:path";
import { jest } from "@jest/globals";
import { createMockFunction } from "../../test-utils";

type LockdownStatusHandler = (request: Request) => Promise<Response> | Response;

interface LockdownRow {
  is_enabled: boolean;
  reason: string | null;
  updated_at: string;
}

interface QueryResult<Row> {
  data: Row | null;
  error: { message: string } | null;
}

interface SelectBuilder<Row> {
  eq: jest.MockedFunction<(column: string, value: unknown) => SelectBuilder<Row>>;
  maybeSingle: jest.MockedFunction<() => Promise<QueryResult<Row>>>;
}

interface ServiceClientMock {
  from: jest.MockedFunction<(table: string) => { select: jest.MockedFunction<(columns: string) => SelectBuilder<LockdownRow>> }>;
}

interface AuthContextMock {
  client: ServiceClientMock;
  userId: string;
  isAnonymous: boolean;
}

const mockRequireAuthContext = createMockFunction<(request: Request, requestId: string) => Promise<AuthContextMock | Response>>();

let capturedHandler: LockdownStatusHandler | null = null;

function createServiceClient(): ServiceClientMock {
  return {
    from: createMockFunction<(table: string) => { select: jest.MockedFunction<(columns: string) => SelectBuilder<LockdownRow>> }>(),
  };
}

function loadHandler(): LockdownStatusHandler {
  capturedHandler = null;
  const authModulePath = path.resolve(__dirname, "../../../../supabase/functions/_shared/auth.ts");
  const sentryModulePath = path.resolve(__dirname, "../../../../supabase/functions/_shared/sentry.ts");
  const functionModulePath = path.resolve(__dirname, "../../../../supabase/functions/lockdown-status/index.ts");

  jest.isolateModules(() => {
    jest.doMock("jsr:@supabase/functions-js/edge-runtime.d.ts", () => ({}), { virtual: true });
    jest.doMock(authModulePath, () => ({
      requireAuthContext: (request: Request, requestId: string) => mockRequireAuthContext(request, requestId),
    }));
    jest.doMock(sentryModulePath, () => ({
      initSentry: jest.fn(),
      serveWithSentry: (_functionName: string, handler: LockdownStatusHandler) => {
        capturedHandler = handler;
      },
    }));
    require(functionModulePath);
  });

  if (!capturedHandler) {
    throw new Error("lockdown-status handler was not registered.");
  }

  return capturedHandler;
}

function createRequest(method: string): Request {
  return new Request("https://example.supabase.co/functions/v1/lockdown-status", {
    method,
    headers: {
      authorization: "Bearer test-token",
    },
  });
}

describe("supabase/functions/lockdown-status", () => {
  beforeEach(() => {
    jest.resetModules();
    mockRequireAuthContext.mockReset();
    capturedHandler = null;
  });

  it("returns 405 for unsupported methods", async () => {
    const handler = loadHandler();
    const response = await handler(createRequest("POST"));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(405);
    expect(body).toEqual(
      expect.objectContaining({
        type: "urn:parsecast:problems:method-not-allowed",
        title: "Method Not Allowed",
        status: 405,
        detail: "Use GET for this endpoint.",
      })
    );
    expect(mockRequireAuthContext).not.toHaveBeenCalled();
  });

  it("short-circuits when requireAuthContext returns a response", async () => {
    const unauthorized = new Response("unauthorized", { status: 401 });
    mockRequireAuthContext.mockResolvedValueOnce(unauthorized);

    const handler = loadHandler();
    const response = await handler(createRequest("GET"));

    expect(response).toBe(unauthorized);
  });

  it("returns 500 when lockdown query fails", async () => {
    const client = createServiceClient();
    const selectBuilder = {} as SelectBuilder<LockdownRow>;
    selectBuilder.eq = createMockFunction<(column: string, value: unknown) => SelectBuilder<LockdownRow>>().mockImplementation(() => selectBuilder);
    selectBuilder.maybeSingle = createMockFunction<() => Promise<QueryResult<LockdownRow>>>().mockResolvedValue({
      data: null,
      error: { message: "lockdown query failed" },
    });

    client.from.mockReturnValueOnce({
      select: createMockFunction<(columns: string) => SelectBuilder<LockdownRow>>().mockReturnValue(selectBuilder),
    });

    mockRequireAuthContext.mockResolvedValueOnce({
      client,
      userId: "user-1",
      isAnonymous: false,
    });

    const handler = loadHandler();
    const response = await handler(createRequest("GET"));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(500);
    expect(body).toEqual(
      expect.objectContaining({
        type: "urn:parsecast:problems:lockdown-query-failed",
        title: "Lockdown status check failed",
        status: 500,
        detail: "lockdown query failed",
      })
    );
  });

  it("returns 200 with isLocked false when lockdown is not enabled", async () => {
    const client = createServiceClient();
    const selectBuilder = {} as SelectBuilder<LockdownRow>;
    selectBuilder.eq = createMockFunction<(column: string, value: unknown) => SelectBuilder<LockdownRow>>().mockImplementation(() => selectBuilder);
    selectBuilder.maybeSingle = createMockFunction<() => Promise<QueryResult<LockdownRow>>>().mockResolvedValue({
      data: {
        is_enabled: false,
        reason: null,
        updated_at: "2026-01-01T00:00:00.000Z",
      },
      error: null,
    });

    client.from.mockReturnValueOnce({
      select: createMockFunction<(columns: string) => SelectBuilder<LockdownRow>>().mockReturnValue(selectBuilder),
    });

    mockRequireAuthContext.mockResolvedValueOnce({
      client,
      userId: "user-1",
      isAnonymous: false,
    });

    const handler = loadHandler();
    const response = await handler(createRequest("GET"));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body).toEqual(
      expect.objectContaining({
        isLocked: false,
        reason: null,
        effectiveAt: null,
      })
    );
  });

  it("returns 200 with isLocked true when lockdown is enabled", async () => {
    const client = createServiceClient();
    const selectBuilder = {} as SelectBuilder<LockdownRow>;
    selectBuilder.eq = createMockFunction<(column: string, value: unknown) => SelectBuilder<LockdownRow>>().mockImplementation(() => selectBuilder);
    selectBuilder.maybeSingle = createMockFunction<() => Promise<QueryResult<LockdownRow>>>().mockResolvedValue({
      data: {
        is_enabled: true,
        reason: "Maintenance in progress",
        updated_at: "2026-01-01T12:00:00.000Z",
      },
      error: null,
    });

    client.from.mockReturnValueOnce({
      select: createMockFunction<(columns: string) => SelectBuilder<LockdownRow>>().mockReturnValue(selectBuilder),
    });

    mockRequireAuthContext.mockResolvedValueOnce({
      client,
      userId: "user-1",
      isAnonymous: false,
    });

    const handler = loadHandler();
    const response = await handler(createRequest("GET"));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body).toEqual(
      expect.objectContaining({
        isLocked: true,
        reason: "Maintenance in progress",
        effectiveAt: "2026-01-01T12:00:00.000Z",
      })
    );
  });

  it("returns 200 with isLocked false when no lockdown row exists", async () => {
    const client = createServiceClient();
    const selectBuilder = {} as SelectBuilder<LockdownRow>;
    selectBuilder.eq = createMockFunction<(column: string, value: unknown) => SelectBuilder<LockdownRow>>().mockImplementation(() => selectBuilder);
    selectBuilder.maybeSingle = createMockFunction<() => Promise<QueryResult<LockdownRow>>>().mockResolvedValue({
      data: null,
      error: null,
    });

    client.from.mockReturnValueOnce({
      select: createMockFunction<(columns: string) => SelectBuilder<LockdownRow>>().mockReturnValue(selectBuilder),
    });

    mockRequireAuthContext.mockResolvedValueOnce({
      client,
      userId: "user-1",
      isAnonymous: false,
    });

    const handler = loadHandler();
    const response = await handler(createRequest("GET"));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body).toEqual(
      expect.objectContaining({
        isLocked: false,
        reason: null,
        effectiveAt: null,
      })
    );
  });
});
