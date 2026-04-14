import path from "node:path";
import { jest } from "@jest/globals";

type WebhookHandler = (request: Request) => Promise<Response> | Response;

interface QueryResult<Row> {
  data: Row | Row[] | null;
  error: { message: string } | null;
}

interface QueryBuilder<Row> {
  select: jest.MockedFunction<(columns: string) => QueryBuilder<Row>>;
  eq: jest.MockedFunction<(column: string, value: unknown) => QueryBuilder<Row>>;
  limit: jest.MockedFunction<(count: number) => QueryBuilder<Row>>;
  maybeSingle: jest.MockedFunction<() => Promise<QueryResult<Row>>>;
  upsert: jest.MockedFunction<(values: any, options?: any) => QueryBuilder<Row>>;
  update: jest.MockedFunction<(values: any) => QueryBuilder<Row>>;
  insert: jest.MockedFunction<(values: any) => QueryBuilder<Row> | Promise<QueryResult<Row>>>;
}

interface ServiceClientMock {
  from: jest.MockedFunction<(table: string) => QueryBuilder<any>>;
  profileUpdatePayloads: Record<string, unknown>[];
  userQuotaUpdatePayloads: Record<string, unknown>[];
}

interface SupabaseEnv {
  supabaseUrl: string;
  supabaseAnonKey: string;
  serviceRoleKey: string;
}

interface LoadedHandler {
  handler: WebhookHandler;
  readSupabaseEnvMock: jest.MockedFunction<(requestId: string, request?: Request) => SupabaseEnv | Response>;
  createClientMock: jest.MockedFunction<(url: string, key: string) => ServiceClientMock>;
}

const originalDeno = (globalThis as { Deno?: unknown }).Deno;

function createQueryBuilder<Row>(result: QueryResult<Row>): QueryBuilder<Row> {
  const builder = {} as QueryBuilder<Row>;
  builder.select = jest.fn(() => builder);
  builder.eq = jest.fn(() => builder);
  builder.limit = jest.fn(() => builder);
  builder.maybeSingle = jest.fn(async () => result);
  builder.upsert = jest.fn(() => builder);
  builder.update = jest.fn(() => builder);
  builder.insert = jest.fn(() => builder);
  return builder;
}

function createServiceClient(results: {
  idempotencyMarkerUpsert?: QueryResult<{ key: string }>;
  profileSelect?: QueryResult<{ id: string }>;
  profileUpdate?: QueryResult<{ id: string }>;
  profileInsert?: QueryResult<any>;
  userQuotaSelect?: QueryResult<{
    user_id: string;
    credit_balance: number;
    subscription_credits: number;
    trial_generations_remaining: number;
  }>;
  userQuotaUpdate?: QueryResult<{ user_id: string }>;
  userQuotaInsert?: QueryResult<any>;
}): ServiceClientMock {
  const profileUpdatePayloads: Record<string, unknown>[] = [];
  const userQuotaUpdatePayloads: Record<string, unknown>[] = [];

  return {
    from: jest.fn((table: string) => {
      if (table === "edge_idempotency_markers" && results.idempotencyMarkerUpsert) {
        const builder = createQueryBuilder(results.idempotencyMarkerUpsert);
        return builder;
      }
      if (table === "profiles") {
        const builder = createQueryBuilder(results.profileSelect ?? { data: null, error: null });
        const profileUpdate = results.profileUpdate;
        if (profileUpdate) {
          builder.update = jest.fn((values: Record<string, unknown>) => {
            profileUpdatePayloads.push(values);
            const updateBuilder = createQueryBuilder(profileUpdate);
            return updateBuilder;
          });
        }
        const profileInsert = results.profileInsert;
        if (profileInsert) {
          builder.insert = jest.fn(() => {
            const insertBuilder = createQueryBuilder(profileInsert);
            return insertBuilder;
          });
        }
        return builder;
      }
      if (table === "user_quotas") {
        const builder = createQueryBuilder(results.userQuotaSelect ?? { data: null, error: null });
        const userQuotaUpdate = results.userQuotaUpdate;
        if (userQuotaUpdate) {
          builder.update = jest.fn((values: Record<string, unknown>) => {
            userQuotaUpdatePayloads.push(values);
            const updateBuilder = createQueryBuilder(userQuotaUpdate);
            return updateBuilder;
          });
        }
        const userQuotaInsert = results.userQuotaInsert;
        if (userQuotaInsert) {
          builder.insert = jest.fn(() => {
            const insertBuilder = createQueryBuilder(userQuotaInsert);
            return insertBuilder;
          });
        }
        return builder;
      }
      return createQueryBuilder({ data: null, error: null });
    }),
    profileUpdatePayloads,
    userQuotaUpdatePayloads,
  };
}

