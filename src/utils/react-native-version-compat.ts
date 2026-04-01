import * as ReactNative from "react-native";

interface ReactNativeVersionWithLegacyShape {
  major: number;
  minor: number;
  patch: number;
  prerelease: string | null;
  version?: {
    major: number;
    minor: number;
    patch: number;
    prerelease: string | null;
  };
}

let compatibilityApplied = false;

function isLegacyHost(value: unknown): value is ReactNativeVersionWithLegacyShape {
  if (!value || typeof value !== "object") {
    return false;
  }

  const candidate = value as Partial<ReactNativeVersionWithLegacyShape>;
  return (
    typeof candidate.major === "number" &&
    typeof candidate.minor === "number" &&
    typeof candidate.patch === "number"
  );
}

function resolveRuntimeVersionHost(): ReactNativeVersionWithLegacyShape | null {
  const moduleRecord = ReactNative as unknown as {
    ReactNativeVersion?: unknown;
  };
  return isLegacyHost(moduleRecord.ReactNativeVersion) ? moduleRecord.ReactNativeVersion : null;
}

export function ensureReactNativeVersionCompat(): void {
  if (compatibilityApplied) {
    return;
  }

  const runtimeVersion = resolveRuntimeVersionHost();
  if (!runtimeVersion) {
    compatibilityApplied = true;
    return;
  }

  if (
    runtimeVersion.version &&
    typeof runtimeVersion.version.major === "number" &&
    typeof runtimeVersion.version.minor === "number" &&
    typeof runtimeVersion.version.patch === "number"
  ) {
    compatibilityApplied = true;
    return;
  }

  runtimeVersion.version = {
    major: runtimeVersion.major,
    minor: runtimeVersion.minor,
    patch: runtimeVersion.patch,
    prerelease: runtimeVersion.prerelease,
  };
  compatibilityApplied = true;
}
