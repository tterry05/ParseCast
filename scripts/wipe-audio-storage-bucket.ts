import { Buffer } from "node:buffer";
import { basename } from "node:path";
import process from "node:process";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "../src/types/supabase.generated";

type DbClient = SupabaseClient<Database>;

const DEFAULT_STORAGE_BUCKET = "audio_cache";
const DEFAULT_AUDIO_PREFIX = "hot";
const DEFAULT_AUDIO_PREFIXES = [DEFAULT_AUDIO_PREFIX];
const AUDIO_FILE_EXTENSIONS = [".mp3", ".wav", ".ogg"];
const APP_CONTROL_CONFIG_TABLE = "app_control_config";
const APP_CONTROL_CONFIG_ROW_ID = 1;
const EPISODES_TABLE = "episodes";
const STORAGE_LIST_PAGE_SIZE = 1000;
const DELETE_BATCH_SIZE = 100;

interface ScriptArgs {
  dryRun: boolean;
  confirm: boolean;
  help: boolean;
  bucketOverride: string | null;
  prefixOverrides: string[];
}

interface ResolvedBucket {
  bucket: string;
  source: "flag" | "env" | "app_control_config" | "default";
}

export interface StorageListEntry {
  name: string;
  id?: string | null;
}

interface DeletionCandidateInput {
  episodePaths: string[];
  listedObjectPaths: string[];
  targetPrefixes: string[];
}

function requireSupabaseUrl(): string {
  const value =
    process.env.EXPO_PUBLIC_SUPABASE_URL ??
    process.env.SUPABASE_URL ??
    process.env.SUPABASE_PROJECT_URL;
  if (!value || value.trim().length === 0) {
    throw new Error(
      "Missing Supabase URL. Set EXPO_PUBLIC_SUPABASE_URL, SUPABASE_URL, or SUPABASE_PROJECT_URL."
    );
  }
  return value.trim();
}

function requireServiceRoleKey(): string {
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SERVICE_ROLE_KEY;
  if (!serviceRoleKey || serviceRoleKey.trim().length === 0) {
    throw new Error("Missing service role key. Set SUPABASE_SERVICE_ROLE_KEY or SERVICE_ROLE_KEY.");
  }
  return serviceRoleKey.trim();
}

function normalizeBucketName(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function normalizeStoragePath(value: string): string {
  return value.trim().replace(/^\/+|\/+$/g, "");
}

function parseCsvList(value: string): string[] {
  return value
    .split(",")
    .map((token) => normalizeStoragePath(token))
    .filter((token) => token.length > 0);
}

function uniqueSorted(values: string[]): string[] {
  return Array.from(
    new Set(
      values
        .map((value) => normalizeStoragePath(value))
        .filter((value) => value.length > 0)
    )
  ).sort((left, right) => left.localeCompare(right));
}

export function parseArgs(argv: string[]): ScriptArgs {
  const parsed: ScriptArgs = {
    dryRun: false,
    confirm: false,
    help: false,
    bucketOverride: null,
    prefixOverrides: [],
  };

  for (let index = 2; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token) {
      continue;
    }
    if (token === "--dry-run") {
      parsed.dryRun = true;
      continue;
    }
    if (token === "--confirm") {
      parsed.confirm = true;
      continue;
    }
    if (token === "--help" || token === "-h") {
      parsed.help = true;
      continue;
    }
    if (token.startsWith("--bucket=")) {
      parsed.bucketOverride = normalizeBucketName(token.slice("--bucket=".length)) ?? null;
      continue;
    }
    if (token === "--bucket") {
      const nextToken = argv[index + 1];
      if (!nextToken || nextToken.startsWith("-")) {
        throw new Error("Missing value for --bucket.");
      }
      parsed.bucketOverride = normalizeBucketName(nextToken) ?? null;
      index += 1;
      continue;
    }
    if (token.startsWith("--prefix=")) {
      parsed.prefixOverrides.push(...parseCsvList(token.slice("--prefix=".length)));
      continue;
    }
    if (token === "--prefix") {
      const nextToken = argv[index + 1];
      if (!nextToken || nextToken.startsWith("-")) {
        throw new Error("Missing value for --prefix.");
      }
      parsed.prefixOverrides.push(...parseCsvList(nextToken));
      index += 1;
      continue;
    }
    throw new Error(`Unknown argument: ${token}`);
  }

  parsed.prefixOverrides = uniqueSorted(parsed.prefixOverrides);
  return parsed;
}

