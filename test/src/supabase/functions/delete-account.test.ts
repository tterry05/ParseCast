import path from "node:path";
import { jest } from "@jest/globals";
import { createMockFunction } from "../../test-utils";

type DeleteAccountHandler = (request: Request) => Promise<Response> | Response;

interface QueryError {
  message: string;
  code?: string | null;
}

interface DeleteQueryResult<Row extends Record<string, unknown>> {
  data: Row[] | null;
  error: QueryError | null;
}

interface DeleteBuilderWithSelect<Row extends Record<string, unknown>> {
  eq: jest.MockedFunction<(column: string, value: unknown) => DeleteBuilderWithSelect<Row>>;
  select: jest.MockedFunction<(columns: string) => Promise<DeleteQueryResult<Row>>>;
}

interface DeleteTableWithSelect<Row extends Record<string, unknown>> {
  delete: jest.MockedFunction<() => DeleteBuilderWithSelect<Row>>;
}

interface DeleteBuilderWithoutSelect {
  eq: jest.MockedFunction<(column: string, value: unknown) => Promise<{ error: QueryError | null }>>;
}

interface DeleteTableWithoutSelect {
  delete: jest.MockedFunction<() => DeleteBuilderWithoutSelect>;
}

interface UpdateBuilderWithSelect<Row extends Record<string, unknown>> {
  eq: jest.MockedFunction<(column: string, value: unknown) => UpdateBuilderWithSelect<Row>>;
  select: jest.MockedFunction<(columns: string) => Promise<DeleteQueryResult<Row>>>;
}

interface UpdateTableWithSelect<Row extends Record<string, unknown>> {
  update: jest.MockedFunction<(payload: Record<string, unknown>) => UpdateBuilderWithSelect<Row>>;
}

type TableMock =
  | DeleteTableWithSelect<Record<string, unknown>>
  | DeleteTableWithoutSelect
  | UpdateTableWithSelect<Record<string, unknown>>;

interface ServiceClientMock {
  from: jest.MockedFunction<(table: string) => TableMock>;
  auth: {
    admin: {
      deleteUser: jest.MockedFunction<
        (userId: string, shouldSoftDelete?: boolean) => Promise<{ error: QueryError | null }>
      >;
    };
  };
}

interface AuthContextMock {
  serviceClient: ServiceClientMock;
  userId: string;
  isAnonymous: boolean;
}

const mockRequireAuthContext = createMockFunction<
  (request: Request, requestId: string) => Promise<AuthContextMock | Response>
>();

let capturedHandler: DeleteAccountHandler | null = null;

function createDeleteTableWithSelect<Row extends Record<string, unknown>>(
  result: DeleteQueryResult<Row>
): DeleteTableWithSelect<Row> {
  const builder = {} as DeleteBuilderWithSelect<Row>;
  builder.eq = createMockFunction<(column: string, value: unknown) => DeleteBuilderWithSelect<Row>>().mockImplementation(
    () => builder
  );
  builder.select = createMockFunction<(columns: string) => Promise<DeleteQueryResult<Row>>>().mockResolvedValue(result);

  return {
    delete: createMockFunction<() => DeleteBuilderWithSelect<Row>>().mockReturnValue(builder),
  };
}

function createDeleteTableWithoutSelect(result: { error: QueryError | null }): DeleteTableWithoutSelect {
  const builder = {} as DeleteBuilderWithoutSelect;
  builder.eq = createMockFunction<(column: string, value: unknown) => Promise<{ error: QueryError | null }>>().mockResolvedValue(
    result
  );

  return {
    delete: createMockFunction<() => DeleteBuilderWithoutSelect>().mockReturnValue(builder),
  };
}

