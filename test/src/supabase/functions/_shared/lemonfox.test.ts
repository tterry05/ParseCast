import path from "node:path";

interface LoggerLike {
  debug: (event: string, data?: Record<string, unknown>) => void;
  info: (event: string, data?: Record<string, unknown>) => void;
  warn: (event: string, data?: Record<string, unknown>) => void;
  error: (event: string, data?: Record<string, unknown>) => void;
}

interface LemonfoxApiErrorLike extends Error {
  statusCode: number;
  responsePreview: string | null;
  diagnosticHeaders: Record<string, string>;
}

interface LemonfoxModule {
  callLemonfoxAudio: (params: {
    apiKey: string;
    text: string;
    voiceId: string;
    logger: LoggerLike;
    fetchImpl?: typeof fetch;
  }) => Promise<{ mimeType: string; bytes: Uint8Array }>;
  resolveLemonfoxVoiceId: (voiceId: string | null | undefined) => string;
  validateLemonfoxVoiceId: (voiceId: string | null | undefined) => boolean;
  getDefaultLemonfoxVoice: () => string;
  getSecondaryLemonfoxVoice: () => string;
  getTertiaryLemonfoxVoice: () => string;
  getLemonfoxVoiceIds: () => readonly string[];
}

function loadLemonfoxModule(): LemonfoxModule {
  const modulePath = path.resolve(__dirname, "../../../../../supabase/functions/_shared/lemonfox.ts");
  return require(modulePath) as LemonfoxModule;
}

const {
  callLemonfoxAudio,
  resolveLemonfoxVoiceId,
  validateLemonfoxVoiceId,
  getDefaultLemonfoxVoice,
  getSecondaryLemonfoxVoice,
  getTertiaryLemonfoxVoice,
  getLemonfoxVoiceIds,
} = loadLemonfoxModule();

function createLogger(): LoggerLike {
  return {
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  };
}

describe("supabase/functions/_shared/lemonfox", () => {
  it("exposes supported narration voices with expected defaults", () => {
    expect(getLemonfoxVoiceIds()).toEqual(["Heart", "Aoede", "Nova", "River", "Echo", "Liam", "Adam"]);
    expect(getDefaultLemonfoxVoice()).toBe("Heart");
    expect(getSecondaryLemonfoxVoice()).toBe("Echo");
    expect(getTertiaryLemonfoxVoice()).toBe("Adam");
    expect(validateLemonfoxVoiceId("Heart")).toBe(true);
    expect(validateLemonfoxVoiceId("NotARealVoice")).toBe(false);
    expect(resolveLemonfoxVoiceId("NotARealVoice")).toBe("Heart");
  });

  it("calls the Lemonfox speech endpoint and returns binary audio bytes", async () => {
    const logger = createLogger();
    const fetchSpy = jest.fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>(async () => {
      return new Response(Uint8Array.from([1, 2, 3, 4]), {
        status: 200,
        headers: { "content-type": "audio/mpeg" },
      });
    });

    const audio = await callLemonfoxAudio({
      apiKey: "test-key",
      text: "A short narration",
      voiceId: "Heart",
      logger,
      fetchImpl: fetchSpy,
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [requestUrl, requestInit] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect(requestUrl).toBe("https://api.lemonfox.ai/v1/audio/speech");
    expect(requestInit.method).toBe("POST");
    expect(requestInit.headers).toMatchObject({
      Authorization: "Bearer test-key",
      "Content-Type": "application/json",
    });
    expect(JSON.parse(String(requestInit.body))).toEqual({
      input: "A short narration",
      voice: "heart",
      response_format: "mp3",
    });
    expect(audio.mimeType).toBe("audio/mpeg");
    expect(Array.from(audio.bytes)).toEqual([1, 2, 3, 4]);
  });

  it("surfaces non-2xx responses as LemonfoxApiError with diagnostics", async () => {
    const logger = createLogger();
    const fetchSpy = jest.fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>(async () => {
      return new Response(JSON.stringify({ error: { message: "too many requests" } }), {
        status: 429,
        statusText: "Too Many Requests",
        headers: {
          "content-type": "application/json",
          "retry-after": "9",
          "x-request-id": "req_abc123",
        },
      });
    });

    let caught: LemonfoxApiErrorLike | null = null;
    try {
      await callLemonfoxAudio({
        apiKey: "test-key",
        text: "A short narration",
        voiceId: "Heart",
        logger,
        fetchImpl: fetchSpy,
      });
    } catch (error) {
      caught = error as LemonfoxApiErrorLike;
    }

    expect(caught).not.toBeNull();
    expect(caught?.name).toBe("LemonfoxApiError");
    expect(caught?.statusCode).toBe(429);
    expect(caught?.diagnosticHeaders).toMatchObject({
      "retry-after": "9",
      "x-request-id": "req_abc123",
    });
    expect(caught?.responsePreview).toContain("too many requests");
  });
});
