import path from "node:path";
import { jest } from "@jest/globals";

type EdgeHandler = (request: Request) => Promise<Response> | Response;

interface QueryResult<Row> {
  data: Row[] | null;
  error: { message: string } | null;
}

interface QueryBuilder<Row> {
  select: jest.MockedFunction<(columns: string) => QueryBuilder<Row>>;
  eq: jest.MockedFunction<(column: string, value: unknown) => QueryBuilder<Row>>;
  limit: jest.MockedFunction<(count: number) => QueryBuilder<Row>>;
  maybeSingle: jest.MockedFunction<() => Promise<QueryResult<Row>>>;
  upsert: jest.MockedFunction<(values: any, options?: any) => Promise<{ error: { message: string } | null }>>;
  insert: jest.MockedFunction<(values: any) => Promise<{ error: { message: string } | null }>>;
}

interface ServiceClientMock {
  from: jest.MockedFunction<(table: string) => QueryBuilder<any>>;
}

interface AuthContextMock {
  userId: string;
  serviceClient: ServiceClientMock;
}

interface LoadedHandler {
  handler: EdgeHandler;
  requireAdminContextMock: jest.MockedFunction<(request: Request, requestId: string) => Promise<AuthContextMock | Response>>;
  clearConfigCacheMock: jest.MockedFunction<() => void>;
}

const originalDeno = (globalThis as { Deno?: unknown }).Deno;

function createQueryBuilder<Row>(result: QueryResult<Row>): QueryBuilder<Row> {
  const builder = {} as QueryBuilder<Row>;
  builder.select = jest.fn(() => builder);
  builder.eq = jest.fn(() => builder);
  builder.limit = jest.fn(() => builder);
  builder.maybeSingle = jest.fn(async () => result);
  builder.upsert = jest.fn(async () => ({ error: null }));
  builder.insert = jest.fn(async () => ({ error: null }));
  return builder;
}

async function loadHandler(): Promise<LoadedHandler> {
  jest.resetModules();
  let capturedHandler: EdgeHandler | null = null;
  
  Object.defineProperty(globalThis, "Deno", {
    value: {
      serve: jest.fn((handler: EdgeHandler) => {
        capturedHandler = handler;
      }),
    },
    configurable: true,
    writable: true,
  });

  const serviceClientMock: ServiceClientMock = {
    from: jest.fn(() => createQueryBuilder({ data: null, error: null })),
  };

  const requireAdminContextMock = jest.fn<(request: Request, requestId: string) => Promise<AuthContextMock | Response>>();
  const clearConfigCacheMock = jest.fn<() => void>();

  const authPath = path.resolve(__dirname, "../../../../supabase/functions/_shared/auth.ts");
  const configPath = path.resolve(__dirname, "../../../../supabase/functions/_shared/config.ts");
  const sentryPath = path.resolve(__dirname, "../../../../supabase/functions/_shared/sentry.ts");
  const indexPath = path.resolve(__dirname, "../../../../supabase/functions/admin-config-update/index.ts");

  jest.doMock("jsr:@supabase/functions-js/edge-runtime.d.ts", () => ({}), { virtual: true });
  jest.doMock(authPath, () => ({ requireAdminContext: requireAdminContextMock }));
  jest.doMock(configPath, () => ({ clearConfigCache: clearConfigCacheMock }));
  jest.doMock(sentryPath, () => ({
    initSentry: jest.fn(),
    serveWithSentry: (name: string, handler: EdgeHandler) => (globalThis as any).Deno.serve(handler),
  }));

  require(indexPath);
  if (!capturedHandler) throw new Error("Failed to capture handler");

  return {
    handler: capturedHandler,
    requireAdminContextMock,
    clearConfigCacheMock,
  };
}

describe("supabase/functions/admin-config-update", () => {
  const serviceClientMock: ServiceClientMock = {
    from: jest.fn(() => createQueryBuilder({ data: null, error: null })),
  };

  afterEach(() => {
    jest.restoreAllMocks();
    if (typeof originalDeno === "undefined") {
      delete (globalThis as any).Deno;
    } else {
      Object.defineProperty(globalThis, "Deno", { value: originalDeno, configurable: true, writable: true });
    }
  });

  it("returns 405 for non-POST requests", async () => {
    const { handler } = await loadHandler();
    const response = await handler(new Request("http://localhost", { method: "GET" }));
    expect(response.status).toBe(405);
  });

  it("validates input - missing key", async () => {
    const { handler, requireAdminContextMock } = await loadHandler();
    requireAdminContextMock.mockResolvedValue({ userId: "admin-1", serviceClient: serviceClientMock });
    const response = await handler(new Request("http://localhost", {
      method: "POST",
      body: JSON.stringify({ value: 123 }),
    }));
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.detail).toBe("key is required");
  });

  it("validates hard_daily_limit", async () => {
    const { handler, requireAdminContextMock } = await loadHandler();
    requireAdminContextMock.mockResolvedValue({ userId: "admin-1", serviceClient: serviceClientMock });
    const response = await handler(new Request("http://localhost", {
      method: "POST",
      body: JSON.stringify({ key: "hard_daily_limit", value: -1 }),
    }));
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.detail).toBe("hard_daily_limit must be a positive integer");
  });

  it("successfully updates config", async () => {
    const builder = createQueryBuilder({ data: { version: 5 } as any, error: null });
    const serviceClient = { from: jest.fn(() => builder) };
    const { handler, requireAdminContextMock, clearConfigCacheMock } = await loadHandler();
    requireAdminContextMock.mockResolvedValue({ userId: "admin-1", serviceClient });

    const response = await handler(new Request("http://localhost", {
      method: "POST",
      body: JSON.stringify({ key: "test_key", value: "test_val" }),
    }));

    expect(response.status).toBe(200);
    expect(builder.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        key: "test_key",
        value: "test_val",
        version: 6,
        changed_by: "admin-1",
      }),
      { onConflict: "key" }
    );
    expect(clearConfigCacheMock).toHaveBeenCalled();
  });
});
