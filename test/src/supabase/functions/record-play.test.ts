import path from "node:path";
import { jest } from "@jest/globals";
import { createMockFunction } from "../../test-utils";

type RecordPlayHandler = (request: Request) => Promise<Response> | Response;

interface EpisodePlayCountRow {
  id: string;
  play_count: number;
}

interface QueryResult<Row> {
  data: Row | null;
  error: { message: string } | null;
}

interface QueryBuilder<Row> {
  select: jest.MockedFunction<(columns: string) => QueryBuilder<Row>>;
  eq: jest.MockedFunction<(column: string, value: unknown) => QueryBuilder<Row>>;
  limit: jest.MockedFunction<(count: number) => QueryBuilder<Row>>;
  maybeSingle: jest.MockedFunction<() => Promise<QueryResult<Row>>>;
  upsert: jest.MockedFunction<(payload: Record<string, unknown>, options?: Record<string, unknown>) => QueryBuilder<Row>>;
  update: jest.MockedFunction<(payload: Record<string, unknown>) => QueryBuilder<Row>>;
  insert: jest.MockedFunction<(payload: Record<string, unknown>) => QueryBuilder<Row>>;
  delete: jest.MockedFunction<() => QueryBuilder<Row>>;
}

interface TableMock<Row> {
  select: jest.MockedFunction<(columns: string) => QueryBuilder<Row>>;
  upsert: jest.MockedFunction<(payload: Record<string, unknown>, options?: Record<string, unknown>) => QueryBuilder<Row>>;
  update: jest.MockedFunction<(payload: Record<string, unknown>) => QueryBuilder<Row>>;
  insert: jest.MockedFunction<(payload: Record<string, unknown>) => QueryBuilder<Row>>;
  delete: jest.MockedFunction<() => QueryBuilder<Row>>;
}

interface ServiceClientMock {
  from: jest.MockedFunction<(table: string) => TableMock<unknown>>;
}

interface AuthContextMock {
  serviceClient: ServiceClientMock;
  userId: string;
  isAnonymous: boolean;
  anonymousDeviceId: string | null;
}

const mockRequireAuthContext = jest.fn<(request: Request, requestId: string) => Promise<AuthContextMock | Response>>();

let capturedHandler: RecordPlayHandler | null = null;

function createQueryBuilder<Row>(result: QueryResult<Row>): QueryBuilder<Row> {
  const builder = {} as QueryBuilder<Row>;
  builder.select = createMockFunction<(columns: string) => QueryBuilder<Row>>().mockImplementation(() => builder);
  builder.eq = createMockFunction<(column: string, value: unknown) => QueryBuilder<Row>>().mockImplementation(() => builder);
  builder.limit = createMockFunction<(count: number) => QueryBuilder<Row>>().mockImplementation(() => builder);
  builder.maybeSingle = createMockFunction<() => Promise<QueryResult<Row>>>().mockResolvedValue(result);
  builder.upsert = createMockFunction<
    (payload: Record<string, unknown>, options?: Record<string, unknown>) => QueryBuilder<Row>
  >().mockImplementation(() => builder);
  builder.update = createMockFunction<(payload: Record<string, unknown>) => QueryBuilder<Row>>().mockImplementation(() => builder);
  builder.insert = createMockFunction<(payload: Record<string, unknown>) => QueryBuilder<Row>>().mockImplementation(() => builder);
  builder.delete = createMockFunction<() => QueryBuilder<Row>>().mockImplementation(() => builder);
  return builder;
}

