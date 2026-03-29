type ExpoCryptoMockModule = typeof import("expo-crypto") & {
  __setNextUuid(value: string): void;
  randomUUID: jest.Mock<string, []>;
};

type ExpoFileSystemMockModule = typeof import("expo-file-system") & {
  __seedFile(path: string, content: string): void;
  __getFileContent(path: string): string | null;
};

type AnonymousDeviceServiceModule = {
  ANONYMOUS_DEVICE_ID_HEADER: string;
  LEGACY_ANONYMOUS_DEVICE_ID_HEADER: string;
  getAnonymousDeviceId(): Promise<string>;
  buildAnonymousDeviceHeader(): Promise<Record<string, string>>;
};

const DEVICE_ID_FILE_PATH = "document/parsecast/anonymous-device-id.txt";

function loadAnonymousDeviceModule(): {
  cryptoMock: ExpoCryptoMockModule;
  fileSystemMock: ExpoFileSystemMockModule;
  service: AnonymousDeviceServiceModule;
} {
  jest.resetModules();
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const cryptoMock = require("expo-crypto") as ExpoCryptoMockModule;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const fileSystemMock = require("expo-file-system") as ExpoFileSystemMockModule;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const service = require("@/src/services/anonymous-device.service") as AnonymousDeviceServiceModule;
  return { cryptoMock, fileSystemMock, service };
}

describe("anonymous-device.service", () => {
  it("generates, normalizes, and persists a device id", async () => {
    const { cryptoMock, fileSystemMock, service } = loadAnonymousDeviceModule();
    const rawUuid = "A1B2C3D4-E5F6-4A7B-8C9D-ABCDEF012345";

    cryptoMock.__setNextUuid(rawUuid);
    const firstId = await service.getAnonymousDeviceId();
    const secondId = await service.getAnonymousDeviceId();

    expect(firstId).toBe(rawUuid.toLowerCase());
    expect(secondId).toBe(rawUuid.toLowerCase());
    expect(cryptoMock.randomUUID).toHaveBeenCalledTimes(1);
    expect(fileSystemMock.__getFileContent(DEVICE_ID_FILE_PATH)).toBe(rawUuid.toLowerCase());
  });

  it("reuses a persisted id when it is already valid", async () => {
    const { cryptoMock, fileSystemMock, service } = loadAnonymousDeviceModule();
    const persistedId = "  FFFFFFFF-1111-4AAA-8BBB-1234567890AB  ";

    fileSystemMock.__seedFile(DEVICE_ID_FILE_PATH, persistedId);
    const deviceId = await service.getAnonymousDeviceId();

    expect(deviceId).toBe("ffffffff-1111-4aaa-8bbb-1234567890ab");
    expect(cryptoMock.randomUUID).not.toHaveBeenCalled();
  });

  it("replaces an invalid persisted id with a generated uuid", async () => {
    const { cryptoMock, fileSystemMock, service } = loadAnonymousDeviceModule();
    const generatedId = "12345678-9ABC-4DEF-8ABC-1234567890AB";

    fileSystemMock.__seedFile(DEVICE_ID_FILE_PATH, "invalid-device-id");
    cryptoMock.__setNextUuid(generatedId);

    const deviceId = await service.getAnonymousDeviceId();

    expect(deviceId).toBe(generatedId.toLowerCase());
    expect(fileSystemMock.__getFileContent(DEVICE_ID_FILE_PATH)).toBe(generatedId.toLowerCase());
    expect(cryptoMock.randomUUID).toHaveBeenCalledTimes(1);
  });

  it("throws when randomUUID does not return a valid uuid", async () => {
    const { cryptoMock, service } = loadAnonymousDeviceModule();

    cryptoMock.__setNextUuid("not-a-uuid");

    await expect(service.getAnonymousDeviceId()).rejects.toThrow(
      "Failed to generate a valid anonymous device identifier."
    );
  });

  it("builds request headers from the normalized anonymous device id", async () => {
    const { cryptoMock, service } = loadAnonymousDeviceModule();
    const generatedId = "ABCDEFAB-CDEF-4ABC-8ABC-ABCDEFABCDEF";

    cryptoMock.__setNextUuid(generatedId);
    const header = await service.buildAnonymousDeviceHeader();

    expect(header).toEqual({
      [service.ANONYMOUS_DEVICE_ID_HEADER]: generatedId.toLowerCase(),
      [service.LEGACY_ANONYMOUS_DEVICE_ID_HEADER]: generatedId.toLowerCase(),
    });
  });
});