function createUpdateTableWithSelect<Row extends Record<string, unknown>>(
  result: DeleteQueryResult<Row>
): UpdateTableWithSelect<Row> {
  const builder = {} as UpdateBuilderWithSelect<Row>;
  builder.eq = createMockFunction<(column: string, value: unknown) => UpdateBuilderWithSelect<Row>>().mockImplementation(
    () => builder
  );
  builder.select = createMockFunction<(columns: string) => Promise<DeleteQueryResult<Row>>>().mockResolvedValue(result);

  return {
    update: createMockFunction<(payload: Record<string, unknown>) => UpdateBuilderWithSelect<Row>>().mockReturnValue(builder),
  };
}

function createServiceClient(): ServiceClientMock {
  return {
    from: createMockFunction<(table: string) => TableMock>(),
    auth: {
      admin: {
        deleteUser: createMockFunction<
          (userId: string, shouldSoftDelete?: boolean) => Promise<{ error: QueryError | null }>
        >().mockResolvedValue({
          error: null,
        }),
      },
    },
  };
}

function loadHandler(): DeleteAccountHandler {
  capturedHandler = null;

  const authModulePath = path.resolve(__dirname, "../../../../supabase/functions/_shared/auth.ts");
  const sentryModulePath = path.resolve(__dirname, "../../../../supabase/functions/_shared/sentry.ts");
  const functionModulePath = path.resolve(__dirname, "../../../../supabase/functions/delete-account/index.ts");

  jest.isolateModules(() => {
    jest.doMock("jsr:@supabase/functions-js/edge-runtime.d.ts", () => ({}), {
      virtual: true,
    });
    jest.doMock(authModulePath, () => ({
      requireAuthContext: (request: Request, requestId: string) => mockRequireAuthContext(request, requestId),
    }));
    jest.doMock(sentryModulePath, () => ({
      initSentry: jest.fn(),
      serveWithSentry: (_functionName: string, handler: DeleteAccountHandler) => {
        capturedHandler = handler;
      },
    }));

    require(functionModulePath);
  });

  if (!capturedHandler) {
    throw new Error("delete-account handler was not registered.");
  }

  return capturedHandler;
}

function createRequest(method: string, body?: Record<string, unknown> | string): Request {
  let encodedBody: string | undefined;
  if (typeof body === "string") {
    encodedBody = body;
  } else if (body !== undefined) {
    encodedBody = JSON.stringify(body);
  }

  return new Request("https://example.supabase.co/functions/v1/delete-account", {
    method,
    headers: {
      authorization: "Bearer test-token",
      "content-type": "application/json",
    },
    ...(typeof encodedBody === "string"
      ? {
          body: encodedBody,
        }
      : {}),
  });
}

