import path from "node:path";
import { jest } from "@jest/globals";
import { createMockFunction } from "../../test-utils";

type PlaybackAdDecisionHandler = (request: Request) => Promise<Response> | Response;

interface QueryResult<Row> {
  data: Row[] | null;
  error: { message: string } | null;
}

interface PlaybackAdEventRow {
  event_name: "preroll_played";
  created_at: string;
}

interface ProfileRow {
  is_premium: boolean;
  premium_expires_at: string | null;
  created_at: string | null;
}

interface AnonymousUsageCounterRow {
  created_at: string;
}

interface UpsertResult {
  error: { message: string } | null;
}

interface TableClientMock<Row> {
  select: jest.MockedFunction<(columns: string) => SelectBuilder<Row>>;
  upsert?: jest.MockedFunction<
    (
      values: Record<string, unknown>,
      options: { onConflict: string; ignoreDuplicates: boolean }
    ) => Promise<UpsertResult>
  >;
}

interface SelectBuilder<Row> {
  eq: jest.MockedFunction<(column: string, value: unknown) => SelectBuilder<Row>>;
  gte: jest.MockedFunction<(column: string, value: unknown) => SelectBuilder<Row>>;
  order: jest.MockedFunction<(column: string, options: { ascending: boolean }) => SelectBuilder<Row>>;
  limit: jest.MockedFunction<(count: number) => Promise<QueryResult<Row>> | SelectBuilder<Row>>;
  maybeSingle: jest.MockedFunction<() => Promise<{ data: Row | null; error: { message: string } | null }>>;
}

interface ServiceClientMock {
  from: jest.MockedFunction<(table: string) => TableClientMock<unknown>>;
}

interface AuthContextMock {
  serviceClient: ServiceClientMock;
  userId: string;
  isAnonymous: boolean;
  requestId: string;
  anonymousDeviceId?: string | null;
}

const mockRequireAuthContext = jest.fn<(request: Request, requestId: string) => Promise<AuthContextMock | Response>>();
const mockRequireAnonymousDeviceId = jest.fn<(authContext: AuthContextMock) => string | Response>();
const mockGetConfigValue = jest.fn<(serviceClient: unknown, key: string, fallback: unknown) => Promise<unknown>>();

let capturedHandler: PlaybackAdDecisionHandler | null = null;
const ONE_HOUR_MS = 60 * 60 * 1000;

function createServiceClient(): ServiceClientMock {
  return {
    from: createMockFunction<(table: string) => TableClientMock<unknown>>(),
  };
}

function createSelectMock<Row>(builder: SelectBuilder<Row>): jest.MockedFunction<(columns: string) => SelectBuilder<Row>> {
  return createMockFunction<(columns: string) => SelectBuilder<Row>>().mockReturnValue(builder);
}

function createProfileSelectBuilder(result: {
  data: ProfileRow | null;
  error: { message: string } | null;
}): SelectBuilder<ProfileRow> {
  const builder = {} as SelectBuilder<ProfileRow>;
  builder.eq = createMockFunction<(column: string, value: unknown) => SelectBuilder<ProfileRow>>().mockImplementation(() => builder);
  builder.gte = createMockFunction<(column: string, value: unknown) => SelectBuilder<ProfileRow>>().mockImplementation(() => builder);
  builder.order = createMockFunction<(column: string, options: { ascending: boolean }) => SelectBuilder<ProfileRow>>().mockImplementation(() => builder);
  builder.limit = createMockFunction<(count: number) => Promise<QueryResult<ProfileRow>> | SelectBuilder<ProfileRow>>().mockImplementation(() => builder);
  builder.maybeSingle = createMockFunction<() => Promise<{ data: ProfileRow | null; error: { message: string } | null }>>().mockResolvedValue(result);
  return builder;
}

function createEventSelectBuilder(result: QueryResult<PlaybackAdEventRow>): SelectBuilder<PlaybackAdEventRow> {
  const builder = {} as SelectBuilder<PlaybackAdEventRow>;
  builder.eq = createMockFunction<(column: string, value: unknown) => SelectBuilder<PlaybackAdEventRow>>().mockImplementation(() => builder);
  builder.gte = createMockFunction<(column: string, value: unknown) => SelectBuilder<PlaybackAdEventRow>>().mockImplementation(() => builder);
  builder.order = createMockFunction<(column: string, options: { ascending: boolean }) => SelectBuilder<PlaybackAdEventRow>>().mockImplementation(() => builder);
  builder.limit = createMockFunction<(count: number) => Promise<QueryResult<PlaybackAdEventRow>>>().mockResolvedValue(result);
  builder.maybeSingle = createMockFunction<() => Promise<{ data: PlaybackAdEventRow | null; error: { message: string } | null }>>().mockResolvedValue({
    data: null,
    error: null,
  });
  return builder;
}

