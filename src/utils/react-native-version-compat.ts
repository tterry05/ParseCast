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

  // Use optional chaining and nullish coalescing for safety
  const currentVersion = runtimeVersion.version;
  if (
    currentVersion &&
    typeof currentVersion.major === "number" &&
    typeof currentVersion.minor === "number" &&
    typeof currentVersion.patch === "number"
  ) {
    compatibilityApplied = true;
    return;
  }

  // Check if we even have the flat properties to copy from
  if (typeof runtimeVersion.major !== "number") {
    compatibilityApplied = true;
    return;
  }

  runtimeVersion.version = {
    major: runtimeVersion.major,
    minor: runtimeVersion.minor,
    patch: runtimeVersion.patch,
    prerelease: runtimeVersion.prerelease ?? null,
  };
  compatibilityApplied = true;
}
