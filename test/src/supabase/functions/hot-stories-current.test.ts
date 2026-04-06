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
  contains_swearing: boolean | null;
  storage_path: string | null;
  cache_hit_count: number;
  like_count: number;
  play_count: number;
  is_public: boolean;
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
  eq: jest.MockedFunction<(column: string, value: unknown) => EpisodesQueryBuilder>;
  gte: jest.MockedFunction<(column: string, value: unknown) => EpisodesQueryBuilder>;
  order: jest.MockedFunction<(column: string, options: { ascending: boolean }) => EpisodesQueryBuilder>;
  limit: jest.MockedFunction<(count: number) => Promise<QueryResult>>;
}

interface EpisodeLikesQueryBuilder {
  select: jest.MockedFunction<(columns: string) => EpisodeLikesQueryBuilder>;
  eq: jest.MockedFunction<(column: string, value: unknown) => EpisodeLikesQueryBuilder>;
  in: jest.MockedFunction<(column: string, values: readonly string[]) => EpisodeLikesQueryBuilder>;
  limit: jest.MockedFunction<(count: number) => EpisodeLikesQueryBuilder>;
  returns: jest.MockedFunction<() => Promise<{ data: Array<{ episode_id: string }>; error: QueryError | null }>>;
}

interface ServiceClientMock {
  from: jest.MockedFunction<(table: "episodes" | "episode_likes") => EpisodesQueryBuilder | EpisodeLikesQueryBuilder>;
}

interface AuthContextMock {
  serviceClient: ServiceClientMock;
  isAnonymous: boolean;
  userId: string;
}

interface ServiceClientSetup {
  serviceClient: ServiceClientMock;
  fromMock: ServiceClientMock["from"];
  episodesQuery: EpisodesQueryBuilder;
  likesQuery: EpisodeLikesQueryBuilder;
}

let capturedHandler: HotStoriesHandler | null = null;
const mockRequireAuthContext = jest.fn<RequireAuthContextFn>();

function createEpisodeRow(overrides: Partial<EpisodeHotStoryRow> = {}): EpisodeHotStoryRow {
  return {
    id: "11111111-1111-4111-8111-111111111111",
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
    contains_swearing: false,
    storage_path: "audio_cache/abc123.wav",
    cache_hit_count: 3,
    like_count: 7,
    play_count: 24,
    is_public: true,
    created_at: "2026-04-02T10:00:00.000Z",
    ...overrides,
  };
}

function createServiceClient(result: QueryResult): ServiceClientSetup {
  const episodesQuery = {} as EpisodesQueryBuilder;
  episodesQuery.select = jest.fn(() => episodesQuery);
  episodesQuery.eq = jest.fn(() => episodesQuery);
  episodesQuery.gte = jest.fn(() => episodesQuery);
  episodesQuery.order = jest.fn(() => episodesQuery);
  episodesQuery.limit = jest.fn(async () => result);

  const likesQuery = {} as EpisodeLikesQueryBuilder;
  likesQuery.select = jest.fn(() => likesQuery);
  likesQuery.eq = jest.fn(() => likesQuery);
  likesQuery.in = jest.fn(() => likesQuery);
  likesQuery.limit = jest.fn(() => likesQuery);
  likesQuery.returns = jest.fn(async () => ({ data: [], error: null }));

  const fromMock = jest.fn((table: "episodes" | "episode_likes") => {
    if (table === "episode_likes") {
      return likesQuery;
    }
    return episodesQuery;
  }) as ServiceClientMock["from"];

  return {
    serviceClient: {
      from: fromMock,
    },
    fromMock,
    episodesQuery,
    likesQuery,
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
      isAnonymous: true,
      userId: "user-1",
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
    expect(serviceSetup.episodesQuery.eq).toHaveBeenCalledWith("is_public", true);
    expect(serviceSetup.episodesQuery.limit).toHaveBeenCalledWith(180);
    expect(body.totalStories).toBe(1);
    expect(body.picks).toEqual([
      expect.objectContaining({
        rank: 1,
        title: "A generated production story",
        likeCount: expect.any(Number),
        playCount: expect.any(Number),
        likedByMe: false,
        containsSwearing: false,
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
      isAnonymous: true,
      userId: "user-1",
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

  it("returns likedByMe for authenticated non-anonymous users", async () => {
    const episode = createEpisodeRow({
      id: "22222222-2222-4222-8222-222222222222",
    });
    const serviceSetup = createServiceClient({
      data: [episode],
      error: null,
    });
    serviceSetup.likesQuery.returns.mockResolvedValueOnce({
      data: [{ episode_id: episode.id }],
      error: null,
    });

    mockRequireAuthContext.mockResolvedValueOnce({
      serviceClient: serviceSetup.serviceClient,
      isAnonymous: false,
      userId: "user-42",
    });

    const handler = loadHandler();
    const response = await handler(createRequest("GET"));
    const body = (await response.json()) as {
      picks: Array<{ likedByMe: boolean; likeCount: number; playCount: number }>;
    };

    expect(response.status).toBe(200);
    expect(serviceSetup.fromMock).toHaveBeenCalledWith("episode_likes");
    expect(serviceSetup.likesQuery.eq).toHaveBeenCalledWith("user_id", "user-42");
    expect(body.picks[0]?.likedByMe).toBe(true);
    expect(typeof body.picks[0]?.likeCount).toBe("number");
    expect(typeof body.picks[0]?.playCount).toBe("number");
  });

  it("returns 400 problem details for invalid sort query values", async () => {
    const handler = loadHandler();
    const response = await handler(
      new Request("https://example.supabase.co/functions/v1/hot-stories-current?sort=invalid", {
        method: "GET",
        headers: {
          authorization: "Bearer test-token",
        },
      })
    );
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(400);
    expect(body).toEqual(
      expect.objectContaining({
        type: "urn:parsecast:problems:invalid-request",
        title: "Invalid sort",
        status: 400,
      })
    );
    expect(mockRequireAuthContext).not.toHaveBeenCalled();
  });
});