function createServiceClient(results: {
  episodeSelect?: QueryResult<EpisodePlayCountRow>;
  episodeUpdate?: QueryResult<EpisodePlayCountRow>;
  idempotencyMarker?: QueryResult<{ key: string }>;
} = {}): ServiceClientMock {
  const episodeSelectBuilder = createQueryBuilder(results.episodeSelect ?? { data: null, error: null });
  const episodeUpdateBuilder = createQueryBuilder(results.episodeUpdate ?? { data: null, error: null });
  const idempotencyMarkerBuilder = createQueryBuilder(results.idempotencyMarker ?? { data: { key: "marker" }, error: null });

  const episodesTable: TableMock<unknown> = {
    select: createMockFunction<(columns: string) => QueryBuilder<unknown>>().mockReturnValue(
      episodeSelectBuilder as QueryBuilder<unknown>
    ),
    upsert: createMockFunction<
      (payload: Record<string, unknown>, options?: Record<string, unknown>) => QueryBuilder<unknown>
    >().mockReturnValue(episodeSelectBuilder as QueryBuilder<unknown>),
    update: createMockFunction<(payload: Record<string, unknown>) => QueryBuilder<unknown>>().mockReturnValue(
      episodeUpdateBuilder as QueryBuilder<unknown>
    ),
    insert: createMockFunction<(payload: Record<string, unknown>) => QueryBuilder<unknown>>().mockReturnValue(
      episodeSelectBuilder as QueryBuilder<unknown>
    ),
    delete: createMockFunction<() => QueryBuilder<unknown>>().mockReturnValue(episodeSelectBuilder as QueryBuilder<unknown>),
  };

  const idempotencyMarkerTable: TableMock<unknown> = {
    select: createMockFunction<(columns: string) => QueryBuilder<unknown>>().mockReturnValue(
      idempotencyMarkerBuilder as QueryBuilder<unknown>
    ),
    upsert: createMockFunction<
      (payload: Record<string, unknown>, options?: Record<string, unknown>) => QueryBuilder<unknown>
    >().mockReturnValue(idempotencyMarkerBuilder as QueryBuilder<unknown>),
    update: createMockFunction<(payload: Record<string, unknown>) => QueryBuilder<unknown>>().mockReturnValue(
      idempotencyMarkerBuilder as QueryBuilder<unknown>
    ),
    insert: createMockFunction<(payload: Record<string, unknown>) => QueryBuilder<unknown>>().mockReturnValue(
      idempotencyMarkerBuilder as QueryBuilder<unknown>
    ),
    delete: createMockFunction<() => QueryBuilder<unknown>>().mockReturnValue(idempotencyMarkerBuilder as QueryBuilder<unknown>),
  };

  return {
    from: createMockFunction<(table: string) => TableMock<unknown>>().mockImplementation((table: string) =>
      table === "edge_idempotency_markers" ? idempotencyMarkerTable : episodesTable
    ),
  };
}

function loadHandler(): RecordPlayHandler {
  capturedHandler = null;
  const authModulePath = path.resolve(__dirname, "../../../../supabase/functions/_shared/auth.ts");
  const sentryModulePath = path.resolve(__dirname, "../../../../supabase/functions/_shared/sentry.ts");
  const functionModulePath = path.resolve(__dirname, "../../../../supabase/functions/record-play/index.ts");

  jest.isolateModules(() => {
    jest.doMock("jsr:@supabase/functions-js/edge-runtime.d.ts", () => ({}), { virtual: true });
    jest.doMock(authModulePath, () => ({
      requireAuthContext: (request: Request, requestId: string) => mockRequireAuthContext(request, requestId),
    }));
    jest.doMock(sentryModulePath, () => ({
      initSentry: jest.fn(),
      serveWithSentry: (_functionName: string, handler: RecordPlayHandler) => {
        capturedHandler = handler;
      },
    }));
    require(functionModulePath);
  });

  if (!capturedHandler) {
    throw new Error("record-play handler was not registered.");
  }

  return capturedHandler;
}

