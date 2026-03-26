import process from "node:process";

import { createClient } from "@supabase/supabase-js";

type AdminRole = "admin" | "owner";

interface CliArgs {
  userId: string;
  role: AdminRole;
  forceTransferOwner: boolean;
  grantRequestId: string;
}

function parseArgs(argv: string[]): CliArgs {
  const args = new Map<string, string | boolean>();
  for (let i = 2; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith("--")) {
      continue;
    }
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith("--")) {
      args.set(key, true);
      continue;
    }
    args.set(key, next);
    i += 1;
  }

  let userId = String(args.get("user-id") ?? "").trim();
  let roleRaw = String(args.get("role") ?? "").trim();
  const forceTransferOwner = Boolean(args.get("force-transfer-owner"));
  const grantRequestId = String(args.get("grant-request-id") ?? "").trim() || crypto.randomUUID();

  // Backward compatibility: allow positional args as fallback
  // Usage: npm run grant-admin -- <user-id> <role>
  if (!userId && argv.length > 2) {
    userId = argv[2];
  }
  if (!roleRaw && argv.length > 3) {
    roleRaw = argv[3];
  }

  if (!userId) {
    throw new Error("Missing required argument: --user-id <uuid> or positional userId");
  }
  if (roleRaw !== "admin" && roleRaw !== "owner") {
    throw new Error("Missing or invalid --role. Allowed values: admin, owner (or positional role)");
  }

  return {
    userId,
    role: roleRaw,
    forceTransferOwner,
    grantRequestId,
  };
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value || value.trim().length === 0) {
    throw new Error(`Missing environment variable: ${name}`);
  }
  return value.trim();
}

function requireServiceRoleKey(): string {
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SERVICE_ROLE_KEY;
  if (!serviceRoleKey || serviceRoleKey.trim().length === 0) {
    throw new Error(
      "Missing service role key. Set SUPABASE_SERVICE_ROLE_KEY or SERVICE_ROLE_KEY before running grant-admin."
    );
  }
  return serviceRoleKey.trim();
}

async function main(): Promise<void> {
  if (process.env.ALLOW_OWNER_BOOTSTRAP !== "true") {
    throw new Error(
      "Refusing to run without ALLOW_OWNER_BOOTSTRAP=true. This guard prevents accidental privileged grants."
    );
  }

  const { userId, role, forceTransferOwner, grantRequestId } = parseArgs(process.argv);
  const supabaseUrl = requireEnv("EXPO_PUBLIC_SUPABASE_URL");
  const serviceRoleKey = requireServiceRoleKey();

  const supabase = createClient(supabaseUrl, serviceRoleKey);

  const { data: targetProfile, error: targetProfileError } = await supabase
    .from("profiles")
    .select("id, role")
    .eq("id", userId)
    .limit(1)
    .maybeSingle<{ id: string; role: "user" | "admin" | "owner" }>();

  if (targetProfileError) {
    throw new Error(`Failed to query target profile: ${targetProfileError.message}`);
  }

  if (!targetProfile) {
    throw new Error(`Profile not found for user ${userId}. Ensure the user has signed in once.`);
  }

  if (role === "owner") {
    const { data: existingOwner, error: ownerError } = await supabase
      .from("profiles")
      .select("id")
      .eq("role", "owner")
      .neq("id", userId)
      .limit(1)
      .maybeSingle<{ id: string }>();

    if (ownerError) {
      throw new Error(`Failed to validate existing owner: ${ownerError.message}`);
    }

    if (existingOwner && !forceTransferOwner) {
      throw new Error(
        "An owner already exists. Re-run with --force-transfer-owner to demote existing owner and continue."
      );
    }

    if (existingOwner && forceTransferOwner) {
      const { error: demoteError } = await supabase
        .from("profiles")
        .update({ role: "admin" })
        .eq("id", existingOwner.id);

      if (demoteError) {
        throw new Error(`Failed to demote existing owner: ${demoteError.message}`);
      }

      const { error: deactivateOwnerAllowlistError } = await supabase
        .from("admin_allowlist")
        .update({ is_active: false })
        .eq("role", "owner")
        .eq("is_active", true);

      if (deactivateOwnerAllowlistError) {
        throw new Error(`Failed to deactivate existing owner allowlist entry: ${deactivateOwnerAllowlistError.message}`);
      }
    }
  }

  const { error: updateProfileError } = await supabase
    .from("profiles")
    .update({ role })
    .eq("id", userId);

  if (updateProfileError) {
    throw new Error(`Failed to update profile role: ${updateProfileError.message}`);
  }

  const { error: upsertAllowlistError } = await supabase
    .from("admin_allowlist")
    .upsert(
      {
        user_id: userId,
        role,
        is_active: true,
      },
      {
        onConflict: "user_id",
      }
    );

  if (upsertAllowlistError) {
    throw new Error(`Failed to upsert admin allowlist: ${upsertAllowlistError.message}`);
  }

  const { error: auditError } = await supabase.from("admin_audit_log").insert({
    actor_user_id: userId,
    action: "owner-bootstrap-grant",
    target: userId,
    details: {
      grantedRole: role,
      forceTransferOwner,
      grantRequestId,
      executedAt: new Date().toISOString(),
    },
  });

  if (auditError) {
    throw new Error(`Failed to write admin audit log: ${auditError.message}`);
  }

  process.stdout.write(`Granted ${role} role to ${userId} (grantRequestId=${grantRequestId})\n`);
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : "Unknown failure"}\n`);
  process.exit(1);
});