function createAnonymousUsageCounterSelectBuilder(result: {
  data: AnonymousUsageCounterRow | null;
  error: { message: string } | null;
}): SelectBuilder<AnonymousUsageCounterRow> {
  const builder = {} as SelectBuilder<AnonymousUsageCounterRow>;
  builder.eq = createMockFunction<(column: string, value: unknown) => SelectBuilder<AnonymousUsageCounterRow>>()
    .mockImplementation(() => builder);
  builder.gte = createMockFunction<(column: string, value: unknown) => SelectBuilder<AnonymousUsageCounterRow>>()
    .mockImplementation(() => builder);
  builder.order = createMockFunction<
    (column: string, options: { ascending: boolean }) => SelectBuilder<AnonymousUsageCounterRow>
  >().mockImplementation(() => builder);
  builder.limit = createMockFunction<
    (count: number) => Promise<QueryResult<AnonymousUsageCounterRow>> | SelectBuilder<AnonymousUsageCounterRow>
  >().mockImplementation(() => builder);
  builder.maybeSingle = createMockFunction<
    () => Promise<{ data: AnonymousUsageCounterRow | null; error: { message: string } | null }>
  >().mockResolvedValue(result);
  return builder;
}

function createUpsertMock(
  result: UpsertResult = {
    error: null,
  }
): jest.MockedFunction<
  (
    values: Record<string, unknown>,
    options: { onConflict: string; ignoreDuplicates: boolean }
  ) => Promise<UpsertResult>
> {
  return createMockFunction<
    (
      values: Record<string, unknown>,
      options: { onConflict: string; ignoreDuplicates: boolean }
    ) => Promise<UpsertResult>
  >().mockResolvedValue(result);
}

function loadHandler(): PlaybackAdDecisionHandler {
  capturedHandler = null;
  const authModulePath = path.resolve(__dirname, "../../../../supabase/functions/_shared/auth.ts");
  const configModulePath = path.resolve(__dirname, "../../../../supabase/functions/_shared/config.ts");
  const sentryModulePath = path.resolve(__dirname, "../../../../supabase/functions/_shared/sentry.ts");
  const functionModulePath = path.resolve(__dirname, "../../../../supabase/functions/playback-ad-decision/index.ts");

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
      serveWithSentry: (_functionName: string, handler: PlaybackAdDecisionHandler) => {
        capturedHandler = handler;
      },
    }));
    require(functionModulePath);
  });

  if (!capturedHandler) {
    throw new Error("playback-ad-decision handler was not registered.");
  }

  return capturedHandler;
}