export function resolveConfiguredPrefixes(prefixOverrides: string[], envPrefixesRaw = process.env.AUDIO_WIPE_PREFIXES ?? ""): string[] {
  const fromArgs = uniqueSorted(prefixOverrides);
  if (fromArgs.length > 0) {
    return fromArgs;
  }

  const fromEnv = uniqueSorted(parseCsvList(envPrefixesRaw));
  if (fromEnv.length > 0) {
    return fromEnv;
  }

  return [...DEFAULT_AUDIO_PREFIXES];
}

function isPathWithinPrefix(path: string, prefix: string): boolean {
  const normalizedPath = normalizeStoragePath(path);
  const normalizedPrefix = normalizeStoragePath(prefix);
  if (!normalizedPath || !normalizedPrefix) {
    return false;
  }
  return normalizedPath === normalizedPrefix || normalizedPath.startsWith(`${normalizedPrefix}/`);
}

function isPathWithinAnyPrefix(path: string, prefixes: string[]): boolean {
  return prefixes.some((prefix) => isPathWithinPrefix(path, prefix));
}

export function isAudioObjectPath(path: string): boolean {
  const normalized = normalizeStoragePath(path).toLowerCase();
  return AUDIO_FILE_EXTENSIONS.some((extension) => normalized.endsWith(extension));
}

export function inferAudioPrefixesFromEpisodePaths(paths: string[]): string[] {
  const inferredPrefixes = new Set<string>();
  for (const path of paths) {
    const normalized = normalizeStoragePath(path);
    if (!normalized) {
      continue;
    }
    const firstSegment = normalized.split("/")[0];
    if (firstSegment && firstSegment.length > 0) {
      inferredPrefixes.add(firstSegment);
    }
  }

  return [...inferredPrefixes].sort((left, right) => left.localeCompare(right));
}

export function collectDeletionCandidates(params: DeletionCandidateInput): string[] {
  const targetPrefixes = uniqueSorted(params.targetPrefixes);
  const candidates = new Set<string>();

  const maybeAdd = (path: string): void => {
    const normalized = normalizeStoragePath(path);
    if (!normalized) {
      return;
    }
    if (!isAudioObjectPath(normalized)) {
      return;
    }
    if (!isPathWithinAnyPrefix(normalized, targetPrefixes)) {
      return;
    }
    candidates.add(normalized);
  };

  for (const path of params.episodePaths) {
    maybeAdd(path);
  }
  for (const path of params.listedObjectPaths) {
    maybeAdd(path);
  }

  return [...candidates].sort((left, right) => left.localeCompare(right));
}

export function isDirectoryEntry(entry: StorageListEntry): boolean {
  return typeof entry.id !== "string" || entry.id.length === 0;
}

async function resolveStorageBucket(supabase: DbClient, bucketOverride: string | null): Promise<ResolvedBucket> {
  const fromFlag = normalizeBucketName(bucketOverride);
  if (fromFlag) {
    return {
      bucket: fromFlag,
      source: "flag",
    };
  }

  const fromEnv = normalizeBucketName(process.env.AUDIO_WIPE_STORAGE_BUCKET);
  if (fromEnv) {
    return {
      bucket: fromEnv,
      source: "env",
    };
  }

  const { data, error } = await supabase
    .from(APP_CONTROL_CONFIG_TABLE)
    .select("storage_bucket")
    .eq("id", APP_CONTROL_CONFIG_ROW_ID)
    .limit(1)
    .maybeSingle<{ storage_bucket: string | null }>();

  if (error) {
    throw new Error(`Failed to read ${APP_CONTROL_CONFIG_TABLE}.storage_bucket: ${error.message}`);
  }

  const configured = normalizeBucketName(data?.storage_bucket);
  if (configured) {
    return {
      bucket: configured,
      source: "app_control_config",
    };
  }

  return {
    bucket: DEFAULT_STORAGE_BUCKET,
    source: "default",
  };
}

