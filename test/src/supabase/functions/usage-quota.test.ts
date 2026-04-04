import path from "node:path";
import { createMockFunction } from "../../test-utils";

interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail?: string;
  instance?: string;
}

interface UsageQuotaPayload {
  charsUsedToday: number;
  baseCharLimit: number;
  adRewardChars: number;
  totalBudgetChars: number;
  remainingChars: number;
  resetAt: string;
}

interface GenerationCharQuotaRow {
  chars_used_today?: number;
  used_today?: number;
  char_limit?: number;
  daily_limit?: number;
  ad_reward_chars?: number;
  total_budget?: number;
  remaining?: number;
  reset_at?: string;
}

interface RpcResult {
  data: GenerationCharQuotaRow[] | null;
  error: { message: string } | null;
}

type RpcFunction = (name: string, params: Record<string, unknown>) => Promise<RpcResult>;

interface AuthContextLike {
  isAnonymous: boolean;
  userId: string;
  serviceClient: {
    rpc: jest.MockedFunction<RpcFunction>;
  };
}

type UsageQuotaHandler = (request: Request) => Promise<Response> | Response;

interface DenoServeShim {
  serve: (handler: UsageQuotaHandler) => unknown;
}

const REQUEST_URL = "https://example.com/functions/v1/usage-quota";

const mockRequireAuthContext = createMockFunction<(request: Request, requestId: string) => Promise<AuthContextLike | Response>>();
const mockRequireAnonymousDeviceId = createMockFunction<(authContext: AuthContextLike) => string | Response>();

const globalWithDeno = globalThis as typeof globalThis & { Deno?: DenoServeShim };

let capturedHandler: UsageQuotaHandler | null = null;
let previousDeno: DenoServeShim | undefined;

function createRequest(method: string): Request {
  return new Request(REQUEST_URL, { method });
}

function createQuotaRow(
  overrides: Partial<GenerationCharQuotaRow> = {}
): GenerationCharQuotaRow {
  return {
    chars_used_today: 1200,
    char_limit: 20000,
    ad_reward_chars: 5000,
    total_budget: 25000,
    remaining: 23800,
    reset_at: "2026-01-05T00:00:00.000Z",
    ...overrides,
  };
}

function createAuthContext(params: { isAnonymous: boolean; rpcResult: RpcResult; userId?: string }): AuthContextLike {
  const rpc = jest.fn<ReturnType<RpcFunction>, Parameters<RpcFunction>>().mockResolvedValue(params.rpcResult);

  return {
    isAnonymous: params.isAnonymous,
    userId: params.userId ?? "user-123",
    serviceClient: {
      rpc,
    },
  };
}

function loadHandler(): UsageQuotaHandler {
  capturedHandler = null;
  const authModulePath = path.resolve(__dirname, "../../../../supabase/functions/_shared/auth.ts");
  const usageQuotaModulePath = path.resolve(__dirname, "../../../../supabase/functions/usage-quota/index.ts");

  jest.isolateModules(() => {
    jest.doMock("jsr:@supabase/functions-js/edge-runtime.d.ts", () => ({}), {
      virtual: true,
    });
    jest.doMock(authModulePath, () => ({
      requireAuthContext: (request: Request, requestId: string) => mockRequireAuthContext(request, requestId),
      requireAnonymousDeviceId: (authContext: AuthContextLike) => mockRequireAnonymousDeviceId(authContext),
    }));

    require(usageQuotaModulePath);
  });

  if (!capturedHandler) {
    throw new Error("usage-quota handler was not registered via Deno.serve");
  }

  return capturedHandler;
}

async function readProblem(response: Response): Promise<ProblemDetails> {
  return (await response.json()) as ProblemDetails;
}

async function readUsagePayload(response: Response): Promise<UsageQuotaPayload> {
  return (await response.json()) as UsageQuotaPayload;
}

