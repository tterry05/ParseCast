import path from "node:path";
import { jest } from "@jest/globals";

type EdgeHandler = (request: Request) => Promise<Response> | Response;

interface QueryBuilder {
  insert: jest.MockedFunction<any>;
}

function createMockQueryBuilder(): QueryBuilder {
  const builder: any = {};
  builder.insert = jest.fn();
  return builder as QueryBuilder;
}

async function loadHandler(): Promise<{
  handler: EdgeHandler;
  requireAdminContextMock: jest.MockedFunction<any>;
  clearConfigCacheMock: jest.MockedFunction<any>;
  saveConfigPatchMock: jest.MockedFunction<any>;
}> {
  jest.resetModules();
  let capturedHandler: EdgeHandler | null = null;
  Object.defineProperty(globalThis, "Deno", {
    value: { serve: jest.fn((handler: EdgeHandler) => { capturedHandler = handler; }) },
    configurable: true,
    writable: true,
  });
  const requireAdminContextMock = jest.fn();
  const clearConfigCacheMock = jest.fn();
  const saveConfigPatchMock = jest.fn();
  const authPath = path.resolve(__dirname, "../../../../supabase/functions/_shared/auth.ts");
  const configPath = path.resolve(__dirname, "../../../../supabase/functions/_shared/config.ts");
  const sentryPath = path.resolve(__dirname, "../../../../supabase/functions/_shared/sentry.ts");
  const indexPath = path.resolve(__dirname, "../../../../supabase/functions/admin-safety-rules-update/index.ts");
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
  return { handler: capturedHandler!, requireAdminContextMock, clearConfigCacheMock, saveConfigPatchMock };
}

describe("supabase/functions/admin-safety-rules-update", () => {
  it("returns 405 for non-POST requests", async () => {
    const { handler } = await loadHandler();
    const response = await handler(new Request("http://localhost", { method: "GET" }));
    expect(response.status).toBe(405);
  });

  it("validates minimumTextLength is non-negative when provided", async () => {
    const { handler, requireAdminContextMock } = await loadHandler();
    const builder = createMockQueryBuilder();
    const serviceClient = { from: jest.fn(() => builder) };
    requireAdminContextMock.mockResolvedValue({ userId: "admin-1", serviceClient });

    const response = await handler(new Request("http://localhost", {
      method: "POST",
      body: JSON.stringify({ minimumTextLength: -10 }),
    }));

    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.detail).toBe("minimumTextLength must be a non-negative integer when provided.");
  });

  it("validates at least one field is provided", async () => {
    const { handler, requireAdminContextMock } = await loadHandler();
    const builder = createMockQueryBuilder();
    const serviceClient = { from: jest.fn(() => builder) };
    requireAdminContextMock.mockResolvedValue({ userId: "admin-1", serviceClient });

    const response = await handler(new Request("http://localhost", {
      method: "POST",
      body: JSON.stringify({}),
    }));

    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.detail).toBe("At least one safety rule field must be provided.");
  });

  it("successfully updates safety rules", async () => {
    const { handler, requireAdminContextMock, clearConfigCacheMock, saveConfigPatchMock } = await loadHandler();
    const builder = createMockQueryBuilder();
    builder.insert.mockResolvedValue({ error: null });
    const serviceClient = { from: jest.fn(() => builder) };
    requireAdminContextMock.mockResolvedValue({ userId: "admin-1", serviceClient });
    saveConfigPatchMock.mockResolvedValue({
      version: 4,
      updatedAt: "2026-04-01T00:00:00.000Z",
      error: null,
    });

    const response = await handler(new Request("http://localhost", {
      method: "POST",
      body: JSON.stringify({
        minimumTextLength: 50,
        nsfwAllowed: false,
      }),
    }));

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.success).toBe(true);
    expect(saveConfigPatchMock).toHaveBeenCalledWith(
      serviceClient,
      "admin-1",
      expect.objectContaining({
        minimum_text_length: 50,
        nsfw_allowed: false,
      })
    );
    expect(clearConfigCacheMock).toHaveBeenCalled();
  });
});