function createRequest(method: string, body?: Record<string, unknown>): Request {
  return new Request("https://example.supabase.co/functions/v1/record-play", {
    method,
    headers: {
      authorization: "Bearer test-token",
      "content-type": "application/json",
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

describe("supabase/functions/record-play", () => {
  beforeEach(() => {
    jest.resetModules();
    mockRequireAuthContext.mockReset();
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
      createRequest("POST", { episodeId: "11111111-1111-4111-8111-111111111111" })
    );

    expect(response).toBe(unauthorized);
  });

  it("returns 400 when episode_id is missing", async () => {
    const serviceClient = createServiceClient();
    mockRequireAuthContext.mockResolvedValueOnce({
      serviceClient,
      userId: "user-1",
      isAnonymous: false,
      anonymousDeviceId: null,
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
        detail: "episode_id is required.",
      })
    );
  });

  it("returns 400 when episode_id is not a valid UUID", async () => {
    const serviceClient = createServiceClient();
    mockRequireAuthContext.mockResolvedValueOnce({
      serviceClient,
      userId: "user-1",
      isAnonymous: false,
      anonymousDeviceId: null,
    });

    const handler = loadHandler();
    const response = await handler(createRequest("POST", { episodeId: "not-a-uuid" }));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(400);
    expect(body).toEqual(
      expect.objectContaining({
        type: "urn:parsecast:problems:invalid-request",
        title: "Invalid request",
        status: 400,
        detail: "episode_id must be a valid UUID.",
      })
    );
  });

  it("returns 404 when episode does not exist", async () => {
    const serviceClient = createServiceClient({
      episodeSelect: { data: null, error: null },
    });

    mockRequireAuthContext.mockResolvedValueOnce({
      serviceClient,
      userId: "user-1",
      isAnonymous: false,
      anonymousDeviceId: null,
    });

    const handler = loadHandler();
    const response = await handler(
      createRequest("POST", { episodeId: "11111111-1111-4111-8111-111111111111" })
    );
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(404);
    expect(body).toEqual(
      expect.objectContaining({
        type: "urn:parsecast:problems:episode-not-found",
        title: "Episode not found",
        status: 404,
      })
    );
  });

  it("returns 500 when episode query fails", async () => {
    const serviceClient = createServiceClient({
      episodeSelect: { data: null, error: { message: "query failed" } },
    });

    mockRequireAuthContext.mockResolvedValueOnce({
      serviceClient,
      userId: "user-1",
      isAnonymous: false,
      anonymousDeviceId: null,
    });

    const handler = loadHandler();
    const response = await handler(
      createRequest("POST", { episodeId: "11111111-1111-4111-8111-111111111111" })
    );
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(500);
    expect(body).toEqual(
      expect.objectContaining({
        type: "urn:parsecast:problems:record-play-failed",
        title: "Play could not be recorded",
        status: 500,
        detail: "query failed",
      })
    );
  });

  it("returns 200 and increments play count on success", async () => {
    const episodeId = "11111111-1111-4111-8111-111111111111";
    const serviceClient = createServiceClient({
      episodeSelect: { data: { id: episodeId, play_count: 5 }, error: null },
      episodeUpdate: { data: { id: episodeId, play_count: 6 }, error: null },
    });

    mockRequireAuthContext.mockResolvedValueOnce({
      serviceClient,
      userId: "user-1",
      isAnonymous: false,
      anonymousDeviceId: null,
    });

    const handler = loadHandler();
    const response = await handler(createRequest("POST", { episodeId }));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body).toEqual(
      expect.objectContaining({
        recorded: true,
        episodeId,
        playCount: 6,
      })
    );
  });

  it("returns 200 with idempotent response when request_id indicates duplicate", async () => {
    const episodeId = "11111111-1111-4111-8111-111111111111";
    const serviceClient = createServiceClient({
      episodeSelect: { data: { id: episodeId, play_count: 10 }, error: null },
      idempotencyMarker: { data: null, error: null },
    });

    mockRequireAuthContext.mockResolvedValueOnce({
      serviceClient,
      userId: "user-1",
      isAnonymous: false,
      anonymousDeviceId: null,
    });

    const handler = loadHandler();
    const response = await handler(
      createRequest("POST", { episodeId, requestId: "unique-client-request-id" })
    );
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body).toEqual(
      expect.objectContaining({
        recorded: false,
        episodeId,
        playCount: 10,
      })
    );
  });
});
