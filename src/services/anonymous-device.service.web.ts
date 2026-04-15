import { createClientLogger } from "@/src/utils/client-logger";

export const ANONYMOUS_DEVICE_ID_HEADER = "x-parsecast-anonymous-device-id";
export const LEGACY_ANONYMOUS_DEVICE_ID_HEADER = "x-postcast-anonymous-device-id";

const STORAGE_KEY = "parsecast.anonymous-device-id";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

let cachedDeviceId: string | null = null;
const logger = createClientLogger("anonymous-device-service");

function normalizeUuid(value: string): string | null {
  const normalized = value.trim().toLowerCase();
  return UUID_PATTERN.test(normalized) ? normalized : null;
}

function getStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function readStoredDeviceId(): string | null {
  const storage = getStorage();
  if (!storage) {
    return null;
  }

  return normalizeUuid(storage.getItem(STORAGE_KEY) ?? "");
}

function persistDeviceId(deviceId: string): void {
  const storage = getStorage();
  if (!storage) {
    return;
  }

  storage.setItem(STORAGE_KEY, deviceId);
}

function generateDeviceId(): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === "function") {
    return cryptoApi.randomUUID();
  }

  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
    const random = Math.floor(Math.random() * 16);
    const value = char === "x" ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}

export async function getAnonymousDeviceId(): Promise<string> {
  if (cachedDeviceId) {
    logger.debug("device-id.cache-hit", {
      deviceIdPreview: `${cachedDeviceId.slice(0, 8)}...${cachedDeviceId.slice(-4)}`,
    });
    return cachedDeviceId;
  }

  const storedDeviceId = readStoredDeviceId();
  if (storedDeviceId) {
    cachedDeviceId = storedDeviceId;
    logger.info("device-id.storage-hit", {
      deviceIdPreview: `${storedDeviceId.slice(0, 8)}...${storedDeviceId.slice(-4)}`,
    });
    return storedDeviceId;
  }

  const generatedDeviceId = normalizeUuid(generateDeviceId());
  if (!generatedDeviceId) {
    throw new Error("Failed to generate a valid anonymous device identifier.");
  }

  persistDeviceId(generatedDeviceId);
  cachedDeviceId = generatedDeviceId;
  logger.info("device-id.generated", {
    deviceIdPreview: `${generatedDeviceId.slice(0, 8)}...${generatedDeviceId.slice(-4)}`,
  });
  return generatedDeviceId;
}

export async function buildAnonymousDeviceHeader(): Promise<Record<string, string>> {
  const deviceId = await getAnonymousDeviceId();
  return {
    [ANONYMOUS_DEVICE_ID_HEADER]: deviceId,
    [LEGACY_ANONYMOUS_DEVICE_ID_HEADER]: deviceId,
  };
}