async function fetchEpisodeStoragePaths(supabase: DbClient, bucket: string): Promise<string[]> {
  const paths = new Set<string>();
  let rangeStart = 0;

  while (true) {
    const { data, error } = await supabase
      .from(EPISODES_TABLE)
      .select("storage_path")
      .eq("storage_bucket", bucket)
      .not("storage_path", "is", null)
      .order("id", { ascending: true })
      .range(rangeStart, rangeStart + STORAGE_LIST_PAGE_SIZE - 1);

    if (error) {
      throw new Error(`Failed to read ${EPISODES_TABLE}.storage_path values: ${error.message}`);
    }

    const rows = (data ?? []) as Array<{ storage_path: string | null }>;
    for (const row of rows) {
      if (typeof row.storage_path !== "string") {
        continue;
      }
      const normalizedPath = normalizeStoragePath(row.storage_path);
      if (!normalizedPath) {
        continue;
      }
      paths.add(normalizedPath);
    }

    if (rows.length < STORAGE_LIST_PAGE_SIZE) {
      break;
    }

    rangeStart += STORAGE_LIST_PAGE_SIZE;
  }

  return [...paths].sort((left, right) => left.localeCompare(right));
}

export async function listObjectsUnderPrefix(supabase: DbClient, bucket: string, prefix: string): Promise<string[]> {
  const normalizedPrefix = normalizeStoragePath(prefix);
  if (!normalizedPrefix) {
    return [];
  }

  const queue: string[] = [normalizedPrefix];
  const visitedPrefixes = new Set<string>();
  const objectPaths = new Set<string>();

  let queueIndex = 0;
  while (queueIndex < queue.length) {
    const currentPrefix = queue[queueIndex];
    queueIndex += 1;
    if (!currentPrefix || visitedPrefixes.has(currentPrefix)) {
      continue;
    }

    visitedPrefixes.add(currentPrefix);
    let offset = 0;

    while (true) {
      const { data, error } = await supabase.storage.from(bucket).list(currentPrefix, {
        limit: STORAGE_LIST_PAGE_SIZE,
        offset,
        sortBy: { column: "name", order: "asc" },
      });

      if (error) {
        throw new Error(`Failed to list storage objects for prefix '${currentPrefix}': ${error.message}`);
      }

      const entries = (data ?? []) as StorageListEntry[];
      for (const entry of entries) {
        const childPath = normalizeStoragePath(`${currentPrefix}/${entry.name}`);
        if (!childPath) {
          continue;
        }

        if (isDirectoryEntry(entry)) {
          queue.push(childPath);
        } else {
          objectPaths.add(childPath);
        }
      }

      if (entries.length < STORAGE_LIST_PAGE_SIZE) {
        break;
      }

      offset += entries.length;
    }
  }

  return [...objectPaths].sort((left, right) => left.localeCompare(right));
}

async function listObjectsForPrefixes(supabase: DbClient, bucket: string, prefixes: string[]): Promise<string[]> {
  const allPaths = new Set<string>();
  for (const prefix of uniqueSorted(prefixes)) {
    const listed = await listObjectsUnderPrefix(supabase, bucket, prefix);
    for (const path of listed) {
      allPaths.add(path);
    }
  }
  return [...allPaths].sort((left, right) => left.localeCompare(right));
}

function chunkValues<TValue>(values: TValue[], chunkSize: number): TValue[][] {
  if (chunkSize <= 0) {
    throw new Error("chunkSize must be greater than zero.");
  }

  const chunks: TValue[][] = [];
  for (let index = 0; index < values.length; index += chunkSize) {
    chunks.push(values.slice(index, index + chunkSize));
  }
  return chunks;
}

async function removePathsInBatches(supabase: DbClient, bucket: string, paths: string[]): Promise<void> {
  const batches = chunkValues(paths, DELETE_BATCH_SIZE);
  for (let index = 0; index < batches.length; index += 1) {
    const batch = batches[index];
    if (!batch || batch.length === 0) {
      continue;
    }
    process.stdout.write(`[wipe] deleting batch ${index + 1}/${batches.length} (${batch.length} objects)\n`);
    const { error } = await supabase.storage.from(bucket).remove(batch);
    if (error) {
      throw new Error(`Failed to delete storage objects in batch ${index + 1}: ${error.message}`);
    }
  }
}

