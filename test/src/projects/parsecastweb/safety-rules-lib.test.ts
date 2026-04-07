import { jest } from "@jest/globals";

import {
  getSafetyRulesSnapshot,
  hasSafetyRulesAdminConfig,
  parseSafetyRulesRows,
  updateSafetyRules,
} from "../../../../projects/parsecastweb/src/lib/safety-rules";

interface QueryResult<Row> {
  data: Row | null;
  error: { message: string } | null;
}

interface QueryBuilder<Row> {
  select: (columns: string) => QueryBuilder<Row>;
  eq: (column: string, value: number) => QueryBuilder<Row>;
  limit: (count: number) => QueryBuilder<Row>;
  maybeSingle: () => Promise<QueryResult<Row>>;
  upsert: (values: Record<string, unknown>, options: { onConflict: string }) => Promise<{ error: { message: string } | null }>;
}

type JestMock = ReturnType<typeof jest.fn>;

interface MockQueryBuilder<Row> extends QueryBuilder<Row> {
  selectMock: JestMock;
  eqMock: JestMock;
  limitMock: JestMock;
  maybeSingleMock: JestMock;
  upsertMock: JestMock;
}

function createQueryBuilder<Row>(readResult: QueryResult<Row>, upsertError: { message: string } | null = null): MockQueryBuilder<Row> {
  const builder = {} as MockQueryBuilder<Row>;

  const selectMock = jest.fn(() => builder);
  const eqMock = jest.fn(() => builder);
  const limitMock = jest.fn(() => builder);
  const maybeSingleMock = jest.fn(async () => readResult);
  const upsertMock = jest.fn(async () => ({ error: upsertError }));

  builder.select = selectMock as QueryBuilder<Row>["select"];
  builder.eq = eqMock as QueryBuilder<Row>["eq"];
  builder.limit = limitMock as QueryBuilder<Row>["limit"];
  builder.maybeSingle = maybeSingleMock as QueryBuilder<Row>["maybeSingle"];
  builder.upsert = upsertMock as QueryBuilder<Row>["upsert"];
  builder.selectMock = selectMock;
  builder.eqMock = eqMock;
  builder.limitMock = limitMock;
  builder.maybeSingleMock = maybeSingleMock;
  builder.upsertMock = upsertMock;

  return builder;
}

describe("parsecastweb safety rules lib", () => {
  const originalEnv = { ...process.env };
  afterEach(() => {
    process.env = { ...originalEnv };
    jest.clearAllMocks();
  });

  it("parses app control config rows into safety rule snapshots", () => {
    const snapshot = parseSafetyRulesRows([
      {
        id: 1,
        version: 7,
        updated_at: "2026-04-08T18:10:00.000Z",
        nsfw_allowed: true,
        minimum_text_length: "120",
      },
    ]);

    expect(snapshot).toEqual({
      nsfwAllowed: true,
      minimumTextLength: 120,
      nsfwAllowedVersion: 7,
      minimumTextLengthVersion: 7,
      updatedAt: "2026-04-08T18:10:00.000Z",
    });
  });

  it("falls back to safe defaults for invalid rows", () => {
    const snapshot = parseSafetyRulesRows([
      {
        id: 1,
        version: null,
        updated_at: "not-a-date",
        nsfw_allowed: "not-a-bool",
        minimum_text_length: -12,
      },
    ]);

    expect(snapshot).toEqual({
      nsfwAllowed: false,
      minimumTextLength: 0,
      nsfwAllowedVersion: 0,
      minimumTextLengthVersion: 0,
      updatedAt: null,
    });
  });

  it("requires admin supabase env configuration", () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "";
    expect(hasSafetyRulesAdminConfig()).toBe(false);

    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";
    expect(hasSafetyRulesAdminConfig()).toBe(true);
  });

  it("reads the single app_control_config row when loading safety rules", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";

    const queryBuilder = createQueryBuilder({
      data: {
        id: 1,
        version: 11,
        updated_at: "2026-04-08T18:10:00.000Z",
        nsfw_allowed: true,
        minimum_text_length: "150",
      },
      error: null,
    });
    const fromMock = jest.fn(() => queryBuilder);
    const client = { from: fromMock } as unknown as Parameters<typeof getSafetyRulesSnapshot>[0];

    const snapshot = await getSafetyRulesSnapshot(client);

    expect(fromMock).toHaveBeenCalledWith("app_control_config");
    expect(queryBuilder.selectMock).toHaveBeenCalledWith("version, updated_at, nsfw_allowed, minimum_text_length");
    expect(queryBuilder.eqMock).toHaveBeenCalledWith("id", 1);
    expect(snapshot).toEqual({
      nsfwAllowed: true,
      minimumTextLength: 150,
      nsfwAllowedVersion: 11,
      minimumTextLengthVersion: 11,
      updatedAt: "2026-04-08T18:10:00.000Z",
    });
  });

  it("writes safety rule updates to app_control_config", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-key";

    const queryBuilder = createQueryBuilder({
      data: {
        version: 4,
      },
      error: null,
    });
    const fromMock = jest.fn(() => queryBuilder);
    const client = { from: fromMock } as unknown as Parameters<typeof updateSafetyRules>[1];

    await updateSafetyRules(
      {
        nsfwAllowed: false,
        minimumTextLength: 120,
      },
      client
    );

    expect(fromMock).toHaveBeenCalledWith("app_control_config");
    expect(queryBuilder.selectMock).toHaveBeenCalledWith("version");
    expect(queryBuilder.upsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 1,
        version: 5,
        updated_by: null,
        nsfw_allowed: false,
        minimum_text_length: 120,
      }),
      {
        onConflict: "id",
      }
    );
  });
});
