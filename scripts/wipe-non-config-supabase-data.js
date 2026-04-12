#!/usr/bin/env node
const process = require("node:process");
const { createClient } = require("@supabase/supabase-js");

const REMOTE_CONFIG_TABLE = "app_control_config";
const INSPECT_RPC = "inspect_non_config_application_table_counts";
const WIPE_RPC = "wipe_non_config_application_data";

function parseArgs(argv) {
  const flags = new Set(argv.slice(2));
  return {
    dryRun: flags.has("--dry-run"),
    confirm: flags.has("--confirm"),
    help: flags.has("--help") || flags.has("-h"),
  };
}

function requireEnv(name) {
  const value = process.env[name];
  if (!value || value.trim().length === 0) {
    throw new Error(`Missing environment variable: ${name}`);
  }
  return value.trim();
}

function requireServiceRoleKey() {
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SERVICE_ROLE_KEY;
  if (!serviceRoleKey || serviceRoleKey.trim().length === 0) {
    throw new Error("Missing service role key. Set SUPABASE_SERVICE_ROLE_KEY or SERVICE_ROLE_KEY.");
  }
  return serviceRoleKey.trim();
}

function normalizeCounts(rows) {
  return (rows ?? [])
    .map((row) => ({
      tableName: String(row.table_name),
      rowCount: Number(row.row_count ?? 0),
    }))
    .sort((left, right) => left.tableName.localeCompare(right.tableName));
}

function formatCounts(rows) {
  if (!rows.length) {
    return "(no non-config public tables found)";
  }
  return rows.map((row) => `- ${row.tableName}: ${row.rowCount}`).join("\n");
}

async function requireRemoteConfigRow(supabase) {
  const { data, error } = await supabase
    .from(REMOTE_CONFIG_TABLE)
    .select("id, version, updated_by")
    .eq("id", 1)
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to read ${REMOTE_CONFIG_TABLE}: ${error.message}`);
  }
  if (!data) {
    throw new Error(`Missing required ${REMOTE_CONFIG_TABLE} row id=1.`);
  }

  return {
    id: Number(data.id),
    version: Number(data.version),
    updatedBy: data.updated_by ?? null,
  };
}

async function main() {
  const { dryRun, confirm, help } = parseArgs(process.argv);
  if (help) {
    process.stdout.write(
      "Usage: node scripts/wipe-non-config-supabase-data.js [--dry-run] [--confirm]\n\n" +
        "Safely wipes all non-config public application tables while preserving app_control_config.\n\n" +
        "Flags:\n" +
        "  --dry-run   Inspect table counts and verify config row without mutating any data.\n" +
        "  --confirm   Required to execute the actual wipe. Omitting this flag aborts the wipe.\n"
    );
    return;
  }

  const supabaseUrl = requireEnv("EXPO_PUBLIC_SUPABASE_URL");
  const serviceRoleKey = requireServiceRoleKey();
  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const beforeConfig = await requireRemoteConfigRow(supabase);
  const { data: beforeCountsRaw, error: beforeCountsError } = await supabase.rpc(INSPECT_RPC);
  if (beforeCountsError) {
    throw new Error(`Failed to inspect non-config table counts: ${beforeCountsError.message}`);
  }

  const beforeCounts = normalizeCounts(beforeCountsRaw);
  process.stdout.write("Pre-wipe non-config table counts:\n");
  process.stdout.write(`${formatCounts(beforeCounts)}\n`);

  if (dryRun) {
    process.stdout.write(
      `Dry run complete. ${REMOTE_CONFIG_TABLE} id=${beforeConfig.id} version=${beforeConfig.version} preserved.\n`
    );
    return;
  }

  if (!confirm) {
    process.stderr.write(
      "Aborting: destructive wipe requires --confirm flag. Re-run with --confirm to proceed.\n"
    );
    process.exit(1);
  }

  const { data: afterCountsRaw, error: wipeError } = await supabase.rpc(WIPE_RPC);
  if (wipeError) {
    throw new Error(`Failed to wipe non-config table data: ${wipeError.message}`);
  }

  const afterCounts = normalizeCounts(afterCountsRaw);
  const nonZero = afterCounts.filter((row) => row.rowCount !== 0);
  if (nonZero.length > 0) {
    throw new Error(
      `Post-wipe sanity check failed; expected zero rows in non-config tables. Remaining rows:\n${formatCounts(nonZero)}`
    );
  }

  const afterConfig = await requireRemoteConfigRow(supabase);
  // wipe_non_config_application_data() always nulls updated_by before truncating
  // profiles; keep this check as an explicit regression guard.
  if (afterConfig.updatedBy !== null) {
    throw new Error(
      `Post-wipe sanity check failed; expected ${REMOTE_CONFIG_TABLE}.updated_by to be null to avoid orphaned profile references.`
    );
  }

  process.stdout.write("Post-wipe non-config table counts:\n");
  process.stdout.write(`${formatCounts(afterCounts)}\n`);
  process.stdout.write(
    `Wipe complete. Preserved ${REMOTE_CONFIG_TABLE} id=${afterConfig.id} version=${afterConfig.version}.\n`
  );
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : "Unknown failure"}\n`);
  process.exit(1);
});
