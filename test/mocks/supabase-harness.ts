import { jest } from "@jest/globals";

export interface SupabaseError {
  message: string;
}

export interface SupabaseResponse<TData> {
  data: TData;
  error: SupabaseError | null;
}

type QueryOperation = "select" | "insert" | "update" | "delete";

interface QueryExpectation {
  table: string;
  operation: QueryOperation;
  response: SupabaseResponse<unknown>;
}

interface QueryFilter {
  column: string;
  value: unknown;
}

interface QueryOrder {
  column: string;
  ascending: boolean;
}

export interface ExecutedQuery {
  table: string;
  operation: QueryOperation;
  payload: unknown;
  selectColumns: string | null;
  filters: QueryFilter[];
  orders: QueryOrder[];
  limit: number | null;
  single: boolean;
}

interface AuthUser {
  id: string;
}

interface AuthResponse {
  data: {
    user: AuthUser | null;
  };
}

class MockQueryBuilder implements PromiseLike<SupabaseResponse<unknown>> {
  private readonly filters: QueryFilter[] = [];
  private readonly orders: QueryOrder[] = [];
  private selectColumns: string | null = null;
  private limitValue: number | null = null;
  private singleRequested = false;

  constructor(
    private readonly harness: SupabaseHarness,
    private readonly table: string,
    private readonly operation: QueryOperation,
    private readonly payload: unknown = null
  ) {}

  select(columns?: string): this {
    this.selectColumns = columns ?? "*";
    return this;
  }

  eq(column: string, value: unknown): this {
    this.filters.push({ column, value });
    return this;
  }

  order(column: string, options?: { ascending?: boolean }): this {
    this.orders.push({ column, ascending: options?.ascending ?? true });
    return this;
  }

  limit(value: number): this {
    this.limitValue = value;
    return this;
  }

  single(): this {
    this.singleRequested = true;
    return this;
  }

  snapshot(): ExecutedQuery {
    return {
      table: this.table,
      operation: this.operation,
      payload: this.payload,
      selectColumns: this.selectColumns,
      filters: [...this.filters],
      orders: [...this.orders],
      limit: this.limitValue,
      single: this.singleRequested,
    };
  }

  then<TResult1 = SupabaseResponse<unknown>, TResult2 = never>(
    onfulfilled?:
      | ((value: SupabaseResponse<unknown>) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return this.harness.execute(this).then(onfulfilled ?? undefined, onrejected ?? undefined);
  }
}

class MockTableClient {
  constructor(
    private readonly harness: SupabaseHarness,
    private readonly table: string
  ) {}

  select(columns?: string): MockQueryBuilder {
    return new MockQueryBuilder(this.harness, this.table, "select").select(columns);
  }

  insert(payload: unknown): MockQueryBuilder {
    return new MockQueryBuilder(this.harness, this.table, "insert", payload);
  }

  delete(): MockQueryBuilder {
    return new MockQueryBuilder(this.harness, this.table, "delete");
  }

  update(payload: unknown): MockQueryBuilder {
    return new MockQueryBuilder(this.harness, this.table, "update", payload);
  }
}

export class SupabaseHarness {
  private readonly authQueue: AuthResponse[] = [];
  private readonly rpcQueue: SupabaseResponse<unknown>[] = [];
  private readonly queryQueue: QueryExpectation[] = [];
  private readonly executedQueries: ExecutedQuery[] = [];

  readonly authGetUser = jest.fn(async (): Promise<AuthResponse> => {
    return this.authQueue.shift() ?? { data: { user: null } };
  });

  readonly from = jest.fn((table: string): MockTableClient => {
    return new MockTableClient(this, table);
  });

  readonly rpc = jest.fn(
    async (_fnName: string, _params: Record<string, unknown>): Promise<SupabaseResponse<unknown>> => {
      return this.rpcQueue.shift() ?? { data: null, error: null };
    }
  );

  queueAuthUser(userId: string | null): void {
    this.authQueue.push({
      data: {
        user: userId ? { id: userId } : null,
      },
    });
  }

  queueRpcResponse<TData>(response: SupabaseResponse<TData>): void {
    this.rpcQueue.push(response as SupabaseResponse<unknown>);
  }

  queueQueryResponse<TData>(
    table: string,
    operation: QueryOperation,
    response: SupabaseResponse<TData>
  ): void {
    this.queryQueue.push({
      table,
      operation,
      response: response as SupabaseResponse<unknown>,
    });
  }

  getExecutedQueries(): ExecutedQuery[] {
    return [...this.executedQueries];
  }

  reset(): void {
    this.authQueue.splice(0, this.authQueue.length);
    this.rpcQueue.splice(0, this.rpcQueue.length);
    this.queryQueue.splice(0, this.queryQueue.length);
    this.executedQueries.splice(0, this.executedQueries.length);
    this.authGetUser.mockClear();
    this.from.mockClear();
    this.rpc.mockClear();
  }

  execute(builder: MockQueryBuilder): Promise<SupabaseResponse<unknown>> {
    const nextExpectation = this.queryQueue.shift();
    const query = builder.snapshot();
    this.executedQueries.push(query);

    if (!nextExpectation) {
      return Promise.reject(
        new Error(`No query response queued for ${query.operation} on table ${query.table}.`)
      );
    }

    if (
      nextExpectation.table !== query.table ||
      nextExpectation.operation !== query.operation
    ) {
      return Promise.reject(
        new Error(
          `Unexpected query. Expected ${nextExpectation.operation} on ${nextExpectation.table}, received ${query.operation} on ${query.table}.`
        )
      );
    }

    return Promise.resolve(nextExpectation.response);
  }
}

export function createSupabaseHarness(): SupabaseHarness {
  return new SupabaseHarness();
}
