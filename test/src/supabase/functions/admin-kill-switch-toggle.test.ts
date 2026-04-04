import path from "node:path";
import { jest } from "@jest/globals";
import { createMockFunction } from "../../test-utils";

type EdgeHandler = (request: Request) => Promise<Response> | Response;

interface QueryBuilder {
  upsert: jest.MockedFunction<any>;
  insert: jest.MockedFunction<any>;
}

interface QueryBuilders {
  admin_lockdown: QueryBuilder;
  admin_audit_log: QueryBuilder;
}

function createMockQueryBuilder(): QueryBuilder {
  const builder: any = {};
  builder.upsert = createMockFunction<(payload: Record<string, unknown>, opts?: Record<string, unknown>) => QueryBuilder>();
  builder.insert = createMockFunction<(payload: Record<string, unknown>) => QueryBuilder>();
  return builder as QueryBuilder;
}

async function loadHandler(): Promise<{
  handler: EdgeHandler;
  requireOwnerContextMock: jest.MockedFunction<any>;
}> {
  jest.resetModules();
  let capturedHandler: EdgeHandler | null = null;
  Object.defineProperty(globalThis, "Deno", {
    value: { serve: jest.fn((handler: EdgeHandler) => { capturedHandler = handler; }) },
    configurable: true,
    writable: true,
  });
  const requireOwnerContextMock = createMockFunction<(request: Request, requestId: string) => Promise<{ userId: string; serviceClient: { from: jest.MockedFunction<(table: string) => QueryBuilder> } }>>();
  const authPath = path.resolve(__dirname, "../../../../supabase/functions/_shared/auth.ts");
  const sentryPath = path.resolve(__dirname, "../../../../supabase/functions/_shared/sentry.ts");
  const indexPath = path.resolve(__dirname, "../../../../supabase/functions/admin-kill-switch-toggle/index.ts");
  jest.doMock("jsr:@supabase/functions-js/edge-runtime.d.ts", () => ({}), { virtual: true });
  jest.doMock(authPath, () => ({ requireOwnerContext: requireOwnerContextMock }));
  jest.doMock(sentryPath, () => ({
    initSentry: jest.fn(),
    serveWithSentry: (name: string, handler: EdgeHandler) => (globalThis as any).Deno.serve(handler),
  }));
  require(indexPath);
  return { handler: capturedHandler!, requireOwnerContextMock };
}

describe("supabase/functions/admin-kill-switch-toggle", () => {
  it("returns 405 for non-POST requests", async () => {
    const { handler } = await loadHandler();
    const response = await handler(new Request("http://localhost", { method: "GET" }));
    expect(response.status).toBe(405);
  });

  it("validates enabled is required", async () => {
    const { handler, requireOwnerContextMock } = await loadHandler();
    const builder = createMockQueryBuilder();
    const serviceClient = { from: createMockFunction<(table: string) => QueryBuilder>().mockReturnValue(builder) };
    requireOwnerContextMock.mockResolvedValue({ userId: "owner-1", serviceClient });

    const response = await handler(new Request("http://localhost", {
      method: "POST",
      body: JSON.stringify({ reason: "maintenance" }),
    }));

    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.detail).toBe("enabled(boolean) is required.");
  });

  it("validates enabled is a boolean", async () => {
    const { handler, requireOwnerContextMock } = await loadHandler();
    const builder = createMockQueryBuilder();
    const serviceClient = { from: createMockFunction<(table: string) => QueryBuilder>().mockReturnValue(builder) };
    requireOwnerContextMock.mockResolvedValue({ userId: "owner-1", serviceClient });

    const response = await handler(new Request("http://localhost", {
      method: "POST",
      body: JSON.stringify({ enabled: "true" }),
    }));

    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.detail).toBe("enabled(boolean) is required.");
  });

  it("successfully toggles kill switch", async () => {
    const { handler, requireOwnerContextMock } = await loadHandler();
    const builders: QueryBuilders = {
      admin_lockdown: createMockQueryBuilder(),
      admin_audit_log: createMockQueryBuilder(),
    };
    builders.admin_lockdown.upsert.mockResolvedValue({ error: null });
    builders.admin_audit_log.insert.mockResolvedValue({ error: null });
    const serviceClient = {
      from: createMockFunction<(table: string) => QueryBuilder>().mockImplementation((table: string) => {
        switch (table) {
          case "admin_lockdown":
            return builders.admin_lockdown;
          case "admin_audit_log":
            return builders.admin_audit_log;
          default:
            return createMockQueryBuilder();
        }
      }),
    };
    requireOwnerContextMock.mockResolvedValue({ userId: "owner-1", serviceClient });

    const response = await handler(new Request("http://localhost", {
      method: "POST",
      body: JSON.stringify({ enabled: true, reason: "Emergency maintenance" }),
    }));

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.success).toBe(true);
    expect(builders.admin_lockdown.upsert).toHaveBeenCalledWith(
      {
        id: 1,
        is_enabled: true,
        reason: "Emergency maintenance",
        updated_by: "owner-1",
      },
      { onConflict: "id" }
    );
    expect(builders.admin_audit_log.insert).toHaveBeenCalled();
  });
});
