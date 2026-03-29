import { jest } from "@jest/globals";

type CryptoDigestAlgorithm = "SHA-256";

interface DigestCall {
  algorithm: CryptoDigestAlgorithm;
  data: string;
}

const digestCalls: DigestCall[] = [];
let nextDigestValue: string | null = null;
let nextUuidValue: string | null = null;

function fallbackDigest(algorithm: CryptoDigestAlgorithm, data: string): string {
  return `${algorithm}:${data}`;
}

export const CryptoDigestAlgorithm = {
  SHA256: "SHA-256",
} as const;

export const digestStringAsync = jest.fn(
  async (algorithm: CryptoDigestAlgorithm, data: string): Promise<string> => {
    digestCalls.push({ algorithm, data });
    if (nextDigestValue !== null) {
      const value = nextDigestValue;
      nextDigestValue = null;
      return value;
    }
    return fallbackDigest(algorithm, data);
  }
);

export const randomUUID = jest.fn((): string => {
  if (nextUuidValue !== null) {
    const value = nextUuidValue;
    nextUuidValue = null;
    return value;
  }
  return "00000000-0000-4000-8000-000000000000";
});

export function __setNextDigestValue(value: string): void {
  nextDigestValue = value;
}

export function __setNextUuid(value: string): void {
  nextUuidValue = value;
}

export function __getDigestCalls(): DigestCall[] {
  return [...digestCalls];
}

export function __resetExpoCryptoMock(): void {
  digestCalls.splice(0, digestCalls.length);
  nextDigestValue = null;
  nextUuidValue = null;
  digestStringAsync.mockClear();
  randomUUID.mockClear();
}
