export const HOT_STORIES_AUTO_REFETCH_COOLDOWN_MS = 30 * 60 * 1000;

function parseTimestampMs(value: string | null): number | null {
  if (!value) {
    return null;
  }

  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function shouldSkipHotStoriesAutoRefetch(lastSuccessfulFetchAt: string | null, nowMs: number): boolean {
  const lastSuccessfulFetchMs = parseTimestampMs(lastSuccessfulFetchAt);
  if (lastSuccessfulFetchMs === null) {
    return false;
  }

  return nowMs - lastSuccessfulFetchMs < HOT_STORIES_AUTO_REFETCH_COOLDOWN_MS;
}
