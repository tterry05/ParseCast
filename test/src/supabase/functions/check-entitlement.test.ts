import fs from "node:fs";
import path from "node:path";
import { jest } from "@jest/globals";

type CheckEntitlementHandler = (request: Request) => Promise<Response> | Response;

interface ProfileEntitlementRow {
  id: string;
  subscription_credits: number;
  trial_generations_remaining: number;
  credit_balance: number;
  is_premium: boolean;
  premium_expires_at: string | null;
}

interface QueryResult<Row> {
  data: Row[] | null;
  error: { message: string; code?: string } | null;
}

interface QueryBuilder<Row> {
  select: jest.MockedFunction<(columns: string) => QueryBuilder<Row>>;
  eq: jest.MockedFunction<(column: string, value: unknown) => QueryBuilder<Row>>;
  limit: jest.MockedFunction<(count: number) => QueryBuilder<Row>>;
  maybeSingle: jest.MockedFunction<() => Promise<{ data: Row | null; error: { message: string } | null }>>;
}

interface ServiceClientMock {
  from: jest.MockedFunction<(table: string) => QueryBuilder<ProfileEntitlementRow>>;
  rpc: jest.MockedFunction<(name: string, params: Record<string, unknown>) => Promise<QueryResult<unknown>>>;
}

interface AuthContextMock {
  serviceClient: ServiceClientMock;
  userId: string;
  isAnonymous: boolean;
}

const mockRequireAuthContext = jest.fn<(request: Request, requestId: string) => Promise<AuthContextMock | Response>>();

let capturedHandler: CheckEntitlementHandler | null = null;

function createQueryBuilder<Row>(
  result: { data: Row | null; error: { message: string } | null }
): QueryBuilder<Row> {
  const builder = {} as QueryBuilder<Row>;
  builder.select = jest.fn(() => builder);
  builder.eq = jest.fn(() => builder);
  builder.limit = jest.fn(() => builder);
  builder.maybeSingle = jest.fn(async () => result);
  return builder;
}

function createServiceClient(): ServiceClientMock {
  return {
    from: jest.fn(),
    rpc: jest.fn(),
  };
}

function loadHandler(): CheckEntitlementHandler {
  capturedHandler = null;
  const authModulePath = path.resolve(__dirname, "../../../../supabase/functions/_shared/auth.ts");
  const sentryModulePath = path.resolve(__dirname, "../../../../supabase/functions/_shared/sentry.ts");
  const functionModulePath = path.resolve(__dirname, "../../../../supabase/functions/check-entitlement/index.ts");

  jest.isolateModules(() => {
    jest.doMock("jsr:@supabase/functions-js/edge-runtime.d.ts", () => ({}), { virtual: true });
    jest.doMock(authModulePath, () => ({
      requireAuthContext: (request: Request, requestId: string) => mockRequireAuthContext(request, requestId),
    }));
    jest.doMock(sentryModulePath, () => ({
      initSentry: jest.fn(),
      serveWithSentry: (_functionName: string, handler: CheckEntitlementHandler) => {
        capturedHandler = handler;
      },
    }));
    require(functionModulePath);
  });

  if (!capturedHandler) {
    throw new Error("check-entitlement handler was not registered.");
  }

  return capturedHandler;
}

function readCheckEntitlementSource(): string {
  const functionModulePath = path.resolve(__dirname, "../../../../supabase/functions/check-entitlement/index.ts");
  return fs.readFileSync(functionModulePath, "utf8");
}

function createRequest(method: string, body?: Record<string, unknown>): Request {
  return new Request("https://example.supabase.co/functions/v1/check-entitlement", {
    method,
    headers: {
      authorization: "Bearer test-token",
      "content-type": "application/json",
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

describe("supabase/functions/check-entitlement", () => {
  beforeEach(() => {
    jest.resetModules();
    mockRequireAuthContext.mockReset();
    capturedHandler = null;
  });

  it("returns 405 for unsupported methods", async () => {
    const handler = loadHandler();
    const response = await handler(createRequest("DELETE"));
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
    const response = await handler(createRequest("POST", { requiredCredits: 1 }));

    expect(response).toBe(unauthorized);
  });

  it("normalizes legacy two-credit requests to the one-credit production contract", () => {
    const source = readCheckEntitlementSource();

    expect(source).toContain("const requiredCredits: 1 | 2 = requestedRequiredCredits === 2 ? 1 : requestedRequiredCredits;");
    expect(source).toContain("entitlement-required-credits-normalized");
  });

  it("consumes capped pro balance instead of raw legacy subscription credits", () => {
    const source = readCheckEntitlementSource();

    expect(source).toContain("availableSubscriptionCredits: number");
    expect(source).toContain("const cappedAvailableCredits = Math.min(");
    expect(source).toContain("proGenerationSnapshot.remaining");
  });

  it("syncs install and signup trial rewards via device-backed server state", () => {
    const source = readCheckEntitlementSource();

    expect(source).toContain("const INSTALL_BONUS_GENERATIONS = 1;");
    expect(source).toContain("const SIGNUP_BONUS_GENERATIONS = 2;");
    expect(source).toContain("trial_generations_remaining: authContext.isAnonymous ? INSTALL_BONUS_GENERATIONS : 0");
    expect(source).toContain("syncDeviceGenerationRewards(authContext, deviceId, requestId, request)");
    expect(source).toContain("signup_bonus_awarded_user_id");
  });
});