describe("usage-quota edge handler", () => {
  beforeEach(() => {
    jest.resetModules();
    capturedHandler = null;
    mockRequireAuthContext.mockReset();
    mockRequireAnonymousDeviceId.mockReset();

    previousDeno = globalWithDeno.Deno;
    globalWithDeno.Deno = {
      serve: (handler: UsageQuotaHandler) => {
        capturedHandler = handler;
        return {};
      },
    };
  });

  afterEach(() => {
    if (previousDeno) {
      globalWithDeno.Deno = previousDeno;
      return;
    }

    delete globalWithDeno.Deno;
  });

  it("returns 405 problem details for unsupported methods", async () => {
    const handler = loadHandler();

    const response = await handler(createRequest("PUT"));

    expect(mockRequireAuthContext).not.toHaveBeenCalled();
    expect(response.status).toBe(405);
    expect(response.headers.get("content-type")).toContain("application/problem+json");

    const body = await readProblem(response);
    expect(body).toMatchObject({
      type: "urn:parsecast:problems:method-not-allowed",
      title: "Method Not Allowed",
      status: 405,
      detail: "Use GET or POST for this endpoint.",
    });
  });

  it("short-circuits when requireAuthContext returns a Response", async () => {
    const unauthorized = new Response("unauthorized", { status: 401 });
    mockRequireAuthContext.mockResolvedValueOnce(unauthorized);

    const handler = loadHandler();
    const response = await handler(createRequest("GET"));

    expect(response.status).toBe(401);
    expect(mockRequireAnonymousDeviceId).not.toHaveBeenCalled();
  });

  it("short-circuits anonymous requests when requireAnonymousDeviceId returns a Response", async () => {
    const authContext = createAuthContext({
      isAnonymous: true,
      rpcResult: { data: [createQuotaRow()], error: null },
    });
    const deviceProblem = new Response("device required", { status: 400 });

    mockRequireAuthContext.mockResolvedValueOnce(authContext);
    mockRequireAnonymousDeviceId.mockReturnValueOnce(deviceProblem);

    const handler = loadHandler();
    const response = await handler(createRequest("GET"));

    expect(response.status).toBe(400);
    expect(authContext.serviceClient.rpc).not.toHaveBeenCalled();
  });

  it.each([
    {
      name: "RPC returns error",
      rpcResult: { data: null, error: { message: "anonymous quota query failed" } },
      expectedDetail: "anonymous quota query failed",
    },
    {
      name: "RPC returns no rows payload",
      rpcResult: { data: null, error: null },
      expectedDetail: "Could not load anonymous usage quota.",
    },
  ])("returns 500 problem details for anonymous path when $name", async ({ rpcResult, expectedDetail }) => {
    const authContext = createAuthContext({ isAnonymous: true, rpcResult });
    const anonymousDeviceId = "11111111-2222-4333-8444-555555555555";

    mockRequireAuthContext.mockResolvedValueOnce(authContext);
    mockRequireAnonymousDeviceId.mockReturnValueOnce(anonymousDeviceId);

    const handler = loadHandler();
    const response = await handler(createRequest("GET"));

    expect(response.status).toBe(500);
    const body = await readProblem(response);
    expect(body).toMatchObject({
      type: "urn:parsecast:problems:anonymous-quota-query",
      title: "Anonymous quota query failed",
      status: 500,
      detail: expectedDetail,
    });
    expect(authContext.serviceClient.rpc).toHaveBeenCalledWith("get_anonymous_generation_char_quota", {
      p_device_id: anonymousDeviceId,
    });
  });

  it("returns 500 for anonymous path when quota row normalization fails", async () => {
    const authContext = createAuthContext({
      isAnonymous: true,
      rpcResult: {
        data: [{ chars_used_today: 12 }],
        error: null,
      },
    });

    mockRequireAuthContext.mockResolvedValueOnce(authContext);
    mockRequireAnonymousDeviceId.mockReturnValueOnce("11111111-2222-4333-8444-555555555555");

    const handler = loadHandler();
    const response = await handler(createRequest("GET"));

    expect(response.status).toBe(500);
    const body = await readProblem(response);
    expect(body).toMatchObject({
      type: "urn:parsecast:problems:anonymous-quota-empty",
      title: "Anonymous quota unavailable",
      status: 500,
      detail: "Anonymous quota function returned no result.",
    });
  });

  it("returns normalized anonymous quota payload with request id header for valid rows", async () => {
    const quotaRow = createQuotaRow();
    const authContext = createAuthContext({
      isAnonymous: true,
      rpcResult: { data: [quotaRow], error: null },
    });
    const anonymousDeviceId = "11111111-2222-4333-8444-555555555555";

    mockRequireAuthContext.mockResolvedValueOnce(authContext);
    mockRequireAnonymousDeviceId.mockReturnValueOnce(anonymousDeviceId);

    const handler = loadHandler();
    const response = await handler(createRequest("POST"));

    expect(response.status).toBe(200);
    expect(response.headers.get("x-parsecast-request-id")).toEqual(expect.stringMatching(/^[0-9a-f-]{36}$/i));
    expect(authContext.serviceClient.rpc).toHaveBeenCalledWith("get_anonymous_generation_char_quota", {
      p_device_id: anonymousDeviceId,
    });

    const body = await readUsagePayload(response);
    expect(body).toEqual({
      charsUsedToday: quotaRow.chars_used_today,
      baseCharLimit: quotaRow.char_limit,
      adRewardChars: quotaRow.ad_reward_chars,
      totalBudgetChars: quotaRow.total_budget,
      remainingChars: quotaRow.remaining,
      resetAt: quotaRow.reset_at,
    });
  });

  it.each([
    {
      name: "RPC returns error",
      rpcResult: { data: null, error: { message: "profile lookup failed" } },
      expectedDetail: "profile lookup failed",
    },
    {
      name: "RPC returns no rows payload",
      rpcResult: { data: null, error: null },
      expectedDetail: "Could not load generation quota.",
    },
  ])("returns 500 problem details for authenticated path when $name", async ({ rpcResult, expectedDetail }) => {
    const authContext = createAuthContext({
      isAnonymous: false,
      rpcResult,
      userId: "user-42",
    });

    mockRequireAuthContext.mockResolvedValueOnce(authContext);

    const handler = loadHandler();
    const response = await handler(createRequest("GET"));

    expect(mockRequireAnonymousDeviceId).not.toHaveBeenCalled();
    expect(response.status).toBe(500);

    const body = await readProblem(response);
    expect(body).toMatchObject({
      type: "urn:parsecast:problems:profile-query",
      title: "Profile query failed",
      status: 500,
      detail: expectedDetail,
    });
    expect(authContext.serviceClient.rpc).toHaveBeenCalledWith("get_generation_char_quota", {
      p_user_id: "user-42",
    });
  });

  it("returns 500 for authenticated path when quota row normalization fails", async () => {
    const authContext = createAuthContext({
      isAnonymous: false,
      rpcResult: {
        data: [{ chars_used_today: 90 }],
        error: null,
      },
    });

    mockRequireAuthContext.mockResolvedValueOnce(authContext);

    const handler = loadHandler();
    const response = await handler(createRequest("GET"));

    expect(response.status).toBe(500);
    const body = await readProblem(response);
    expect(body).toMatchObject({
      type: "urn:parsecast:problems:profile-query",
      title: "Profile query failed",
      status: 500,
      detail: "Generation quota function returned no result.",
    });
  });

  it("returns normalized authenticated quota payload for valid rows", async () => {
    const quotaRow = createQuotaRow({
      chars_used_today: 6400,
      char_limit: 30000,
      ad_reward_chars: 10000,
      total_budget: 40000,
      remaining: 33600,
      reset_at: "2026-02-14T00:00:00.000Z",
    });
    const authContext = createAuthContext({
      isAnonymous: false,
      userId: "user-99",
      rpcResult: { data: [quotaRow], error: null },
    });

    mockRequireAuthContext.mockResolvedValueOnce(authContext);

    const handler = loadHandler();
    const response = await handler(createRequest("POST"));

    expect(response.status).toBe(200);
    expect(response.headers.get("x-parsecast-request-id")).toEqual(expect.stringMatching(/^[0-9a-f-]{36}$/i));
    expect(mockRequireAnonymousDeviceId).not.toHaveBeenCalled();
    expect(authContext.serviceClient.rpc).toHaveBeenCalledWith("get_generation_char_quota", {
      p_user_id: "user-99",
    });

    const body = await readUsagePayload(response);
    expect(body).toEqual({
      charsUsedToday: quotaRow.chars_used_today,
      baseCharLimit: quotaRow.char_limit,
      adRewardChars: quotaRow.ad_reward_chars,
      totalBudgetChars: quotaRow.total_budget,
      remainingChars: quotaRow.remaining,
      resetAt: quotaRow.reset_at,
    });
  });

  it("normalizes legacy quota payload shape without char-budget fields", async () => {
    const legacyQuotaRow: GenerationCharQuotaRow = {
      used_today: 7,
      daily_limit: 50,
      remaining: 43,
      reset_at: "2026-02-20T00:00:00.000Z",
    };
    const authContext = createAuthContext({
      isAnonymous: false,
      userId: "user-legacy",
      rpcResult: { data: [legacyQuotaRow], error: null },
    });

    mockRequireAuthContext.mockResolvedValueOnce(authContext);

    const handler = loadHandler();
    const response = await handler(createRequest("GET"));

    expect(response.status).toBe(200);
    const body = await readUsagePayload(response);
    expect(body).toEqual({
      charsUsedToday: 7,
      baseCharLimit: 50,
      adRewardChars: 0,
      totalBudgetChars: 50,
      remainingChars: 43,
      resetAt: "2026-02-20T00:00:00.000Z",
    });
  });
});
