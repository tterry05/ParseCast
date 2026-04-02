import { isAccountTabAvailable, resolveAccountEntryRoute } from "@/src/features/auth";

type DevGlobal = typeof globalThis & { __DEV__?: boolean };
const originalDev = (globalThis as DevGlobal).__DEV__;

describe("auth account entry routes", () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, "__DEV__", {
      configurable: true,
      value: false,
      writable: true,
    });
  });

  afterAll(() => {
    if (typeof originalDev === "undefined") {
      Reflect.deleteProperty(globalThis, "__DEV__");
      return;
    }

    Object.defineProperty(globalThis, "__DEV__", {
      configurable: true,
      value: originalDev,
      writable: true,
    });
  });

  it("returns account route when account tab is enabled", () => {
    expect(resolveAccountEntryRoute(true)).toBe("/(tabs)/account");
  });

  it("falls back to settings when account tab is disabled in production mode", () => {
    expect(isAccountTabAvailable(false)).toBe(false);
    expect(resolveAccountEntryRoute(false)).toBe("/(tabs)/settings");
  });

  it("treats account tab as available in dev mode even when disabled remotely", () => {
    Object.defineProperty(globalThis, "__DEV__", {
      configurable: true,
      value: true,
      writable: true,
    });

    expect(isAccountTabAvailable(false)).toBe(true);
    expect(resolveAccountEntryRoute(false)).toBe("/(tabs)/account");
  });
});