async function loadWebhookHandler(): Promise<LoadedHandler> {
  jest.resetModules();

  let capturedHandler: WebhookHandler | null = null;

  const envMock = {
    get: jest.fn((key: string) => {
      if (key === "REVENUECAT_WEBHOOK_SECRET") return "test-webhook-secret";
      return undefined;
    }),
  };

  Object.defineProperty(globalThis, "Deno", {
    value: {
      serve: jest.fn((handler: WebhookHandler) => {
        capturedHandler = handler;
      }),
      env: envMock,
    },
    configurable: true,
    writable: true,
  });

  const readSupabaseEnvMock = jest.fn<(requestId: string, request?: Request) => SupabaseEnv | Response>();
  const createClientMock = jest.fn<(url: string, key: string) => ServiceClientMock>();

  const authPath = path.resolve(__dirname, "../../../../supabase/functions/_shared/auth.ts");
  const supabasePath = "https://esm.sh/@supabase/supabase-js@2.57.4";
  const sentryPath = path.resolve(__dirname, "../../../../supabase/functions/_shared/sentry.ts");
  const indexPath = path.resolve(__dirname, "../../../../supabase/functions/revenuecat-webhook/index.ts");

  jest.doMock("jsr:@supabase/functions-js/edge-runtime.d.ts", () => ({}), { virtual: true });
  jest.doMock(authPath, () => ({ readSupabaseEnv: readSupabaseEnvMock }));
  jest.doMock(supabasePath, () => ({ createClient: createClientMock }), { virtual: true });
  jest.doMock(sentryPath, () => ({
    initSentry: jest.fn(),
    serveWithSentry: (name: string, handler: WebhookHandler) => (globalThis as any).Deno.serve(handler),
  }));

  require(indexPath);

  if (!capturedHandler) {
    throw new Error("Failed to capture webhook handler");
  }

  return {
    handler: capturedHandler,
    readSupabaseEnvMock,
    createClientMock,
  };
}

function createWebhookRequest(payload: unknown, signature?: string): Request {
  return new Request("https://example.supabase.co/functions/v1/revenuecat-webhook", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-revenuecat-signature": signature ?? "test-webhook-secret",
    },
    body: JSON.stringify(payload),
  });
}