function formatSample(paths: string[], limit = 10): string {
  if (paths.length === 0) {
    return "(none)";
  }
  return paths.slice(0, limit).map((path) => `- ${path}`).join("\n");
}

function createSilentWavProbePayload(): Uint8Array {
  const buffer = Buffer.alloc(44);
  buffer.write("RIFF", 0, "ascii");
  buffer.writeUInt32LE(36, 4);
  buffer.write("WAVE", 8, "ascii");
  buffer.write("fmt ", 12, "ascii");
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(8_000, 24);
  buffer.writeUInt32LE(16_000, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36, "ascii");
  buffer.writeUInt32LE(0, 40);
  return new Uint8Array(buffer);
}

async function runPostWipeStorageProbe(params: { supabase: DbClient; bucket: string; prefix: string }): Promise<void> {
  const probePrefix = normalizeStoragePath(params.prefix) || DEFAULT_AUDIO_PREFIX;
  const randomSuffix = Math.random().toString(36).slice(2, 10);
  const probePath = `${probePrefix}/_wipe_probe/${Date.now()}-${randomSuffix}.wav`;
  const storage = params.supabase.storage.from(params.bucket);
  const payload = createSilentWavProbePayload();

  const { error: uploadError } = await storage.upload(probePath, payload, {
    contentType: "audio/wav",
    upsert: false,
  });
  if (uploadError) {
    throw new Error(`Post-wipe write probe failed to upload '${probePath}': ${uploadError.message}`);
  }

  let probeFailure: Error | null = null;
  const { data: downloadedProbe, error: downloadError } = await storage.download(probePath);
  if (downloadError) {
    probeFailure = new Error(`Post-wipe write probe failed to download '${probePath}': ${downloadError.message}`);
  } else {
    const downloadedBuffer = await downloadedProbe.arrayBuffer();
    if (downloadedBuffer.byteLength === 0) {
      probeFailure = new Error(`Post-wipe write probe downloaded zero-byte payload for '${probePath}'.`);
    }
  }

  const { error: removeError } = await storage.remove([probePath]);
  if (removeError) {
    const cleanupError = new Error(`Post-wipe probe cleanup failed for '${probePath}': ${removeError.message}`);
    if (probeFailure) {
      throw new Error(`${probeFailure.message} ${cleanupError.message}`);
    }
    throw cleanupError;
  }

  if (probeFailure) {
    throw probeFailure;
  }

  process.stdout.write(`[probe] storage upload/download/cleanup succeeded for ${probePath}\n`);
}

function printHelp(): void {
  process.stdout.write(
    "Usage: tsx scripts/wipe-audio-storage-bucket.ts [--dry-run] [--confirm] [--bucket <name>] [--prefix <path>]\n\n" +
      "Safely removes generated audio objects from the active ParseCast storage bucket.\n\n" +
      "Defaults:\n" +
      `  bucket: app_control_config.storage_bucket (fallback ${DEFAULT_STORAGE_BUCKET})\n` +
      `  prefixes: ${DEFAULT_AUDIO_PREFIXES.join(", ")} (plus prefixes inferred from episodes.storage_path)\n` +
      `  audio extensions: ${AUDIO_FILE_EXTENSIONS.join(", ")}\n\n` +
      "Flags:\n" +
      "  --dry-run        List what would be deleted without mutating storage.\n" +
      "  --confirm        Required to execute deletions.\n" +
      "  --bucket <name>  Override active storage bucket.\n" +
      "  --prefix <path>  Restrict prefix scope (repeatable, supports comma-separated values).\n\n" +
      "Environment variables (Supabase URL, first match wins):\n" +
      "  EXPO_PUBLIC_SUPABASE_URL, SUPABASE_URL, SUPABASE_PROJECT_URL\n"
  );
}

