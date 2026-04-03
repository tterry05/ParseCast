export interface SeedFilterEpisodeRow {
  title: string;
  subreddit: string;
  source_author: string | null;
  generation_model: string;
  generation_prompt_version: string;
  audio_url: string;
  storage_path: string | null;
}

interface SeedFixtureSignals {
  hasSeedTitle: boolean;
  hasSeedSubreddit: boolean;
  hasSeedAuthor: boolean;
  hasSeedModel: boolean;
  hasSeedPromptVersion: boolean;
  hasExampleAudioHost: boolean;
  missingStoragePath: boolean;
}

function normalizeText(value: string | null | undefined): string {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function isSeedFixtureTitle(title: string): boolean {
  return /^seed story \d+$/i.test(title.trim());
}

function hasExampleDotComHost(audioUrl: string): boolean {
  try {
    const hostname = new URL(audioUrl).hostname.trim().toLowerCase();
    return hostname === "example.com" || hostname.endsWith(".example.com");
  } catch {
    return false;
  }
}

function collectSeedSignals(row: SeedFilterEpisodeRow): SeedFixtureSignals {
  const sourceAuthor = normalizeText(row.source_author);
  const generationModel = normalizeText(row.generation_model);
  const promptVersion = normalizeText(row.generation_prompt_version);
  const subreddit = normalizeText(row.subreddit);
  const normalizedSubreddit = subreddit.replace(/^r\//, "");

  return {
    hasSeedTitle: isSeedFixtureTitle(row.title),
    hasSeedSubreddit: normalizedSubreddit === "postcast",
    hasSeedAuthor: sourceAuthor === "seed-author",
    hasSeedModel: generationModel === "seed-model",
    hasSeedPromptVersion: promptVersion === "v1",
    hasExampleAudioHost: hasExampleDotComHost(row.audio_url),
    missingStoragePath: row.storage_path === null,
  };
}

function isSeedFixtureEpisode(row: SeedFilterEpisodeRow): boolean {
  const signals = collectSeedSignals(row);
  const score = [
    signals.hasSeedTitle,
    signals.hasSeedSubreddit,
    signals.hasSeedAuthor,
    signals.hasSeedModel,
    signals.hasSeedPromptVersion,
    signals.hasExampleAudioHost,
    signals.missingStoragePath,
  ].reduce((total, signal) => total + (signal ? 1 : 0), 0);

  return score >= 4;
}

export function filterSeedFixtureEpisodes<Row extends SeedFilterEpisodeRow>(rows: Row[]): Row[] {
  return rows.filter((row) => !isSeedFixtureEpisode(row));
}