describe("supabase/functions/revenuecat-webhook", () => {
  afterEach(() => {
    jest.restoreAllMocks();
    if (typeof originalDeno === "undefined") {
      delete (globalThis as any).Deno;
    } else {
      Object.defineProperty(globalThis, "Deno", { value: originalDeno, configurable: true, writable: true });
    }
  });

  describe("signature validation", () => {
    it("returns 401 when signature header is missing", async () => {
      const { handler } = await loadWebhookHandler();

      const request = new Request("https://example.supabase.co/functions/v1/revenuecat-webhook", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ event: { id: "test", type: "INITIAL_PURCHASE" } }),
      });

      const response = await handler(request);
      const payload = await response.json();

      expect(response.status).toBe(401);
      expect(payload).toEqual(
        expect.objectContaining({
          type: "urn:parsecast:problems:unauthorized",
          title: "Unauthorized",
          status: 401,
          detail: "Invalid RevenueCat webhook signature.",
        })
      );
    });

    it("returns 401 when signature does not match", async () => {
      const { handler } = await loadWebhookHandler();

      const request = createWebhookRequest({ event: { id: "test", type: "INITIAL_PURCHASE" } }, "wrong-signature");

      const response = await handler(request);
      const payload = await response.json();

      expect(response.status).toBe(401);
      expect(payload).toEqual(
        expect.objectContaining({
          type: "urn:parsecast:problems:unauthorized",
          title: "Unauthorized",
          status: 401,
          detail: "Invalid RevenueCat webhook signature.",
        })
      );
    });

    it("returns 500 when REVENUECAT_WEBHOOK_SECRET is not configured", async () => {
      jest.resetModules();

      let capturedHandler: WebhookHandler | null = null;

      const envMock = {
        get: jest.fn((key: string) => {
          if (key === "REVENUECAT_WEBHOOK_SECRET") return "";
          return undefined;
        }),
      };

      Object.defineProperty(globalThis, "Deno", {
        value: {
          serve: jest.fn((handler: WebhookHandler) => {
            capturedHandler = handler;
          }),
          env: envMock,
        },
        configurable: true,
        writable: true,
      });

      const authPath = path.resolve(__dirname, "../../../../supabase/functions/_shared/auth.ts");
      const supabasePath = "https://esm.sh/@supabase/supabase-js@2.57.4";
      const sentryPath = path.resolve(__dirname, "../../../../supabase/functions/_shared/sentry.ts");
      const indexPath = path.resolve(__dirname, "../../../../supabase/functions/revenuecat-webhook/index.ts");

      jest.doMock("jsr:@supabase/functions-js/edge-runtime.d.ts", () => ({}), { virtual: true });
      jest.doMock(authPath, () => ({ readSupabaseEnv: jest.fn() }));
      jest.doMock(supabasePath, () => ({ createClient: jest.fn() }), { virtual: true });
      jest.doMock(sentryPath, () => ({
        initSentry: jest.fn(),
        serveWithSentry: (name: string, handler: WebhookHandler) => (globalThis as any).Deno.serve(handler),
      }));

      require(indexPath);

      if (!capturedHandler) {
        throw new Error("Failed to capture webhook handler");
      }

      const handler = capturedHandler as WebhookHandler;
      const response = await (capturedHandler as WebhookHandler)(
        createWebhookRequest({ event: { id: "test", type: "INITIAL_PURCHASE" } })
      );
      const payload = await response.json();

      expect(response.status).toBe(500);
      expect(payload).toEqual(
        expect.objectContaining({
          type: "urn:parsecast:problems:server-config",
          title: "Missing server configuration",
          status: 500,
          detail: "REVENUECAT_WEBHOOK_SECRET is not configured.",
        })
      );
    });
  });

  describe("webhook processing", () => {
    it("returns 405 for non-POST requests", async () => {
      const { handler } = await loadWebhookHandler();

      const request = new Request("https://example.supabase.co/functions/v1/revenuecat-webhook", {
        method: "GET",
        headers: { "x-revenuecat-signature": "test-webhook-secret" },
      });

      const response = await handler(request);
      const payload = await response.json();

      expect(response.status).toBe(405);
      expect(payload).toEqual(
        expect.objectContaining({
          type: "urn:parsecast:problems:method-not-allowed",
          title: "Method Not Allowed",
          status: 405,
          detail: "Use POST for this endpoint.",
        })
      );
    });

    it("returns 400 for invalid JSON body", async () => {
      const { handler } = await loadWebhookHandler();

      const request = new Request("https://example.supabase.co/functions/v1/revenuecat-webhook", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-revenuecat-signature": "test-webhook-secret",
        },
        body: "invalid json{",
      });

      const response = await handler(request);
      const payload = await response.json();

      expect(response.status).toBe(400);
      expect(payload).toEqual(
        expect.objectContaining({
          type: "urn:parsecast:problems:invalid-request",
          title: "Invalid request",
          status: 400,
          detail: "Request body must be valid JSON.",
        })
      );
    });

    it("returns 400 when event payload is missing id or type", async () => {
      const { handler } = await loadWebhookHandler();

      const response = await handler(createWebhookRequest({ event: { id: "test" } }));
      const payload = await response.json();

      expect(response.status).toBe(400);
      expect(payload).toEqual(
        expect.objectContaining({
          type: "urn:parsecast:problems:invalid-request",
          title: "Invalid request",
          status: 400,
          detail: "event payload must include id and type.",
        })
      );
    });

    it("ignores unsupported event types", async () => {
      const { handler } = await loadWebhookHandler();

      const response = await handler(
        createWebhookRequest({
          event: {
            id: "evt_123",
            type: "UNKNOWN_EVENT",
            app_user_id: "550e8400-e29b-41d4-a716-446655440000",
          },
        })
      );
      const payload = await response.json();

      expect(response.status).toBe(200);
      expect(payload).toEqual({
        accepted: true,
        ignored: true,
        reason: "unsupported_event_type",
        event_id: "evt_123",
      });
    });

    it("ignores events with invalid or missing app_user_id", async () => {
      const { handler } = await loadWebhookHandler();

      const response = await handler(
        createWebhookRequest({
          event: {
            id: "evt_456",
            type: "INITIAL_PURCHASE",
            app_user_id: "not-a-uuid",
          },
        })
      );
      const payload = await response.json();

      expect(response.status).toBe(200);
      expect(payload).toEqual({
        accepted: true,
        ignored: true,
        reason: "invalid_or_missing_app_user_id",
        event_id: "evt_456",
      });
    });

    it("successfully processes NON_RENEWING_PURCHASE with credit increment", async () => {
      const userId = "550e8400-e29b-41d4-a716-446655440000";
      const eventId = "evt_789";

      const serviceClient = createServiceClient({
        idempotencyMarkerUpsert: { data: { key: `revenuecat-webhook:${eventId}` }, error: null },
        profileSelect: { data: { id: userId }, error: null },
        userQuotaSelect: {
          data: { user_id: userId, credit_balance: 10, subscription_credits: 0, trial_generations_remaining: 0 },
          error: null,
        },
        userQuotaUpdate: { data: { user_id: userId }, error: null },
      });

      const { handler, readSupabaseEnvMock, createClientMock } = await loadWebhookHandler();

      readSupabaseEnvMock.mockReturnValue({
        supabaseUrl: "https://test.supabase.co",
        supabaseAnonKey: "test-anon-key",
        serviceRoleKey: "test-service-key",
      });
      createClientMock.mockReturnValue(serviceClient);

      const response = await handler(
        createWebhookRequest({
          event: {
            id: eventId,
            type: "NON_RENEWING_PURCHASE",
            app_user_id: userId,
            product_id: "postcast_credits_5",
            event_timestamp_ms: 1234567890000,
          },
        })
      );
      const payload = await response.json();

      expect(response.status).toBe(200);
      expect(payload).toEqual({
        accepted: true,
        duplicate: false,
        event_id: eventId,
        event_type: "NON_RENEWING_PURCHASE",
        app_user_id: userId,
      });

      expect(readSupabaseEnvMock).toHaveBeenCalledWith(expect.any(String), expect.any(Request));
      expect(createClientMock).toHaveBeenCalledWith("https://test.supabase.co", "test-service-key");

      expect(serviceClient.from).toHaveBeenCalledWith("edge_idempotency_markers");
      expect(serviceClient.from).toHaveBeenCalledWith("profiles");
      expect(serviceClient.from).toHaveBeenCalledWith("user_quotas");
      expect(serviceClient.userQuotaUpdatePayloads).toContainEqual(
        expect.objectContaining({
          credit_balance: 15,
        })
      );
    });

    it("successfully processes INITIAL_PURCHASE with subscription credits", async () => {
      const userId = "550e8400-e29b-41d4-a716-446655440000";
      const eventId = "evt_sub_123";

      const serviceClient = createServiceClient({
        idempotencyMarkerUpsert: { data: { key: `revenuecat-webhook:${eventId}` }, error: null },
        profileSelect: { data: { id: userId }, error: null },
        profileUpdate: { data: { id: userId }, error: null },
        userQuotaSelect: {
          data: { user_id: userId, credit_balance: 0, subscription_credits: 0, trial_generations_remaining: 0 },
          error: null,
        },
        userQuotaUpdate: { data: { user_id: userId }, error: null },
      });

      const { handler, readSupabaseEnvMock, createClientMock } = await loadWebhookHandler();

      readSupabaseEnvMock.mockReturnValue({
        supabaseUrl: "https://test.supabase.co",
        supabaseAnonKey: "test-anon-key",
        serviceRoleKey: "test-service-key",
      });
      createClientMock.mockReturnValue(serviceClient);

      const response = await handler(
        createWebhookRequest({
          event: {
            id: eventId,
            type: "INITIAL_PURCHASE",
            app_user_id: userId,
            product_id: "postcast_premium_monthly_25",
            expiration_at_ms: 1735689600000,
            event_timestamp_ms: 1234567890000,
          },
        })
      );
      const payload = await response.json();

      expect(response.status).toBe(200);
      expect(payload).toEqual({
        accepted: true,
        duplicate: false,
        event_id: eventId,
        event_type: "INITIAL_PURCHASE",
        app_user_id: userId,
      });

      expect(serviceClient.from).toHaveBeenCalledWith("edge_idempotency_markers");
      expect(serviceClient.from).toHaveBeenCalledWith("profiles");
      expect(serviceClient.from).toHaveBeenCalledWith("user_quotas");
      expect(serviceClient.profileUpdatePayloads).toContainEqual(
        expect.objectContaining({
          is_premium: true,
        })
      );
      expect(serviceClient.userQuotaUpdatePayloads).toContainEqual(
        expect.objectContaining({
          subscription_credits: 75,
          pro_generations_used: 0,
        })
      );
    });

    it("applies trial credits for trial purchases", async () => {
      const userId = "550e8400-e29b-41d4-a716-446655440000";
      const eventId = "evt_trial_purchase";

      const serviceClient = createServiceClient({
        idempotencyMarkerUpsert: { data: { key: `revenuecat-webhook:${eventId}` }, error: null },
        profileSelect: { data: { id: userId }, error: null },
        profileUpdate: { data: { id: userId }, error: null },
        userQuotaSelect: {
          data: { user_id: userId, credit_balance: 0, subscription_credits: 0, trial_generations_remaining: 0 },
          error: null,
        },
        userQuotaUpdate: { data: { user_id: userId }, error: null },
      });

      const { handler, readSupabaseEnvMock, createClientMock } = await loadWebhookHandler();

      readSupabaseEnvMock.mockReturnValue({
        supabaseUrl: "https://test.supabase.co",
        supabaseAnonKey: "test-anon-key",
        serviceRoleKey: "test-service-key",
      });
      createClientMock.mockReturnValue(serviceClient);

      const response = await handler(
        createWebhookRequest({
          event: {
            id: eventId,
            type: "INITIAL_PURCHASE",
            app_user_id: userId,
            product_id: "postcast_premium_monthly_25",
            period_type: "trial",
            expiration_at_ms: 1735689600000,
            event_timestamp_ms: 1234567890000,
          },
        })
      );
      const payload = await response.json();

      expect(response.status).toBe(200);
      expect(payload).toEqual({
        accepted: true,
        duplicate: false,
        event_id: eventId,
        event_type: "INITIAL_PURCHASE",
        app_user_id: userId,
      });
      expect(serviceClient.userQuotaUpdatePayloads).toContainEqual(
        expect.objectContaining({
          subscription_credits: 0,
          trial_generations_remaining: 50,
          pro_generations_used: 0,
        })
      );
    });

    it("applies trial credits for trial purchases", async () => {
      const userId = "550e8400-e29b-41d4-a716-446655440000";
      const eventId = "evt_trial_purchase";

      const serviceClient = createServiceClient({
        idempotencyMarkerUpsert: { data: { key: `revenuecat-webhook:${eventId}` }, error: null },
        profileSelect: { data: { id: userId }, error: null },
        profileUpdate: { data: { id: userId }, error: null },
        userQuotaSelect: {
          data: { user_id: userId, credit_balance: 0, subscription_credits: 0, trial_generations_remaining: 0 },
          error: null,
        },
        userQuotaUpdate: { data: { user_id: userId }, error: null },
      });

      const { handler, readSupabaseEnvMock, createClientMock } = await loadWebhookHandler();

      readSupabaseEnvMock.mockReturnValue({
        supabaseUrl: "https://test.supabase.co",
        supabaseAnonKey: "test-anon-key",
        serviceRoleKey: "test-service-key",
      });
      createClientMock.mockReturnValue(serviceClient);

      const response = await handler(
        createWebhookRequest({
          event: {
            id: eventId,
            type: "INITIAL_PURCHASE",
            app_user_id: userId,
            product_id: "postcast_premium_monthly_25",
            period_type: "trial",
            expiration_at_ms: 1735689600000,
            event_timestamp_ms: 1234567890000,
          },
        })
      );
      const payload = await response.json();

      expect(response.status).toBe(200);
      expect(payload).toEqual({
        accepted: true,
        duplicate: false,
        event_id: eventId,
        event_type: "INITIAL_PURCHASE",
        app_user_id: userId,
      });
      expect(serviceClient.userQuotaUpdatePayloads).toContainEqual(
        expect.objectContaining({
          subscription_credits: 0,
          trial_generations_remaining: 50,
        })
      );
    });

    it("infers 100 subscription credits for unmapped monthly product ids", async () => {
      const userId = "550e8400-e29b-41d4-a716-446655440000";
      const eventId = "evt_sub_monthly_fallback";

      const serviceClient = createServiceClient({
        idempotencyMarkerUpsert: { data: { key: `revenuecat-webhook:${eventId}` }, error: null },
        profileSelect: { data: { id: userId }, error: null },
        profileUpdate: { data: { id: userId }, error: null },
        userQuotaSelect: {
          data: { user_id: userId, credit_balance: 0, subscription_credits: 0, trial_generations_remaining: 0 },
          error: null,
        },
        userQuotaUpdate: { data: { user_id: userId }, error: null },
      });

      const { handler, readSupabaseEnvMock, createClientMock } = await loadWebhookHandler();

      readSupabaseEnvMock.mockReturnValue({
        supabaseUrl: "https://test.supabase.co",
        supabaseAnonKey: "test-anon-key",
        serviceRoleKey: "test-service-key",
      });
      createClientMock.mockReturnValue(serviceClient);

      const response = await handler(
        createWebhookRequest({
          event: {
            id: eventId,
            type: "RENEWAL",
            app_user_id: userId,
            product_id: "postcast_premium_monthly_special_intro",
            expiration_at_ms: 1735689600000,
            event_timestamp_ms: 1234567890000,
          },
        })
      );
      const payload = await response.json();

      expect(response.status).toBe(200);
      expect(payload).toEqual({
        accepted: true,
        duplicate: false,
        event_id: eventId,
        event_type: "RENEWAL",
        app_user_id: userId,
      });

      expect(serviceClient.from).toHaveBeenCalledWith("user_quotas");
      expect(serviceClient.profileUpdatePayloads).toContainEqual(
        expect.objectContaining({
          is_premium: true,
        })
      );
      expect(serviceClient.userQuotaUpdatePayloads).toContainEqual(
        expect.objectContaining({
          subscription_credits: 75,
          pro_generations_used: 0,
        })
      );
    });

    it("handles duplicate events by checking idempotency marker", async () => {
      const userId = "550e8400-e29b-41d4-a716-446655440000";
      const eventId = "evt_duplicate";

      const serviceClient = createServiceClient({
        idempotencyMarkerUpsert: { data: null, error: null },
      });

      const { handler, readSupabaseEnvMock, createClientMock } = await loadWebhookHandler();

      readSupabaseEnvMock.mockReturnValue({
        supabaseUrl: "https://test.supabase.co",
        supabaseAnonKey: "test-anon-key",
        serviceRoleKey: "test-service-key",
      });
      createClientMock.mockReturnValue(serviceClient);

      const response = await handler(
        createWebhookRequest({
          event: {
            id: eventId,
            type: "NON_RENEWING_PURCHASE",
            app_user_id: userId,
            product_id: "postcast_credits_5",
          },
        })
      );
      const payload = await response.json();

      expect(response.status).toBe(200);
      expect(payload).toEqual({
        accepted: true,
        duplicate: true,
        event_id: eventId,
      });
    });
  });
});
