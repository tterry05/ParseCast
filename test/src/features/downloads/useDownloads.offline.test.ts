import { act, renderHook } from "@testing-library/react-native";

import { useDownloads } from "@/src/features/downloads/hooks/useDownloads";
import { downloadService } from "@/src/services/downloads";
import { useUserStore } from "@/src/store";
import type { AppStore } from "@/src/store/store.types";
import type { DownloadedEpisode, Episode } from "@/src/types";

jest.mock("@/src/services/downloads", () => ({
  downloadService: {
    listDownloads: jest.fn(),
    getStorageQuota: jest.fn(),
    downloadEpisode: jest.fn(),
    removeDownload: jest.fn(),
    markAccessed: jest.fn(),
  },
}));

jest.mock("@/src/store", () => ({
  useUserStore: jest.fn(),
}));

const mockUseUserStore = useUserStore as jest.MockedFunction<typeof useUserStore>;
const mockListDownloads = downloadService.listDownloads as jest.MockedFunction<typeof downloadService.listDownloads>;
const mockGetStorageQuota = downloadService.getStorageQuota as jest.MockedFunction<typeof downloadService.getStorageQuota>;

const downloadedFixture = {
  userId: "user-1",
  episodeId: "episode-1",
  title: "Offline episode",
  subreddit: "reactnative",
  localFileUri: "file:///offline/episode-1.mp3",
  fileSizeBytes: 4096,
  downloadedAt: "2026-01-01T00:00:00.000Z",
} as unknown as DownloadedEpisode;

const episodeFixture: Episode = {
  id: "episode-1",
  redditUrl: "https://www.reddit.com/r/reactnative/comments/abc123/example_post/",
  redditUrlHash: "hash-episode-1",
  subreddit: "reactnative",
  title: "Offline episode",
  sourcePostId: "abc123",
  sourceAuthor: "author-1",
  audioUrl: "https://cdn.example.com/episode-1.mp3",
  audioMimeType: "audio/mpeg",
  durationSeconds: 120,
  voiceId: "Puck",
  generationMode: "narration",
  podcastHostVoiceId: null,
  podcastGuestVoiceId: null,
  generationModel: "model",
  generationPromptVersion: "v1",
  createdAt: "2026-01-01T00:00:00.000Z",
};

function mockUserState(overrides?: Partial<Pick<AppStore, "userId" | "isAnonymous">>): void {
  const state = {
    userId: "user-1",
    isAnonymous: false,
    ...overrides,
  } as Pick<AppStore, "userId" | "isAnonymous">;

  mockUseUserStore.mockImplementation(
    ((selector: (store: AppStore) => unknown) => selector(state as unknown as AppStore)) as typeof useUserStore
  );
}

describe("useDownloads offline behavior", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUserState();
    mockListDownloads.mockResolvedValue([downloadedFixture]);
    mockGetStorageQuota.mockResolvedValue({} as never);
  });

  it("keeps downloaded episodes available when quota refresh fails", async () => {
    mockGetStorageQuota.mockRejectedValue(new Error("offline"));

    const { result } = renderHook(() => useDownloads());

    await act(async () => {
      await result.current.refresh();
    });

    expect(result.current.downloads).toHaveLength(1);
    expect(result.current.downloads[0]?.episodeId).toBe("episode-1");
    expect(result.current.quota).toBeNull();
    expect(result.current.errorMessage).toBeNull();
  });

  it("surfaces download listing failures", async () => {
    mockListDownloads.mockRejectedValue(new Error("unable to read local downloads"));

    const { result } = renderHook(() => useDownloads());

    await act(async () => {
      await result.current.refresh();
    });

    expect(result.current.downloads).toEqual([]);
    expect(result.current.errorMessage).toContain("unable to read local downloads");
  });

  it("resolves playback URLs to local files when downloaded metadata is present", async () => {
    mockGetStorageQuota.mockRejectedValue(new Error("offline"));

    const { result } = renderHook(() => useDownloads());

    await act(async () => {
      await result.current.refresh();
    });

    const playbackEpisode = result.current.resolvePlaybackEpisode(episodeFixture);
    expect(playbackEpisode.audioUrl).toBe("file:///offline/episode-1.mp3");
  });
});
