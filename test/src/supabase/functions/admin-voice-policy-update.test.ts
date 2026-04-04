import path from "node:path";
import { jest } from "@jest/globals";

type EdgeHandler = (request: Request) => Promise<Response> | Response;

interface QueryBuilder {
  select: jest.MockedFunction<any>;
  eq: jest.MockedFunction<any>;
  limit: jest.MockedFunction<any>;
  maybeSingle: jest.MockedFunction<any>;
  upsert: jest.MockedFunction<any>;
  insert: jest.MockedFunction<any>;
}

function createMockQueryBuilder(): QueryBuilder {
  const builder: any = {};
  builder.select = jest.fn(() => builder);
  builder.eq = jest.fn(() => builder);
  builder.limit = jest.fn(() => builder);
  builder.maybeSingle = jest.fn();
  builder.upsert = jest.fn();
  builder.insert = jest.fn();
  return builder as QueryBuilder;
}

async function loadHandler(): Promise<{
  handler: EdgeHandler;
  requireAdminContextMock: jest.MockedFunction<any>;
  clearConfigCacheMock: jest.MockedFunction<any>;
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
  const authPath = path.resolve(__dirname, "../../../../supabase/functions/_shared/auth.ts");
  const configPath = path.resolve(__dirname, "../../../../supabase/functions/_shared/config.ts");
  const sentryPath = path.resolve(__dirname, "../../../../supabase/functions/_shared/sentry.ts");
  const indexPath = path.resolve(__dirname, "../../../../supabase/functions/admin-voice-policy-update/index.ts");
  jest.doMock("jsr:@supabase/functions-js/edge-runtime.d.ts", () => ({}), { virtual: true });
  jest.doMock(authPath, () => ({ requireAdminContext: requireAdminContextMock }));
  jest.doMock(configPath, () => ({ clearConfigCache: clearConfigCacheMock }));
  jest.doMock(sentryPath, () => ({
    initSentry: jest.fn(),
    serveWithSentry: (name: string, handler: EdgeHandler) => (globalThis as any).Deno.serve(handler),
  }));
  require(indexPath);
  return { handler: capturedHandler!, requireAdminContextMock, clearConfigCacheMock };
}

describe("supabase/functions/admin-voice-policy-update", () => {
  it("returns 405 for non-POST requests", async () => {
    const { handler } = await loadHandler();
    const response = await handler(new Request("http://localhost", { method: "GET" }));
    expect(response.status).toBe(405);
  });

  it("validates mode is required", async () => {
    const { handler, requireAdminContextMock } = await loadHandler();
    const builder = createMockQueryBuilder();
    const serviceClient = { from: jest.fn(() => builder) };
    requireAdminContextMock.mockResolvedValue({ userId: "admin-1", serviceClient });

    const response = await handler(new Request("http://localhost", {
      method: "POST",
      body: JSON.stringify({ voiceGenerationProOnly: true }),
    }));

    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.detail).toBe("mode is required and must be a supported cache precedence mode.");
  });

  it("validates mode is a supported value", async () => {
    const { handler, requireAdminContextMock } = await loadHandler();
    const builder = createMockQueryBuilder();
    const serviceClient = { from: jest.fn(() => builder) };
    requireAdminContextMock.mockResolvedValue({ userId: "admin-1", serviceClient });

    const response = await handler(new Request("http://localhost", {
      method: "POST",
      body: JSON.stringify({ mode: "invalid_mode" }),
    }));

    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.detail).toBe("mode is required and must be a supported cache precedence mode.");
  });

  it("successfully updates voice policy", async () => {
    const { handler, requireAdminContextMock, clearConfigCacheMock } = await loadHandler();
    const builder = createMockQueryBuilder();
    builder.maybeSingle.mockResolvedValue({ data: { version: 2 }, error: null });
    builder.upsert.mockResolvedValue({ error: null });
    builder.insert.mockResolvedValue({ error: null });
    const serviceClient = { from: jest.fn(() => builder) };
    requireAdminContextMock.mockResolvedValue({ userId: "admin-1", serviceClient });

    const response = await handler(new Request("http://localhost", {
      method: "POST",
      body: JSON.stringify({
        mode: "match_requested_voice",
        voiceGenerationAllowedOnCacheHit: false,
        voiceGenerationProOnly: true,
        maxVoiceVariantsPerStory: 3,
        defaultVoiceId: "puck",
      }),
    }));

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.success).toBe(true);
    expect(builder.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        key: "cache_precedence_mode",
        value: "match_requested_voice",
        changed_by: "admin-1",
        version: 3,
      }),
      { onConflict: "key" }
    );
    expect(clearConfigCacheMock).toHaveBeenCalled();
  });
});