function createRequest(method: string, body?: Record<string, unknown>): Request {
  return new Request("https://example.supabase.co/functions/v1/playback-ad-decision", {
    method,
    headers: {
      authorization: "Bearer test-token",
      "content-type": "application/json",
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

describe("supabase/functions/playback-ad-decision", () => {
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
    const response = await handler(createRequest("POST", { episodeId: "ep-1" }));

    expect(response).toBe(unauthorized);
  });

  it("returns 400 when episodeId is missing", async () => {
    const serviceClient = createServiceClient();
    mockRequireAuthContext.mockResolvedValueOnce({
      serviceClient,
      userId: "user-1",
      isAnonymous: false,
      requestId: "req-1",
    });

    const handler = loadHandler();
    const response = await handler(createRequest("POST", {}));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(400);
    expect(body).toEqual(
      expect.objectContaining({
        type: "urn:parsecast:problems:invalid-request",
        title: "Invalid request",
        status: 400,
        detail: "episodeId is required.",
      })
    );
  });

  it("returns 200 with shouldPlayPreroll false when preroll is disabled", async () => {
    const serviceClient = createServiceClient();
    mockRequireAuthContext.mockResolvedValueOnce({
      serviceClient,
      userId: "user-1",
      isAnonymous: false,
      requestId: "req-1",
    });

    mockGetConfigValue.mockImplementation(async (_client, key, fallback) => {
      if (key === "preroll_enabled") return false;
      return fallback;
    });

    const handler = loadHandler();
    const response = await handler(createRequest("POST", { episodeId: "ep-1" }));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body).toEqual(
      expect.objectContaining({
        shouldPlayPreroll: false,
        reason: "feature_disabled",
        ad: null,
      })
    );
  });

  it("returns 200 with shouldPlayPreroll false when user has premium entitlement", async () => {
    const serviceClient = createServiceClient();
    const selectBuilder = createProfileSelectBuilder({
      data: {
        is_premium: true,
        premium_expires_at: new Date(Date.now() + 86400000).toISOString(),
        created_at: new Date(Date.now() - 86400000).toISOString(),
      },
      error: null,
    });

    serviceClient.from.mockReturnValue({
      select: createSelectMock(selectBuilder as SelectBuilder<unknown>),
    });

    mockRequireAuthContext.mockResolvedValueOnce({
      serviceClient,
      userId: "user-1",
      isAnonymous: false,
      requestId: "req-1",
    });

    mockGetConfigValue.mockImplementation(async (_client, key, fallback) => {
      if (key === "preroll_enabled") return true;
      if (key === "preroll_house_ad_audio_url") return "https://example.com/ad.mp3";
      return fallback;
    });

    const handler = loadHandler();
    const response = await handler(createRequest("POST", { episodeId: "ep-1" }));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body).toEqual(
      expect.objectContaining({
        shouldPlayPreroll: false,
        reason: "pro_entitlement",
        ad: null,
      })
    );
  });

  it("returns 200 with shouldPlayPreroll false during the initial device grace period", async () => {
    jest.useFakeTimers();
    try {
      const now = new Date("2026-01-10T12:00:00.000Z");
      jest.setSystemTime(now);

      const serviceClient = createServiceClient();
      const anonymousDeviceId = "a2d2d2d2-1111-4444-8888-aaaaaaaaaaaa";
      const usageSelectBuilder = createAnonymousUsageCounterSelectBuilder({
        data: {
          created_at: new Date(now.getTime() - (6 * ONE_HOUR_MS)).toISOString(),
        },
        error: null,
      });
      const usageUpsertMock = createUpsertMock();

      serviceClient.from.mockImplementation((table) => {
        if (table === "anonymous_usage_counters") {
          return {
            select: createSelectMock(usageSelectBuilder as SelectBuilder<unknown>),
            upsert: usageUpsertMock,
          };
        }

        return {
          select: createSelectMock(
            createEventSelectBuilder({
              data: [],
              error: null,
            }) as SelectBuilder<unknown>
          ),
        };
      });

      mockRequireAuthContext.mockResolvedValueOnce({
        serviceClient,
        userId: "anon-user-1",
        isAnonymous: true,
        requestId: "req-1",
        anonymousDeviceId,
      });
      mockRequireAnonymousDeviceId.mockReturnValueOnce(anonymousDeviceId);

      mockGetConfigValue.mockImplementation(async (_client, key, fallback) => {
        if (key === "preroll_enabled") return true;
        return fallback;
      });

      const handler = loadHandler();
      const response = await handler(createRequest("POST", { episodeId: "ep-1" }));
      const body = (await response.json()) as Record<string, unknown>;

      expect(response.status).toBe(200);
      expect(body).toEqual(
        expect.objectContaining({
          shouldPlayPreroll: false,
          reason: "initial_grace_period",
          ad: null,
        })
      );
      expect(usageUpsertMock).toHaveBeenCalledWith(
        expect.objectContaining({
          device_id: anonymousDeviceId,
        }),
        expect.objectContaining({
          onConflict: "device_id",
          ignoreDuplicates: true,
        })
      );
    } finally {
      jest.useRealTimers();
    }
  });

  it("returns 200 with shouldPlayPreroll false during signup bonus grace after initial grace", async () => {
    jest.useFakeTimers();
    try {
      const now = new Date("2026-01-10T12:00:00.000Z");
      jest.setSystemTime(now);

      const serviceClient = createServiceClient();
      const anonymousDeviceId = "b3e3e3e3-2222-4444-8888-bbbbbbbbbbbb";
      const profileCreatedAt = new Date(now.getTime() - (29 * ONE_HOUR_MS)).toISOString();
      const deviceFirstSeenAt = new Date(now.getTime() - (30 * ONE_HOUR_MS)).toISOString();
      const profileSelectBuilder = createProfileSelectBuilder({
        data: {
          is_premium: false,
          premium_expires_at: null,
          created_at: profileCreatedAt,
        },
        error: null,
      });
      const usageSelectBuilder = createAnonymousUsageCounterSelectBuilder({
        data: {
          created_at: deviceFirstSeenAt,
        },
        error: null,
      });
      const usageUpsertMock = createUpsertMock();

      serviceClient.from.mockImplementation((table) => {
        if (table === "profiles") {
          return {
            select: createSelectMock(profileSelectBuilder as SelectBuilder<unknown>),
          };
        }

        if (table === "anonymous_usage_counters") {
          return {
            select: createSelectMock(usageSelectBuilder as SelectBuilder<unknown>),
            upsert: usageUpsertMock,
          };
        }

        return {
          select: createSelectMock(
            createEventSelectBuilder({
              data: [],
              error: null,
            }) as SelectBuilder<unknown>
          ),
        };
      });

      mockRequireAuthContext.mockResolvedValueOnce({
        serviceClient,
        userId: "user-1",
        isAnonymous: false,
        requestId: "req-1",
        anonymousDeviceId,
      });

      mockGetConfigValue.mockImplementation(async (_client, key, fallback) => {
        if (key === "preroll_enabled") return true;
        return fallback;
      });

      const handler = loadHandler();
      const response = await handler(createRequest("POST", { episodeId: "ep-1" }));
      const body = (await response.json()) as Record<string, unknown>;

      expect(response.status).toBe(200);
      expect(body).toEqual(
        expect.objectContaining({
          shouldPlayPreroll: false,
          reason: "signup_grace_period",
          ad: null,
        })
      );
      expect(usageUpsertMock).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it("returns 200 with shouldPlayPreroll false when daily cap is reached", async () => {
    const serviceClient = createServiceClient();
    const eventSelectBuilder = createEventSelectBuilder({
      data: Array(10).fill({ event_name: "preroll_played", created_at: new Date().toISOString() }),
      error: null,
    });

    const profileSelectBuilder = createProfileSelectBuilder({
      data: { is_premium: false, premium_expires_at: null, created_at: new Date(Date.now() - 172800000).toISOString() },
      error: null,
    });

    serviceClient.from.mockImplementation((table) => {
      if (table === "playback_ad_events") {
        return { select: createSelectMock(eventSelectBuilder as SelectBuilder<unknown>) };
      }
      return { select: createSelectMock(profileSelectBuilder as SelectBuilder<unknown>) };
    });

    mockRequireAuthContext.mockResolvedValueOnce({
      serviceClient,
      userId: "user-1",
      isAnonymous: false,
      requestId: "req-1",
    });

    mockGetConfigValue.mockImplementation(async (_client, key, fallback) => {
      if (key === "preroll_enabled") return true;
      if (key === "preroll_daily_cap") return 8;
      return fallback;
    });

    const handler = loadHandler();
    const response = await handler(createRequest("POST", { episodeId: "ep-1" }));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body).toEqual(
      expect.objectContaining({
        shouldPlayPreroll: false,
        reason: "daily_cap_reached",
        ad: null,
      })
    );
  });

  it("returns 200 with shouldPlayPreroll true and ad creative when eligible", async () => {
    const serviceClient = createServiceClient();
    const eventSelectBuilder = createEventSelectBuilder({
      data: [],
      error: null,
    });

    const profileSelectBuilder = createProfileSelectBuilder({
      data: { is_premium: false, premium_expires_at: null, created_at: new Date(Date.now() - 172800000).toISOString() },
      error: null,
    });

    serviceClient.from.mockImplementation((table) => {
      if (table === "playback_ad_events") {
        return { select: createSelectMock(eventSelectBuilder as SelectBuilder<unknown>) };
      }
      return { select: createSelectMock(profileSelectBuilder as SelectBuilder<unknown>) };
    });

    mockRequireAuthContext.mockResolvedValueOnce({
      serviceClient,
      userId: "user-1",
      isAnonymous: false,
      requestId: "req-1",
    });

    mockGetConfigValue.mockImplementation(async (_client, key, fallback) => {
      if (key === "preroll_enabled") return true;
      if (key === "preroll_house_ad_audio_url") return "https://example.com/ad.mp3";
      if (key === "preroll_house_ad_id") return "house-ad-1";
      if (key === "preroll_house_ad_audio_mime_type") return "audio/mpeg";
      if (key === "preroll_house_ad_duration_seconds") return 15;
      if (key === "preroll_house_ad_provider") return "house";
      return fallback;
    });

    const handler = loadHandler();
    const response = await handler(createRequest("POST", { episodeId: "ep-1" }));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body).toEqual(
      expect.objectContaining({
        shouldPlayPreroll: true,
        reason: "eligible",
        ad: expect.objectContaining({
          adId: "house-ad-1",
          audioUrl: "https://example.com/ad.mp3",
          audioMimeType: "audio/mpeg",
          durationSeconds: 15,
          provider: "house",
        }),
      })
    );
  });

  it("returns 200 with shouldPlayPreroll true when initial and signup grace windows are expired", async () => {
    jest.useFakeTimers();
    try {
      const now = new Date("2026-01-10T12:00:00.000Z");
      jest.setSystemTime(now);

      const serviceClient = createServiceClient();
      const anonymousDeviceId = "c4f4f4f4-3333-4444-8888-cccccccccccc";
      const profileCreatedAt = new Date(now.getTime() - (54 * ONE_HOUR_MS)).toISOString();
      const deviceFirstSeenAt = new Date(now.getTime() - (55 * ONE_HOUR_MS)).toISOString();
      const eventSelectBuilder = createEventSelectBuilder({
        data: [],
        error: null,
      });
      const profileSelectBuilder = createProfileSelectBuilder({
        data: { is_premium: false, premium_expires_at: null, created_at: profileCreatedAt },
        error: null,
      });
      const usageSelectBuilder = createAnonymousUsageCounterSelectBuilder({
        data: {
          created_at: deviceFirstSeenAt,
        },
        error: null,
      });
      const usageUpsertMock = createUpsertMock();

      serviceClient.from.mockImplementation((table) => {
        if (table === "playback_ad_events") {
          return { select: createSelectMock(eventSelectBuilder as SelectBuilder<unknown>) };
        }

        if (table === "profiles") {
          return { select: createSelectMock(profileSelectBuilder as SelectBuilder<unknown>) };
        }

        if (table === "anonymous_usage_counters") {
          return {
            select: createSelectMock(usageSelectBuilder as SelectBuilder<unknown>),
            upsert: usageUpsertMock,
          };
        }

        return { select: createSelectMock(profileSelectBuilder as SelectBuilder<unknown>) };
      });

      mockRequireAuthContext.mockResolvedValueOnce({
        serviceClient,
        userId: "user-1",
        isAnonymous: false,
        requestId: "req-1",
        anonymousDeviceId,
      });

      mockGetConfigValue.mockImplementation(async (_client, key, fallback) => {
        if (key === "preroll_enabled") return true;
        if (key === "preroll_house_ad_audio_url") return "https://example.com/ad.mp3";
        if (key === "preroll_house_ad_id") return "house-ad-1";
        if (key === "preroll_house_ad_audio_mime_type") return "audio/mpeg";
        if (key === "preroll_house_ad_duration_seconds") return 15;
        if (key === "preroll_house_ad_provider") return "house";
        return fallback;
      });

      const handler = loadHandler();
      const response = await handler(createRequest("POST", { episodeId: "ep-1" }));
      const body = (await response.json()) as Record<string, unknown>;

      expect(response.status).toBe(200);
      expect(body).toEqual(
        expect.objectContaining({
          shouldPlayPreroll: true,
          reason: "eligible",
          ad: expect.objectContaining({
            adId: "house-ad-1",
            audioUrl: "https://example.com/ad.mp3",
            audioMimeType: "audio/mpeg",
            durationSeconds: 15,
            provider: "house",
          }),
        })
      );
      expect(usageUpsertMock).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it("returns 200 with shouldPlayPreroll false when ad creative is unavailable", async () => {
    const serviceClient = createServiceClient();
    const eventSelectBuilder = createEventSelectBuilder({
      data: [],
      error: null,
    });

    const profileSelectBuilder = createProfileSelectBuilder({
      data: { is_premium: false, premium_expires_at: null, created_at: new Date(Date.now() - 172800000).toISOString() },
      error: null,
    });

    serviceClient.from.mockImplementation((table) => {
      if (table === "playback_ad_events") {
        return { select: createSelectMock(eventSelectBuilder as SelectBuilder<unknown>) };
      }
      return { select: createSelectMock(profileSelectBuilder as SelectBuilder<unknown>) };
    });

    mockRequireAuthContext.mockResolvedValueOnce({
      serviceClient,
      userId: "user-1",
      isAnonymous: false,
      requestId: "req-1",
    });

    mockGetConfigValue.mockImplementation(async (_client, key, fallback) => {
      if (key === "preroll_enabled") return true;
      if (key === "preroll_house_ad_audio_url") return null;
      return fallback;
    });

    const handler = loadHandler();
    const response = await handler(createRequest("POST", { episodeId: "ep-1" }));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body).toEqual(
      expect.objectContaining({
        shouldPlayPreroll: false,
        reason: "ad_system_unavailable",
        ad: null,
      })
    );
  });
});
