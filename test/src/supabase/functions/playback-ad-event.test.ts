import path from "node:path";
import { jest } from "@jest/globals";
import { createMockFunction } from "../../test-utils";

type PlaybackAdEventHandler = (request: Request) => Promise<Response> | Response;

interface RewardQuotaRpcRow {
  chars_used_today: number;
  char_limit: number;
  ad_reward_chars: number;
  total_budget: number;
  remaining: number;
  reset_at: string;
  reward_applied: boolean;
}

interface QueryResult<Row> {
  data: Row[] | null;
  error: { message: string } | null;
}

interface ServiceClientMock {
  from: jest.MockedFunction<(table: string) => {
    upsert: jest.MockedFunction<
      (payload: Record<string, unknown>, opts: Record<string, unknown>) => { error?: { message: string } | null }
    >;
  }>;
  rpc: jest.MockedFunction<(name: string, params: Record<string, unknown>) => Promise<QueryResult<RewardQuotaRpcRow>>>;
}

interface AuthContextMock {
  serviceClient: ServiceClientMock;
  userId: string;
  isAnonymous: boolean;
  anonymousDeviceId?: string | null;
}

const mockRequireAuthContext = jest.fn<(request: Request, requestId: string) => Promise<AuthContextMock | Response>>();
const mockRequireAnonymousDeviceId = jest.fn<(authContext: AuthContextMock) => string | Response>();
const mockGetConfigValue = jest.fn<(serviceClient: unknown, key: string, fallback: unknown) => Promise<unknown>>();

let capturedHandler: PlaybackAdEventHandler | null = null;

function createServiceClient(): ServiceClientMock {
  return {
    from: jest.fn(),
    rpc: jest.fn(),
  };
}

function loadHandler(): PlaybackAdEventHandler {
  capturedHandler = null;
  const authModulePath = path.resolve(__dirname, "../../../../supabase/functions/_shared/auth.ts");
  const configModulePath = path.resolve(__dirname, "../../../../supabase/functions/_shared/config.ts");
  const sentryModulePath = path.resolve(__dirname, "../../../../supabase/functions/_shared/sentry.ts");
  const functionModulePath = path.resolve(__dirname, "../../../../supabase/functions/playback-ad-event/index.ts");

  jest.isolateModules(() => {
    jest.doMock("jsr:@supabase/functions-js/edge-runtime.d.ts", () => ({}), { virtual: true });
    jest.doMock(authModulePath, () => ({
      requireAuthContext: (request: Request, requestId: string) => mockRequireAuthContext(request, requestId),
      requireAnonymousDeviceId: (authContext: AuthContextMock) => mockRequireAnonymousDeviceId(authContext),
    }));
    jest.doMock(configModulePath, () => ({
      getConfigValue: (serviceClient: unknown, key: string, fallback: unknown) =>
        mockGetConfigValue(serviceClient, key, fallback),
    }));
    jest.doMock(sentryModulePath, () => ({
      initSentry: jest.fn(),
      serveWithSentry: (_functionName: string, handler: PlaybackAdEventHandler) => {
        capturedHandler = handler;
      },
    }));
    require(functionModulePath);
  });

  if (!capturedHandler) {
    throw new Error("playback-ad-event handler was not registered.");
  }

  return capturedHandler;
}