export async function wipeAudioStorageBucket(): Promise<void> {
  const args = parseArgs(process.argv);
  if (args.help) {
    printHelp();
    return;
  }

  const supabaseUrl = requireSupabaseUrl();
  const serviceRoleKey = requireServiceRoleKey();
  const supabase = createClient<Database>(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const resolvedBucket = await resolveStorageBucket(supabase, args.bucketOverride);
  const configuredPrefixes = resolveConfiguredPrefixes(args.prefixOverrides);
  const episodePaths = await fetchEpisodeStoragePaths(supabase, resolvedBucket.bucket);
  const inferredPrefixes = inferAudioPrefixesFromEpisodePaths(episodePaths);
  const targetPrefixes = uniqueSorted([...configuredPrefixes, ...inferredPrefixes]);
  const effectivePrefixes = targetPrefixes.length > 0 ? targetPrefixes : [DEFAULT_AUDIO_PREFIX];
  const listedObjectPaths = await listObjectsForPrefixes(supabase, resolvedBucket.bucket, effectivePrefixes);
  const deletionCandidates = collectDeletionCandidates({
    episodePaths,
    listedObjectPaths,
    targetPrefixes: effectivePrefixes,
  });
  const preWipeNonAudioPaths = listedObjectPaths.filter((path) => !isAudioObjectPath(path));

  const projectHost = (() => {
    try {
      return new URL(supabaseUrl).host;
    } catch {
      return "unknown-host";
    }
  })();

  process.stdout.write(`[inspect] project=${projectHost}\n`);
  process.stdout.write(`[inspect] bucket=${resolvedBucket.bucket} (source=${resolvedBucket.source})\n`);
  process.stdout.write(`[inspect] target-prefixes=${effectivePrefixes.join(", ")}\n`);
  process.stdout.write(`[inspect] episode-storage-paths=${episodePaths.length}\n`);
  process.stdout.write(`[inspect] listed-objects=${listedObjectPaths.length}\n`);
  process.stdout.write(`[inspect] planned-audio-deletions=${deletionCandidates.length}\n`);

  if (args.dryRun) {
    process.stdout.write(`[dry-run] sample deletion candidates:\n${formatSample(deletionCandidates)}\n`);
    return;
  }

  if (!args.confirm) {
    process.stderr.write("Aborting: destructive wipe requires --confirm flag. Re-run with --confirm to proceed.\n");
    process.exit(1);
  }

  if (deletionCandidates.length > 0) {
    process.stdout.write(`[wipe] deleting ${deletionCandidates.length} generated audio objects\n`);
    await removePathsInBatches(supabase, resolvedBucket.bucket, deletionCandidates);
  } else {
    process.stdout.write("[wipe] no generated audio objects matched the configured scope\n");
  }

  const postWipePaths = await listObjectsForPrefixes(supabase, resolvedBucket.bucket, effectivePrefixes);
  const remainingAudioPaths = postWipePaths.filter((path) => isAudioObjectPath(path));
  if (remainingAudioPaths.length > 0) {
    throw new Error(
      `Post-wipe validation failed; audio objects remain under target prefixes:\n${formatSample(remainingAudioPaths)}`
    );
  }

  const postWipePathSet = new Set(postWipePaths);
  const missingNonAudioPaths = preWipeNonAudioPaths.filter((path) => !postWipePathSet.has(path));
  if (missingNonAudioPaths.length > 0) {
    throw new Error(
      `Post-wipe validation failed; non-audio objects were unexpectedly removed:\n${formatSample(missingNonAudioPaths)}`
    );
  }

  await runPostWipeStorageProbe({
    supabase,
    bucket: resolvedBucket.bucket,
    prefix: effectivePrefixes[0] ?? DEFAULT_AUDIO_PREFIX,
  });

  process.stdout.write(
    `[wipe] complete. Removed ${deletionCandidates.length} generated audio objects from bucket '${resolvedBucket.bucket}'.\n`
  );
}

if (basename(process.argv[1] ?? "") === "wipe-audio-storage-bucket.ts") {
  wipeAudioStorageBucket().catch((error) => {
    process.stderr.write(`[wipe-audio-storage-bucket] fatal: ${error instanceof Error ? error.message : "Unknown failure"}\n`);
    process.exit(1);
  });
}
