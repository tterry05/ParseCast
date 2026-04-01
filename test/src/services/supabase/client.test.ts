import { jest } from "@jest/globals";

interface RuntimeConfigMock {
  supabaseUrl: string;
  supabaseAnonKey: string;
}

type SupabaseClientModule = typeof import("@/src/services/supabase/client");

function mockRuntimeConfig(overrides: Partial<RuntimeConfigMock> = {}): void {
  const runtimeConfig: RuntimeConfigMock = {
    supabaseUrl: "https://example.supabase.co",
    supabaseAnonKey: "anon-key",
    ...overrides,
  };

  jest.doMock("@/src/config/runtime", () => ({ runtimeConfig }));
}

function mockSupabaseClientFactory(): {
  createClient: jest.Mock;
  client: Record<string, unknown>;
} {
  const client = { auth: {} };
  const createClient = jest.fn(() => client);

  jest.doMock("@supabase/supabase-js", () => ({
    createClient,
  }));

  return { createClient, client };
}

function loadSupabaseClientModule(): SupabaseClientModule {
  return require("@/src/services/supabase/client") as SupabaseClientModule;
}

describe("supabase.client", () => {
  beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
  });

  it("creates the Supabase client when runtime config is present", () => {
    mockRuntimeConfig();
    const { createClient, client } = mockSupabaseClientFactory();

    const module = loadSupabaseClientModule();

    expect(createClient).toHaveBeenCalledTimes(1);
    expect(createClient).toHaveBeenCalledWith("https://example.supabase.co", "anon-key", {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    });
    expect(module.supabase).toBe(client);
  });

  it("throws a deterministic error when both Supabase env values are missing", () => {
    mockRuntimeConfig({
      supabaseUrl: "",
      supabaseAnonKey: "",
    });
    const { createClient } = mockSupabaseClientFactory();

    expect(() => loadSupabaseClientModule()).toThrow(
      "Supabase client is not configured. Missing environment variables: EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_ANON_KEY."
    );
    expect(createClient).not.toHaveBeenCalled();
  });

  it("throws a deterministic error when one Supabase env value is missing", () => {
    mockRuntimeConfig({
      supabaseUrl: "",
    });
    const { createClient } = mockSupabaseClientFactory();

    expect(() => loadSupabaseClientModule()).toThrow(
      "Supabase client is not configured. Missing environment variable: EXPO_PUBLIC_SUPABASE_URL."
    );
    expect(createClient).not.toHaveBeenCalled();
  });
});
