import path from "node:path";
import { jest } from "@jest/globals";

type EdgeHandler = (request: Request) => Promise<Response> | Response;

interface QueryResult<Row> {
  data: Row[] | null;
  error: { message: string } | null;
}

interface QueryBuilder<Row> {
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
  saveConfigPatchMock: jest.MockedFunction<() => Promise<{ version: number; updatedAt: string; error: string | null }>>;
}

const originalDeno = (globalThis as { Deno?: unknown }).Deno;

function createQueryBuilder<Row>(result: QueryResult<Row>): QueryBuilder<Row> {
  const builder = {} as QueryBuilder<Row>;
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
  const saveConfigPatchMock = jest.fn<() => Promise<{ version: number; updatedAt: string; error: string | null }>>();

  const authPath = path.resolve(__dirname, "../../../../supabase/functions/_shared/auth.ts");
  const configPath = path.resolve(__dirname, "../../../../supabase/functions/_shared/config.ts");
  const sentryPath = path.resolve(__dirname, "../../../../supabase/functions/_shared/sentry.ts");
  const indexPath = path.resolve(__dirname, "../../../../supabase/functions/admin-config-update/index.ts");

  jest.doMock("jsr:@supabase/functions-js/edge-runtime.d.ts", () => ({}), { virtual: true });
  jest.doMock(authPath, () => ({ requireAdminContext: requireAdminContextMock }));
  jest.doMock(configPath, () => ({
    clearConfigCache: clearConfigCacheMock,
    saveConfigPatch: saveConfigPatchMock,
  }));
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
    saveConfigPatchMock,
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
    const builder = createQueryBuilder({ data: null, error: null });
    const serviceClient = { from: jest.fn(() => builder) };
    const { handler, requireAdminContextMock, clearConfigCacheMock, saveConfigPatchMock } = await loadHandler();
    requireAdminContextMock.mockResolvedValue({ userId: "admin-1", serviceClient });
    saveConfigPatchMock.mockResolvedValue({
      version: 6,
      updatedAt: "2026-04-01T00:00:00.000Z",
      error: null,
    });

    const response = await handler(new Request("http://localhost", {
      method: "POST",
      body: JSON.stringify({ key: "hard_daily_limit", value: 50 }),
    }));

    expect(response.status).toBe(200);
    expect(saveConfigPatchMock).toHaveBeenCalledWith(
      serviceClient,
      "admin-1",
      expect.objectContaining({
        hard_daily_limit: 50,
      })
    );
    expect(clearConfigCacheMock).toHaveBeenCalled();
  });

  it("updates pro_post_char_cap with numeric validation", async () => {
    const builder = createQueryBuilder({ data: null, error: null });
    const serviceClient = { from: jest.fn(() => builder) };
    const { handler, requireAdminContextMock, saveConfigPatchMock } = await loadHandler();
    requireAdminContextMock.mockResolvedValue({ userId: "admin-1", serviceClient });
    saveConfigPatchMock.mockResolvedValue({
      version: 7,
      updatedAt: "2026-04-02T00:00:00.000Z",
      error: null,
    });

    const response = await handler(new Request("http://localhost", {
      method: "POST",
      body: JSON.stringify({ key: "pro_post_char_cap", value: 50000 }),
    }));

    expect(response.status).toBe(200);
    expect(saveConfigPatchMock).toHaveBeenCalledWith(
      serviceClient,
      "admin-1",
      expect.objectContaining({
        pro_post_char_cap: 50000,
      })
    );
  });

  it("supports legacy app-control toggles", async () => {
    const builder = createQueryBuilder({ data: null, error: null });
    const serviceClient = { from: jest.fn(() => builder) };
    const { handler, requireAdminContextMock, saveConfigPatchMock } = await loadHandler();
    requireAdminContextMock.mockResolvedValue({ userId: "admin-1", serviceClient });
    saveConfigPatchMock.mockResolvedValue({
      version: 8,
      updatedAt: "2026-04-02T00:00:00.000Z",
      error: null,
    });

    const response = await handler(new Request("http://localhost", {
      method: "POST",
      body: JSON.stringify({ key: "hot_stories_enabled", value: false }),
    }));

    expect(response.status).toBe(200);
    expect(saveConfigPatchMock).toHaveBeenCalledWith(
      serviceClient,
      "admin-1",
      expect.objectContaining({
        hot_stories_enabled: false,
      })
    );
  });

  it("treats story_intake_search_enabled as a compatibility no-op", async () => {
    const builder = createQueryBuilder({ data: null, error: null });
    const serviceClient = { from: jest.fn(() => builder) };
    const { handler, requireAdminContextMock, saveConfigPatchMock } = await loadHandler();
    requireAdminContextMock.mockResolvedValue({ userId: "admin-1", serviceClient });
    saveConfigPatchMock.mockResolvedValue({
      version: 9,
      updatedAt: "2026-04-02T00:00:00.000Z",
      error: null,
    });

    const response = await handler(new Request("http://localhost", {
      method: "POST",
      body: JSON.stringify({ key: "story_intake_search_enabled", value: true }),
    }));

    expect(response.status).toBe(200);
    expect(saveConfigPatchMock).toHaveBeenCalledWith(serviceClient, "admin-1", {});
  });

  it("rejects unsupported voices in allowlists", async () => {
    const { handler, requireAdminContextMock } = await loadHandler();
    requireAdminContextMock.mockResolvedValue({ userId: "admin-1", serviceClient: serviceClientMock });

    const response = await handler(new Request("http://localhost", {
      method: "POST",
      body: JSON.stringify({ key: "free_voice_allowlist", value: ["Puck", "InvalidVoice"] }),
    }));

    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.detail).toBe("free_voice_allowlist contains unsupported voice 'InvalidVoice'");
  });
});
