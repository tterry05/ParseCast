import { act, renderHook } from "@testing-library/react-native";

import { audioService } from "@/src/services";
import { useAudioStore } from "@/src/store";
import type { AppStore } from "@/src/store/store.types";
import type { GenerateAudioRequest } from "@/src/types";

jest.mock("@/src/services", () => ({
  audioService: {
    submitGenerationJob: jest.fn(),
  },
}));

jest.mock("@/src/store", () => ({
  useAudioStore: jest.fn(),
}));

jest.mock("@/src/utils/client-logger", () => ({
  createClientLogger: () => ({
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  }),
}));

const mockSubmitGenerationJob = audioService.submitGenerationJob as jest.MockedFunction<typeof audioService.submitGenerationJob>;
const mockUseAudioStore = useAudioStore as jest.MockedFunction<typeof useAudioStore>;

const setStatus = jest.fn();
const setAudioError = jest.fn();

const baseRequest: GenerateAudioRequest = {
  redditUrl: "https://www.reddit.com/comments/abc123/",
  voiceId: "Puck",
  mode: "narration",
  requestId: "req-1",
};

function mockStoreState(): void {
  const state = {
    setStatus,
    setAudioError,
  };
  mockUseAudioStore.mockImplementation(
    ((selector: (value: AppStore) => unknown) => selector(state as unknown as AppStore)) as typeof useAudioStore
  );
}

function renderGenerateHook() {
  const hookModule = require("@/src/features/generation/hooks/useGenerateAudio") as {
    useGenerateAudio: () => {
      generate: (request: GenerateAudioRequest) => Promise<{ outcome: string }>;
      statusMessage: string;
    };
  };
  return renderHook(() => hookModule.useGenerateAudio());
}

describe("useGenerateAudio", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockStoreState();
  });

  it("returns queued outcome when generation job is accepted", async () => {
    mockSubmitGenerationJob.mockResolvedValue({
      data: {
        requestId: "req-1",
        accepted: true,
        outcome: "queued",
        job: {
          id: "job-1",
          status: "pending",
          generationMode: "narration",
          requestedVoiceId: "Puck",
          podcastHostVoiceId: null,
          podcastGuestVoiceId: null,
          createdAt: "2026-04-01T00:00:00.000Z",
        },
      },
      error: null,
    });

    const { result } = renderGenerateHook();
    let response!: { outcome: string };
    await act(async () => {
      response = await result.current.generate(baseRequest);
    });

    expect(response.outcome).toBe("queued");
    expect(setStatus).toHaveBeenCalledWith("idle");
  });

  it("returns cache_reused outcome without setting an error", async () => {
    mockSubmitGenerationJob.mockResolvedValue({
      data: {
        requestId: "req-1",
        accepted: false,
        outcome: "cache_reused",
        resolvedReddit: {
          canonicalUrl: "https://www.reddit.com/comments/abc123/",
          redditUrlHash: "hash-abc123",
        },
        episode: {
          id: "episode-1",
          canonicalUrl: "https://www.reddit.com/comments/abc123/",
          redditUrlHash: "hash-abc123",
          title: "Example title",
          subreddit: "r/reactnative",
          sourcePostId: "abc123",
          sourceAuthor: "author",
          audioUrl: "https://cdn.example.com/audio.mp3",
          audioMimeType: "audio/mpeg",
          durationSeconds: 120,
          voiceId: "Puck",
          generationMode: "narration",
          podcastHostVoiceId: null,
          podcastGuestVoiceId: null,
          generationModel: "model",
          generationPromptVersion: "v2",
          createdAt: "2026-04-01T00:00:00.000Z",
        },
        detail: "Cached episode reused for this voice. Credit refunded. Episode saved to your library.",
        cacheHit: {
          detail: "Cached episode reused for this voice. Credit refunded. Episode saved to your library.",
          refund: {
            attempted: true,
            refunded: true,
            reason: "refunded",
            message: "Credit refunded.",
          },
          libraryAdd: {
            attempted: true,
            addedToLibrary: true,
            reason: "saved",
            message: "Episode saved to your library.",
          },
        },
      },
      error: null,
    });

    const { result } = renderGenerateHook();
    let response!: { outcome: string };
    await act(async () => {
      response = await result.current.generate(baseRequest);
    });

    expect(response.outcome).toBe("cache_reused");
    expect(setStatus).toHaveBeenCalledWith("idle");
    expect(setAudioError).toHaveBeenCalledWith(null);
    expect(result.current.statusMessage).toBe("Cached episode reused for this voice. Credit refunded. Episode saved to your library.");
  });

  it("returns voice-variant confirmation outcome without failing the request", async () => {
    mockSubmitGenerationJob.mockResolvedValue({
      data: {
        requestId: "req-1",
        accepted: false,
        outcome: "voice_variant_confirmation_required",
        resolvedReddit: {
          canonicalUrl: "https://www.reddit.com/comments/abc123/",
          redditUrlHash: "hash-abc123",
        },
        requestedVoiceId: "Kore",
        existingVoices: ["Puck"],
        existingEpisode: {
          id: "episode-1",
          canonicalUrl: "https://www.reddit.com/comments/abc123/",
          redditUrlHash: "hash-abc123",
          title: "Example title",
          subreddit: "r/reactnative",
          sourcePostId: "abc123",
          sourceAuthor: "author",
          audioUrl: "https://cdn.example.com/audio.mp3",
          audioMimeType: "audio/mpeg",
          durationSeconds: 120,
          voiceId: "Puck",
          generationMode: "narration",
          podcastHostVoiceId: null,
          podcastGuestVoiceId: null,
          generationModel: "model",
          generationPromptVersion: "v2",
          createdAt: "2026-04-01T00:00:00.000Z",
        },
        detail: "Confirm new voice variant.",
      },
      error: null,
    });

    const { result } = renderGenerateHook();
    let response!: { outcome: string };
    await act(async () => {
      response = await result.current.generate({
        ...baseRequest,
        voiceId: "Kore",
      });
    });

    expect(response.outcome).toBe("voice_variant_confirmation_required");
    expect(setStatus).toHaveBeenCalledWith("idle");
    expect(setAudioError).toHaveBeenCalledWith(null);
  });
});
