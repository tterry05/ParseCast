import * as Crypto from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";

import { createClientLogger } from "@/src/utils/client-logger";

export const ANONYMOUS_DEVICE_ID_HEADER = "x-parsecast-anonymous-device-id";
export const LEGACY_ANONYMOUS_DEVICE_ID_HEADER = "x-postcast-anonymous-device-id";

const DEVICE_ID_DIRECTORY = "parsecast";
const DEVICE_ID_FILENAME = "anonymous-device-id.txt";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const deviceDirectory = new Directory(Paths.document, DEVICE_ID_DIRECTORY);
const deviceIdFile = new File(deviceDirectory, DEVICE_ID_FILENAME);

let cachedDeviceId: string | null = null;
const logger = createClientLogger("anonymous-device-service");

function normalizeUuid(value: string): string | null {
  const normalized = value.trim().toLowerCase();
  return UUID_PATTERN.test(normalized) ? normalized : null;
}

function toDeviceIdPreview(deviceId: string): string {
  if (deviceId.length <= 12) {
    return deviceId;
  }

  return `${deviceId.slice(0, 8)}...${deviceId.slice(-4)}`;
}

function ensureDeviceDirectory(): void {
  if (!deviceDirectory.exists) {
    deviceDirectory.create({
      intermediates: true,
      idempotent: true,
    });
  }
}

function persistDeviceId(deviceId: string): void {
  ensureDeviceDirectory();
  deviceIdFile.create({
    intermediates: true,
    overwrite: true,
  });
  deviceIdFile.write(deviceId);
}

export async function getAnonymousDeviceId(): Promise<string> {
  if (cachedDeviceId) {
    logger.debug("device-id.cache-hit", {
      deviceIdPreview: toDeviceIdPreview(cachedDeviceId),
    });
    return cachedDeviceId;
  }

  if (deviceIdFile.exists) {
    const existingValue = await deviceIdFile.text();
    const normalizedExistingValue = normalizeUuid(existingValue);
    if (normalizedExistingValue) {
      cachedDeviceId = normalizedExistingValue;
      logger.info("device-id.file-hit", {
        deviceIdPreview: toDeviceIdPreview(normalizedExistingValue),
      });
      return normalizedExistingValue;
    }

    logger.warn("device-id.file-invalid", {
      persistedLength: existingValue.length,
      persistedPreview: existingValue.trim().slice(0, 32),
    });
  }

  const generatedDeviceId = normalizeUuid(Crypto.randomUUID());
  if (!generatedDeviceId) {
    logger.error("device-id.generate-invalid", new Error("randomUUID produced an invalid identifier."));
    throw new Error("Failed to generate a valid anonymous device identifier.");
  }

  persistDeviceId(generatedDeviceId);
  cachedDeviceId = generatedDeviceId;
  logger.info("device-id.generated", {
    deviceIdPreview: toDeviceIdPreview(generatedDeviceId),
  });
  return generatedDeviceId;
}

export async function buildAnonymousDeviceHeader(): Promise<Record<string, string>> {
  const deviceId = await getAnonymousDeviceId();
  logger.debug("device-header.built", {
    deviceIdPreview: toDeviceIdPreview(deviceId),
  });
  return {
    [ANONYMOUS_DEVICE_ID_HEADER]: deviceId,
    [LEGACY_ANONYMOUS_DEVICE_ID_HEADER]: deviceId,
  };
}
