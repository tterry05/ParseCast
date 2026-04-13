import type { Episode } from "@/src/types/episode";
import { createClientLogger } from "@/src/utils/client-logger";

const logger = createClientLogger("preload-next-episode");
const PRELOAD_BYTE_RANGE_HEADER = "bytes=0-65535";

interface PreloadNextEpisodeParams {
  currentEpisodeId: string;
  nextEpisode: Episode | null;
  isPlaying: boolean;
}

const preloadState = {
  inFlightEpisodeId: null as string | null,
  preloadedEpisodeIds: new Set<string>(),
};

function isRemoteAudioUrl(url: string): boolean {
  return url.startsWith("https://") || url.startsWith("http://");
}

/**
 * Warm up the next queued remote episode with a lightweight byte-range request.
 * This avoids restarting current playback and skips duplicate preloads.
 */
export async function preloadNextEpisodeAudio({
  currentEpisodeId,
  nextEpisode,
  isPlaying,
}: PreloadNextEpisodeParams): Promise<void> {
  if (!isPlaying || !nextEpisode) {
    return;
  }

  const { id: nextEpisodeId, audioUrl } = nextEpisode;
  if (!isRemoteAudioUrl(audioUrl)) {
    return;
  }

  if (
    preloadState.inFlightEpisodeId === nextEpisodeId ||
    preloadState.preloadedEpisodeIds.has(nextEpisodeId)
  ) {
    return;
  }

  preloadState.inFlightEpisodeId = nextEpisodeId;
  logger.debug("preload.next-episode.start", {
    currentEpisodeId,
    nextEpisodeId,
  });

  try {
    const response = await fetch(audioUrl, {
      method: "GET",
      headers: {
        Range: PRELOAD_BYTE_RANGE_HEADER,
      },
    });

    if (response.ok) {
      preloadState.preloadedEpisodeIds.add(nextEpisodeId);
      logger.info("preload.next-episode.complete", {
        nextEpisodeId,
        status: response.status,
      });
      return;
    }

    logger.debug("preload.next-episode.non-ok", {
      nextEpisodeId,
      status: response.status,
    });
  } catch (error) {
    logger.debug("preload.next-episode.failed", {
      nextEpisodeId,
      error: error instanceof Error ? error.message : "Unknown preload error",
    });
  } finally {
    if (preloadState.inFlightEpisodeId === nextEpisodeId) {
      preloadState.inFlightEpisodeId = null;
    }
  }
}

export function resetPreloadState(): void {
  preloadState.inFlightEpisodeId = null;
  preloadState.preloadedEpisodeIds.clear();
}
