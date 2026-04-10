import { act, renderHook, waitFor } from "@testing-library/react-native";

import { useLibrary } from "@/src/features/library/hooks/useLibrary";
import { audioService, libraryService } from "@/src/services";
import { useUserStore } from "@/src/store";
import type { AppStore } from "@/src/store/store.types";
import type { Episode, GenerationJobListItem } from "@/src/types";

jest.mock("@/src/services", () => ({
  audioService: {
    listGenerationJobs: jest.fn(),
  },
  libraryService: {
    listSavedEpisodes: jest.fn(),
    removeEpisode: jest.fn(),
  },
}));

jest.mock("@/src/store", () => ({
  useUserStore: jest.fn(),
}));

const mockUseUserStore = useUserStore as jest.MockedFunction<typeof useUserStore>;
const mockListSavedEpisodes = libraryService.listSavedEpisodes as jest.MockedFunction<
  typeof libraryService.listSavedEpisodes
>;
const mockRemoveEpisode = libraryService.removeEpisode as jest.MockedFunction<typeof libraryService.removeEpisode>;
const mockListGenerationJobs = audioService.listGenerationJobs as jest.MockedFunction<
  typeof audioService.listGenerationJobs
>;

const episodeFixture: Episode = {
  id: "episode-1",
  redditUrl: "https://www.reddit.com/r/reactnative/comments/abc123/example_post/",
  redditUrlHash: "hash-episode-1",
  subreddit: "reactnative",
  title: "Example post",
  sourcePostId: "abc123",
  sourceAuthor: "author-1",
  audioUrl: "https://cdn.example.com/episode-1.mp3",
  audioMimeType: "audio/mpeg",
  durationSeconds: 120,
  voiceId: "Puck",
  generationMode: "narration",
  podcastHostVoiceId: null,
  podcastGuestVoiceId: null,
  generationModel: "gemini-2.5-flash",
  generationPromptVersion: "v1",
  createdAt: "2026-01-01T00:00:00.000Z",
};

const pendingJobFixture = {
  id: "job-1",
  status: "pending",
  canonicalUrl: "https://www.reddit.com/r/reactnative/comments/abc123/example_post/",
} as unknown as GenerationJobListItem;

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

describe("useLibrary", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUserState();
    mockListSavedEpisodes.mockResolvedValue([episodeFixture]);
    mockRemoveEpisode.mockResolvedValue(undefined);
    mockListGenerationJobs.mockResolvedValue({
      data: {
        jobs: [pendingJobFixture],
      },
      error: null,
    } as never);
  });

  it("loads episodes and pending generation jobs for authenticated users", async () => {
    const { result } = renderHook(() => useLibrary());

    await act(async () => {
      await result.current.refresh();
    });

    await waitFor(() => {
      expect(result.current.episodes).toHaveLength(1);
      expect(result.current.pendingGenerations).toHaveLength(1);
      expect(result.current.errorMessage).toBeNull();
    });

    expect(mockListSavedEpisodes).toHaveBeenCalledWith("user-1");
    expect(mockListGenerationJobs).toHaveBeenCalledWith({
      statuses: ["pending", "in_progress"],
      limit: 20,
    });
  });

  it("removes an episode from local state after delete succeeds", async () => {
    const { result } = renderHook(() => useLibrary());

    await act(async () => {
      await result.current.refresh();
    });

    await waitFor(() => {
      expect(result.current.episodes).toHaveLength(1);
    });

    await act(async () => {
      await result.current.removeEpisode(episodeFixture.id);
    });

    expect(mockRemoveEpisode).toHaveBeenCalledWith("user-1", episodeFixture.id);
    expect(result.current.episodes).toHaveLength(0);
  });

  it("skips remote calls for anonymous users and clears stale state", async () => {
    mockUserState({ userId: null, isAnonymous: true });
    const { result } = renderHook(() => useLibrary());

    await act(async () => {
      await result.current.refresh();
    });

    expect(mockListSavedEpisodes).not.toHaveBeenCalled();
    expect(mockListGenerationJobs).not.toHaveBeenCalled();
    expect(result.current.episodes).toEqual([]);
    expect(result.current.pendingGenerations).toEqual([]);
    expect(result.current.errorMessage).toBeNull();
  });
});
