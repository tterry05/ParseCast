import { jest } from "@jest/globals";

interface SentryInitOptions {
  dsn: string;
  defaultIntegrations: boolean;
  environment?: string;
  release?: string;
}

interface SentryMock {
  init: jest.MockedFunction<(options: SentryInitOptions) => void>;
  flush: jest.MockedFunction<(timeout?: number) => Promise<boolean>>;
  withScope: jest.MockedFunction<(callback: (scope: { setLevel: (_level: string) => void }) => void) => void>;
  setTag: jest.MockedFunction<(key: string, value: string) => void>;
  captureException: jest.MockedFunction<(error: Error) => void>;
  captureMessage: jest.MockedFunction<(message: string) => void>;
}

const originalDeno = (globalThis as { Deno?: unknown }).Deno;

function createSentryMock(): SentryMock {
  return {
    init: jest.fn(),
    flush: jest.fn(async () => true),
    withScope: jest.fn((callback) => {
      callback({
        setLevel: () => {},
      });
    }),
    setTag: jest.fn(),
    captureException: jest.fn(),
    captureMessage: jest.fn(),
  };
}

describe("supabase/functions/_shared/sentry", () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.resetModules();

    if (typeof originalDeno === "undefined") {
      delete (globalThis as { Deno?: unknown }).Deno;
      return;
    }

    Object.defineProperty(globalThis, "Deno", {
      value: originalDeno,
      configurable: true,
      writable: true,
    });
  });

  it("initializes Sentry when legacy SENTRY_DNS secret exists", async () => {
    const sentryMock = createSentryMock();
    const getEnv = jest.fn((key: string) => {
      const values: Record<string, string | undefined> = {
        SENTRY_DNS: "https://legacy-dsn@sentry.example/1",
      };
      return values[key];
    });

    Object.defineProperty(globalThis, "Deno", {
      value: {
        env: {
          get: getEnv,
        },
      },
      configurable: true,
      writable: true,
    });

    jest.doMock("npm:@sentry/deno", () => sentryMock, { virtual: true });

    const modulePath = "../../../../../supabase/functions/_shared/sentry.ts";
    const { captureException } = require(modulePath) as {
      captureException: (error: unknown) => Promise<void>;
    };

    await captureException(new Error("legacy dsn test"));

    expect(sentryMock.init).toHaveBeenCalledTimes(1);
    expect(sentryMock.init).toHaveBeenCalledWith({
      dsn: "https://legacy-dsn@sentry.example/1",
      defaultIntegrations: false,
    });
    expect(sentryMock.captureException).toHaveBeenCalledTimes(1);
    expect(sentryMock.flush).toHaveBeenCalledTimes(1);
  });
});