function createRequest(method: string, body?: Record<string, unknown>): Request {
  return new Request("https://example.supabase.co/functions/v1/playback-ad-event", {
    method,
    headers: {
      authorization: "Bearer test-token",
      "content-type": "application/json",
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

describe("supabase/functions/playback-ad-event", () => {
  beforeEach(() => {
    jest.resetModules();
    mockRequireAuthContext.mockReset();
    mockRequireAnonymousDeviceId.mockReset();
    mockGetConfigValue.mockReset();
    capturedHandler = null;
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
      createRequest("POST", { eventName: "preroll_played", episodeId: "ep-1" })
    );

    expect(response).toBe(unauthorized);
  });

  it("returns 400 when eventName is missing", async () => {
    const serviceClient = createServiceClient();
    mockRequireAuthContext.mockResolvedValueOnce({
      serviceClient,
      userId: "user-1",
      isAnonymous: false,
    });

    const handler = loadHandler();
    const response = await handler(createRequest("POST", { episodeId: "ep-1" }));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(400);
    expect(body).toEqual(
      expect.objectContaining({
        type: "urn:parsecast:problems:invalid-request",
        title: "Invalid request",
        status: 400,
        detail: "eventName is required.",
      })
    );
  });

  it("returns 400 when episodeId is missing for non-reward event", async () => {
    const serviceClient = createServiceClient();
    mockRequireAuthContext.mockResolvedValueOnce({
      serviceClient,
      userId: "user-1",
      isAnonymous: false,
    });

    const handler = loadHandler();
    const response = await handler(createRequest("POST", { eventName: "preroll_played" }));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(400);
    expect(body).toEqual(
      expect.objectContaining({
        type: "urn:parsecast:problems:invalid-request",
        title: "Invalid request",
        status: 400,
        detail: "episodeId is required for playback ad events.",
      })
    );
  });

  it("returns 200 and records preroll_played event", async () => {
    const serviceClient = createServiceClient();
    serviceClient.from.mockReturnValueOnce({
      upsert: createMockFunction<(payload: Record<string, unknown>, opts: Record<string, unknown>) => { error?: { message: string } | null }>().mockReturnValue({ error: null }),
    });

    mockRequireAuthContext.mockResolvedValueOnce({
      serviceClient,
      userId: "user-1",
      isAnonymous: false,
    });

    const handler = loadHandler();
    const response = await handler(
      createRequest("POST", {
        eventName: "preroll_played",
        episodeId: "ep-1",
        adId: "ad-123",
      })
    );
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body).toEqual(
      expect.objectContaining({
        accepted: true,
        requestId: expect.any(String),
      })
    );
  });

  it("returns 500 when event insert fails", async () => {
    const serviceClient = createServiceClient();
    serviceClient.from.mockReturnValueOnce({
      upsert: createMockFunction<(payload: Record<string, unknown>, opts: Record<string, unknown>) => { error?: { message: string } | null }>().mockReturnValue({ error: { message: "insert failed" } }),
    });

    mockRequireAuthContext.mockResolvedValueOnce({
      serviceClient,
      userId: "user-1",
      isAnonymous: false,
    });

    const handler = loadHandler();
    const response = await handler(
      createRequest("POST", {
        eventName: "preroll_played",
        episodeId: "ep-1",
      })
    );
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(500);
    expect(body).toEqual(
      expect.objectContaining({
        type: "urn:parsecast:problems:playback-ad-event-store-failed",
        title: "Playback ad event could not be recorded",
        status: 500,
        detail: "insert failed",
      })
    );
  });

  it("returns 200 with quota update for generation_reward_ad_completed event", async () => {
    const serviceClient = createServiceClient();
    serviceClient.rpc.mockResolvedValueOnce({
      data: [
        {
          chars_used_today: 5000,
          char_limit: 20000,
          ad_reward_chars: 5000,
          total_budget: 25000,
          remaining: 20000,
          reset_at: "2026-01-02T00:00:00.000Z",
          reward_applied: true,
        },
      ],
      error: null,
    });

    serviceClient.from.mockReturnValueOnce({
      upsert: createMockFunction<(payload: Record<string, unknown>, opts: Record<string, unknown>) => { error?: { message: string } | null }>().mockReturnValue({ error: null }),
    });

    mockRequireAuthContext.mockResolvedValueOnce({
      serviceClient,
      userId: "user-1",
      isAnonymous: false,
    });

    mockGetConfigValue.mockResolvedValueOnce(5000);

    const handler = loadHandler();
    const response = await handler(
      createRequest("POST", {
        eventName: "generation_reward_ad_completed",
        rewardRequestId: "reward-1",
      })
    );
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body).toEqual(
      expect.objectContaining({
        accepted: true,
        rewardApplied: true,
        quota: expect.objectContaining({
          charsUsedToday: 5000,
          baseCharLimit: 20000,
          adRewardChars: 5000,
          totalBudgetChars: 25000,
          remainingChars: 20000,
          resetAt: "2026-01-02T00:00:00.000Z",
        }),
      })
    );
  });

  it("returns 500 when reward quota RPC fails", async () => {
    const serviceClient = createServiceClient();
    serviceClient.rpc.mockResolvedValueOnce({
      data: null,
      error: { message: "reward RPC failed" },
    });

    mockRequireAuthContext.mockResolvedValueOnce({
      serviceClient,
      userId: "user-1",
      isAnonymous: false,
    });

    mockGetConfigValue.mockResolvedValueOnce(5000);

    const handler = loadHandler();
    const response = await handler(
      createRequest("POST", {
        eventName: "generation_reward_ad_completed",
        rewardRequestId: "reward-1",
      })
    );
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(500);
    expect(body).toEqual(
      expect.objectContaining({
        type: "urn:parsecast:problems:reward-quota-update-failed",
        title: "Reward could not be applied",
        status: 500,
        detail: "reward RPC failed",
      })
    );
  });

  it("returns 500 when reward quota RPC returns invalid payload", async () => {
    const serviceClient = createServiceClient();
    serviceClient.rpc.mockResolvedValueOnce({
      data: [
        {
          chars_used_today: 5000,
          char_limit: 20000,
          ad_reward_chars: 5000,
          total_budget: 25000,
          remaining: 20000,
          reset_at: "2026-01-02T00:00:00.000Z",
        } as unknown as RewardQuotaRpcRow,
      ],
      error: null,
    });
    serviceClient.from.mockReturnValueOnce({
      upsert: createMockFunction<(payload: Record<string, unknown>, opts: Record<string, unknown>) => { error?: { message: string } | null }>().mockReturnValue({ error: null }),
    });

    mockRequireAuthContext.mockResolvedValueOnce({
      serviceClient,
      userId: "user-1",
      isAnonymous: false,
    });

    mockGetConfigValue.mockResolvedValueOnce(5000);

    const handler = loadHandler();
    const response = await handler(
      createRequest("POST", {
        eventName: "generation_reward_ad_completed",
        rewardRequestId: "reward-1",
      })
    );
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(500);
    expect(body).toEqual(
      expect.objectContaining({
        type: "urn:parsecast:problems:reward-quota-update-failed",
        title: "Reward could not be applied",
        status: 500,
        detail: "Reward quota RPC returned an invalid payload.",
      })
    );
  });

  it("handles anonymous user with device ID for reward event", async () => {
    const serviceClient = createServiceClient();
    serviceClient.rpc.mockResolvedValueOnce({
      data: [
        {
          chars_used_today: 2500,
          char_limit: 10000,
          ad_reward_chars: 5000,
          total_budget: 15000,
          remaining: 12500,
          reset_at: "2026-01-02T00:00:00.000Z",
          reward_applied: true,
        },
      ],
      error: null,
    });

    serviceClient.from.mockReturnValueOnce({
      upsert: createMockFunction<(payload: Record<string, unknown>, opts: Record<string, unknown>) => { error?: { message: string } | null }>().mockReturnValue({ error: null }),
    });

    mockRequireAuthContext.mockResolvedValueOnce({
      serviceClient,
      userId: "anon-user",
      isAnonymous: true,
      anonymousDeviceId: "device-123",
    });

    mockRequireAnonymousDeviceId.mockReturnValueOnce("device-123");
    mockGetConfigValue.mockResolvedValueOnce(5000);

    const handler = loadHandler();
    const response = await handler(
      createRequest("POST", {
        eventName: "generation_reward_ad_completed",
        rewardRequestId: "reward-anon",
      })
    );
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body).toEqual(
      expect.objectContaining({
        accepted: true,
        rewardApplied: true,
        quota: expect.objectContaining({
          remainingChars: 12500,
        }),
      })
    );
  });
});