describe("supabase/functions/delete-account", () => {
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
    const response = await handler(createRequest("POST", {}));

    expect(response).toBe(unauthorized);
  });

  it("returns 403 when user is anonymous", async () => {
    const serviceClient = createServiceClient();
    mockRequireAuthContext.mockResolvedValueOnce({
      serviceClient,
      userId: "anon-user",
      isAnonymous: true,
    });

    const handler = loadHandler();
    const response = await handler(createRequest("POST", {}));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(403);
    expect(body).toEqual(
      expect.objectContaining({
        type: "urn:parsecast:problems:anonymous-not-supported",
        title: "Authentication required",
        status: 403,
      })
    );
  });

  it("returns 400 for unsupported delete modes", async () => {
    const serviceClient = createServiceClient();
    mockRequireAuthContext.mockResolvedValueOnce({
      serviceClient,
      userId: "user-1",
      isAnonymous: false,
    });

    const handler = loadHandler();
    const response = await handler(createRequest("POST", { mode: "wipe-everything" }));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(400);
    expect(body).toEqual(
      expect.objectContaining({
        type: "urn:parsecast:problems:invalid-request",
        title: "Invalid request",
        status: 400,
        detail: "mode must be either 'account' or 'data'.",
      })
    );
    expect(serviceClient.auth.admin.deleteUser).not.toHaveBeenCalled();
  });

  it("hard deletes the authenticated user for account mode", async () => {
    const serviceClient = createServiceClient();
    mockRequireAuthContext.mockResolvedValueOnce({
      serviceClient,
      userId: "user-1",
      isAnonymous: false,
    });

    const handler = loadHandler();
    const response = await handler(createRequest("POST", { mode: "account" }));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(serviceClient.auth.admin.deleteUser).toHaveBeenCalledWith("user-1", false);
    expect(body).toEqual(
      expect.objectContaining({
        deleted: true,
        userId: "user-1",
        mode: "account",
        cleanupSummary: null,
      })
    );
  });

  it("falls back to soft delete when account hard delete fails", async () => {
    const serviceClient = createServiceClient();
    serviceClient.auth.admin.deleteUser.mockResolvedValueOnce({
      error: {
        message: "delete user failed",
        code: "auth_failed",
      },
    });
    mockRequireAuthContext.mockResolvedValueOnce({
      serviceClient,
      userId: "user-1",
      isAnonymous: false,
    });

    const handler = loadHandler();
    const response = await handler(createRequest("POST", { mode: "account" }));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(serviceClient.auth.admin.deleteUser).toHaveBeenNthCalledWith(1, "user-1", false);
    expect(serviceClient.auth.admin.deleteUser).toHaveBeenNthCalledWith(2, "user-1", true);
    expect(body).toEqual(
      expect.objectContaining({
        deleted: true,
        userId: "user-1",
        mode: "account",
        cleanupSummary: null,
      })
    );
  });

  it("returns 500 when account hard delete and soft-delete fallback both fail", async () => {
    const serviceClient = createServiceClient();
    serviceClient.auth.admin.deleteUser
      .mockResolvedValueOnce({
        error: {
          message: "delete user failed",
          code: "auth_failed",
        },
      })
      .mockResolvedValueOnce({
        error: {
          message: "soft delete failed",
          code: "auth_soft_failed",
        },
      });
    mockRequireAuthContext.mockResolvedValueOnce({
      serviceClient,
      userId: "user-1",
      isAnonymous: false,
    });

    const handler = loadHandler();
    const response = await handler(createRequest("POST", { mode: "account" }));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(500);
    expect(serviceClient.auth.admin.deleteUser).toHaveBeenNthCalledWith(1, "user-1", false);
    expect(serviceClient.auth.admin.deleteUser).toHaveBeenNthCalledWith(2, "user-1", true);
    expect(body).toEqual(
      expect.objectContaining({
        type: "urn:parsecast:problems:delete-account-failed",
        title: "Account deletion failed",
        status: 500,
        detail: "soft delete failed",
      })
    );
  });

  it("deletes data and soft-deletes auth user for data mode", async () => {
    const serviceClient = createServiceClient();
    const playlistsTable = createDeleteTableWithSelect({
      data: [{ id: "playlist-1" }, { id: "playlist-2" }],
      error: null,
    });
    const userLibraryTable = createDeleteTableWithSelect({
      data: [{ episode_id: "episode-1" }],
      error: null,
    });
    const downloadedEpisodesTable = createDeleteTableWithSelect({
      data: [{ id: "download-1" }],
      error: null,
    });
    const listeningSessionsTable = createDeleteTableWithSelect({
      data: [{ id: "listen-1" }, { id: "listen-2" }],
      error: null,
    });
    const profileTable = createUpdateTableWithSelect({
      data: [{ id: "user-1" }],
      error: null,
    });
    const userQuotasTable = createDeleteTableWithoutSelect({
      error: null,
    });

    serviceClient.from.mockImplementation((table) => {
      switch (table) {
        case "playlists":
          return playlistsTable;
        case "user_library":
          return userLibraryTable;
        case "downloaded_episodes":
          return downloadedEpisodesTable;
        case "listening_sessions":
          return listeningSessionsTable;
        case "profiles":
          return profileTable;
        case "user_quotas":
          return userQuotasTable;
        default:
          throw new Error(`Unexpected table: ${table}`);
      }
    });

    mockRequireAuthContext.mockResolvedValueOnce({
      serviceClient,
      userId: "user-1",
      isAnonymous: false,
    });

    const handler = loadHandler();
    const response = await handler(createRequest("POST", { mode: "data" }));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(serviceClient.auth.admin.deleteUser).toHaveBeenCalledWith("user-1", true);
    expect(serviceClient.from).toHaveBeenCalledWith("playlists");
    expect(serviceClient.from).toHaveBeenCalledWith("user_library");
    expect(serviceClient.from).toHaveBeenCalledWith("downloaded_episodes");
    expect(serviceClient.from).toHaveBeenCalledWith("listening_sessions");
    expect(serviceClient.from).toHaveBeenCalledWith("profiles");
    expect(serviceClient.from).toHaveBeenCalledWith("user_quotas");
    expect(body).toEqual(
      expect.objectContaining({
        deleted: true,
        userId: "user-1",
        mode: "data",
        cleanupSummary: expect.objectContaining({
          deletedPlaylists: 2,
          deletedLibraryItems: 1,
          deletedDownloads: 1,
          deletedListeningSessions: 2,
          cleanedProfile: true,
          cleanedUserQuota: true,
          softDeletedAuthUser: true,
        }),
      })
    );
  });

  it("continues data deletion when listening_sessions table is missing", async () => {
    const serviceClient = createServiceClient();
    const playlistsTable = createDeleteTableWithSelect({
      data: [{ id: "playlist-1" }],
      error: null,
    });
    const userLibraryTable = createDeleteTableWithSelect({
      data: [{ episode_id: "episode-1" }],
      error: null,
    });
    const downloadedEpisodesTable = createDeleteTableWithSelect({
      data: [{ id: "download-1" }],
      error: null,
    });
    const listeningSessionsTable = createDeleteTableWithSelect({
      data: null,
      error: {
        message: "Could not find the table 'public.listening_sessions' in the schema cache",
        code: "PGRST205",
      },
    });
    const profileTable = createUpdateTableWithSelect({
      data: [{ id: "user-1" }],
      error: null,
    });
    const userQuotasTable = createDeleteTableWithoutSelect({
      error: null,
    });

    serviceClient.from.mockImplementation((table) => {
      switch (table) {
        case "playlists":
          return playlistsTable;
        case "user_library":
          return userLibraryTable;
        case "downloaded_episodes":
          return downloadedEpisodesTable;
        case "listening_sessions":
          return listeningSessionsTable;
        case "profiles":
          return profileTable;
        case "user_quotas":
          return userQuotasTable;
        default:
          throw new Error(`Unexpected table: ${table}`);
      }
    });

    mockRequireAuthContext.mockResolvedValueOnce({
      serviceClient,
      userId: "user-1",
      isAnonymous: false,
    });

    const handler = loadHandler();
    const response = await handler(createRequest("POST", { mode: "data" }));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(serviceClient.auth.admin.deleteUser).toHaveBeenCalledWith("user-1", true);
    expect(body).toEqual(
      expect.objectContaining({
        deleted: true,
        userId: "user-1",
        mode: "data",
        cleanupSummary: expect.objectContaining({
          deletedListeningSessions: 0,
          softDeletedAuthUser: true,
        }),
      })
    );
  });

  it("returns 500 when data-mode playlist cleanup fails", async () => {
    const serviceClient = createServiceClient();
    const playlistsTable = createDeleteTableWithSelect({
      data: null,
      error: {
        message: "playlist delete failed",
      },
    });
    serviceClient.from.mockImplementation((table) => {
      if (table === "playlists") {
        return playlistsTable;
      }
      throw new Error(`Unexpected table: ${table}`);
    });
    mockRequireAuthContext.mockResolvedValueOnce({
      serviceClient,
      userId: "user-1",
      isAnonymous: false,
    });

    const handler = loadHandler();
    const response = await handler(createRequest("POST", { mode: "data" }));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(500);
    expect(body).toEqual(
      expect.objectContaining({
        type: "urn:parsecast:problems:delete-data-failed",
        title: "Data deletion failed",
        status: 500,
        detail: "playlist delete failed",
      })
    );
    expect(serviceClient.auth.admin.deleteUser).not.toHaveBeenCalled();
  });
});
