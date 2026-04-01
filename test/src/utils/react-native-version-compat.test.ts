import { jest } from "@jest/globals";

const mockReactNativeVersion = {
  major: 0,
  minor: 83,
  patch: 4,
  prerelease: null as string | null,
};

jest.mock("react-native", () => ({
  ReactNativeVersion: mockReactNativeVersion,
}));

describe("react-native-version-compat", () => {
  beforeEach(() => {
    mockReactNativeVersion.major = 0;
    mockReactNativeVersion.minor = 83;
    mockReactNativeVersion.patch = 4;
    mockReactNativeVersion.prerelease = null;
    delete (mockReactNativeVersion as { version?: unknown }).version;
    jest.resetModules();
  });

  it("adds legacy version object when missing", () => {
    const module = require("@/src/utils/react-native-version-compat") as typeof import("@/src/utils/react-native-version-compat");

    module.ensureReactNativeVersionCompat();

    expect((mockReactNativeVersion as { version?: unknown }).version).toEqual({
      major: 0,
      minor: 83,
      patch: 4,
      prerelease: null,
    });
  });

  it("keeps existing legacy version object untouched", () => {
    (mockReactNativeVersion as { version?: unknown }).version = {
      major: 9,
      minor: 9,
      patch: 9,
      prerelease: "beta",
    };
    const module = require("@/src/utils/react-native-version-compat") as typeof import("@/src/utils/react-native-version-compat");

    module.ensureReactNativeVersionCompat();

    expect((mockReactNativeVersion as { version?: unknown }).version).toEqual({
      major: 9,
      minor: 9,
      patch: 9,
      prerelease: "beta",
    });
  });
});
