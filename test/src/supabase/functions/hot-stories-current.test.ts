import path from "node:path";
import { jest } from "@jest/globals";

type HotStoriesHandler = (request: Request) => Promise<Response> | Response;
type RequireAuthContextFn = (request: Request, requestId: string) => Promise<AuthContextMock | Response>;

interface EpisodeHotStoryRow {
  id: string;
  title: string;
  subreddit: string;
  reddit_url: string;
  reddit_url_hash: string;
  audio_url: string;
  audio_mime_type: string;
  duration_seconds: number | null;
  voice_id: string;
  source_post_id: string | null;
  source_author: string | null;
  generation_model: string;
  generation_prompt_version: string;
  storage_path: string | null;
  cache_hit_count: number;
  created_at: string;
}

interface QueryError {
  message: string;
}

interface QueryResult {
  data: EpisodeHotStoryRow[] | null;
  error: QueryError | null;
}

interface EpisodesQueryBuilder {
  select: jest.MockedFunction<(columns: string) => EpisodesQueryBuilder>;
  order: jest.MockedFunction<(column: string, options: { ascending: boolean }) => EpisodesQueryBuilder>;
  limit: jest.MockedFunction<(count: number) => Promise<QueryResult>>;
}

interface ServiceClientMock {
  from: jest.MockedFunction<(table: "episodes") => EpisodesQueryBuilder>;
}

interface AuthContextMock {
  serviceClient: ServiceClientMock;
}

interface ServiceClientSetup {
  serviceClient: ServiceClientMock;
  fromMock: ServiceClientMock["from"];
  episodesQuery: EpisodesQueryBuilder;
}

let capturedHandler: HotStoriesHandler | null = null;
const mockRequireAuthContext = jest.fn<RequireAuthContextFn>();

function createEpisodeRow(overrides: Partial<EpisodeHotStoryRow> = {}): EpisodeHotStoryRow {
  return {
    id: "episode-1",
    title: "A real generated story",
    subreddit: "reactnative",
    reddit_url: "https://www.reddit.com/r/reactnative/comments/abc123/example_story/",
    reddit_url_hash: "hash-abc123",
    audio_url: "https://rlusbqxbsmueiwlfancr.supabase.co/storage/v1/object/public/audio_cache/abc123.wav",
    audio_mime_type: "audio/wav",
    duration_seconds: 180,
    voice_id: "Puck",
    source_post_id: "abc123",
    source_author: "real-author",
    generation_model: "gemini-3.1-flash-lite-preview+gemini-2.5-flash-preview-tts",
    generation_prompt_version: "v2",
    storage_path: "audio_cache/abc123.wav",
    cache_hit_count: 3,
    created_at: "2026-04-02T10:00:00.000Z",
    ...overrides,
  };
}

function createServiceClient(result: QueryResult): ServiceClientSetup {
  const episodesQuery = {} as EpisodesQueryBuilder;
  episodesQuery.select = jest.fn(() => episodesQuery);
  episodesQuery.order = jest.fn(() => episodesQuery);
  episodesQuery.limit = jest.fn(async () => result);

  const fromMock = jest.fn((_table: "episodes") => episodesQuery) as ServiceClientMock["from"];

  return {
    serviceClient: {
      from: fromMock,
    },
    fromMock,
    episodesQuery,
  };
}

function loadHandler(): HotStoriesHandler {
  capturedHandler = null;
  const authModulePath = path.resolve(__dirname, "../../../../supabase/functions/_shared/auth.ts");
  const sentryModulePath = path.resolve(__dirname, "../../../../supabase/functions/_shared/sentry.ts");
  const functionModulePath = path.resolve(__dirname, "../../../../supabase/functions/hot-stories-current/index.ts");

  jest.isolateModules(() => {
    jest.doMock("jsr:@supabase/functions-js/edge-runtime.d.ts", () => ({}), {
      virtual: true,
    });
    jest.doMock(authModulePath, () => ({
      requireAuthContext: (request: Request, requestId: string) => mockRequireAuthContext(request, requestId),
    }));
    jest.doMock(sentryModulePath, () => ({
      initSentry: jest.fn(),
      serveWithSentry: (_functionName: string, handler: HotStoriesHandler) => {
        capturedHandler = handler;
      },
    }));

    require(functionModulePath);
  });

  if (!capturedHandler) {
    throw new Error("hot-stories-current handler was not registered.");
  }

  return capturedHandler;
}

function createRequest(method: string): Request {
  return new Request("https://example.supabase.co/functions/v1/hot-stories-current", {
    method,
    headers: {
      authorization: "Bearer test-token",
    },
  });
}

describe("supabase/functions/hot-stories-current", () => {
  beforeEach(() => {
    jest.resetModules();
    mockRequireAuthContext.mockReset();
    capturedHandler = null;
  });

  it("returns 405 for unsupported methods", async () => {
    const handler = loadHandler();

    const response = await handler(createRequest("PUT"));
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

  it("short-circuits when auth helper returns a response", async () => {
    const unauthorized = new Response("unauthorized", { status: 401 });
    mockRequireAuthContext.mockResolvedValueOnce(unauthorized);

    const handler = loadHandler();
    const response = await handler(createRequest("GET"));

    expect(response).toBe(unauthorized);
  });

  it("filters seed fixture episodes and applies candidate overfetch limit", async () => {
    const seedFixture = createEpisodeRow({
      id: "seed-1",
      title: "Seed Story 1",
      subreddit: "r/postcast",
      source_author: "seed-author",
      generation_model: "seed-model",
      generation_prompt_version: "v1",
      audio_url: "https://example.com/audio/seed-1.wav",
      storage_path: null,
      cache_hit_count: 35,
    });
    const generatedEpisode = createEpisodeRow({
      id: "real-1",
      title: "A generated production story",
      cache_hit_count: 1,
    });
    const serviceSetup = createServiceClient({
      data: [seedFixture, generatedEpisode],
      error: null,
    });

    mockRequireAuthContext.mockResolvedValueOnce({
      serviceClient: serviceSetup.serviceClient,
    });
    jest.spyOn(globalThis.crypto, "randomUUID").mockReturnValue("123e4567-e89b-12d3-a456-426614174000");

    const handler = loadHandler();
    const response = await handler(createRequest("GET"));
    const body = (await response.json()) as {
      totalStories: number;
      picks: Array<{ title: string; rank: number }>;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("x-parsecast-request-id")).toBe("123e4567-e89b-12d3-a456-426614174000");
    expect(serviceSetup.fromMock).toHaveBeenCalledWith("episodes");
    expect(serviceSetup.episodesQuery.limit).toHaveBeenCalledWith(200);
    expect(body.totalStories).toBe(1);
    expect(body.picks).toEqual([
      expect.objectContaining({
        rank: 1,
        title: "A generated production story",
      }),
    ]);
  });

  it("returns 500 problem details when the episodes query fails", async () => {
    const serviceSetup = createServiceClient({
      data: null,
      error: {
        message: "episodes query exploded",
      },
    });
    mockRequireAuthContext.mockResolvedValueOnce({
      serviceClient: serviceSetup.serviceClient,
    });

    const handler = loadHandler();
    const response = await handler(createRequest("GET"));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(500);
    expect(body).toEqual(
      expect.objectContaining({
        type: "urn:parsecast:problems:hot-stories-query-failed",
        title: "Hot stories query failed",
        status: 500,
        detail: "episodes query exploded",
      })
    );
  });
});
