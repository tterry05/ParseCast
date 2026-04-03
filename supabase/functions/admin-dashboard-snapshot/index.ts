import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { requireAdminContext } from "../_shared/auth.ts";
import { initSentry, serveWithSentry } from "../_shared/sentry.ts";
import { handleCors, json, problem } from "../_shared/http.ts";

interface RemoteConfigRow {
  key: string;
  value: unknown;
  description: string | null;
  is_public: boolean;
  version: number;
  updated_at: string;
  effective_at: string;
  changed_by: string | null;
}

interface CurationRunRow {
  id: string;
  status: string;
  trigger_source: string;
  dry_run: boolean;
  started_at: string;
  finished_at: string | null;
  retry_count: number;
  failure_category: string | null;
  diagnostics: unknown;
  created_at: string;
  triggered_by: string | null;
}

interface WeeklyCollectionRow {
  id: string;
  week_start_date: string;
  status: string;
  published_at: string | null;
  publish_mode: string;
  generated_at: string;
  created_at: string;
  updated_at: string;
  source_run_id: string | null;
  created_by: string | null;
}

interface WeeklyCollectionPickRow {
  collection_id: string;
  rank: number;
  episode_id: string | null;
  candidate_id: string | null;
  title: string;
  subreddit: string;
  reason: string;
  created_at: string;
}

interface AdminAuditLogRow {
  id: string;
  actor_user_id: string;
  action: string;
  target: string;
  details: unknown;
  created_at: string;
}

interface AdminLockdownRow {
  id: number;
  is_enabled: boolean;
  reason: string | null;
  updated_at: string;
  updated_by: string | null;
}

initSentry();

serveWithSentry("admin-dashboard-snapshot", async (request) => {
  const corsResponse = handleCors(request);
  if (corsResponse) {
    return corsResponse;
  }

  const requestId = crypto.randomUUID();
  if (request.method !== "GET" && request.method !== "POST") {
    return problem({
      type: "urn:parsecast:problems:method-not-allowed",
      title: "Method Not Allowed",
      status: 405,
      detail: "Use GET or POST for this endpoint.",
      instance: `urn:parsecast:req:${requestId}`,
    }, request);
  }

  const context = await requireAdminContext(request, requestId);
  if (context instanceof Response) {
    return context;
  }

  const [remoteConfigResult, latestRunsResult, latestCollectionsResult, auditLogResult, ownerRoleResult] =
    await Promise.all([
      context.serviceClient
        .from("remote_config")
        .select("key, value, description, is_public, version, updated_at, effective_at, changed_by")
        .order("key", { ascending: true })
        .returns<Array<RemoteConfigRow>>(),
      context.serviceClient
        .from("curation_runs")
        .select(
          "id, status, trigger_source, dry_run, started_at, finished_at, retry_count, failure_category, diagnostics, created_at, triggered_by"
        )
        .order("started_at", { ascending: false })
        .limit(20)
        .returns<Array<CurationRunRow>>(),
      context.serviceClient
        .from("weekly_collections")
        .select(
          "id, week_start_date, status, published_at, publish_mode, generated_at, created_at, updated_at, source_run_id, created_by"
        )
        .order("week_start_date", { ascending: false })
        .limit(8)
        .returns<Array<WeeklyCollectionRow>>(),
      context.serviceClient
        .from("admin_audit_log")
        .select("id, actor_user_id, action, target, details, created_at")
        .order("created_at", { ascending: false })
        .limit(50)
        .returns<Array<AdminAuditLogRow>>(),
      context.authClient.rpc("is_owner_user").returns<boolean>(),
    ]);

  if (remoteConfigResult.error) {
    return problem({
      type: "urn:parsecast:problems:admin-dashboard-snapshot-failed",
      title: "Admin dashboard snapshot failed",
      status: 500,
      detail: `Could not load remote config: ${remoteConfigResult.error.message}`,
      instance: `urn:parsecast:req:${requestId}`,
    }, request);
  }

  if (latestRunsResult.error) {
    return problem({
      type: "urn:parsecast:problems:admin-dashboard-snapshot-failed",
      title: "Admin dashboard snapshot failed",
      status: 500,
      detail: `Could not load curation runs: ${latestRunsResult.error.message}`,
      instance: `urn:parsecast:req:${requestId}`,
    }, request);
  }

  if (latestCollectionsResult.error) {
    return problem({
      type: "urn:parsecast:problems:admin-dashboard-snapshot-failed",
      title: "Admin dashboard snapshot failed",
      status: 500,
      detail: `Could not load weekly collections: ${latestCollectionsResult.error.message}`,
      instance: `urn:parsecast:req:${requestId}`,
    }, request);
  }

  if (auditLogResult.error) {
    return problem({
      type: "urn:parsecast:problems:admin-dashboard-snapshot-failed",
      title: "Admin dashboard snapshot failed",
      status: 500,
      detail: `Could not load audit log: ${auditLogResult.error.message}`,
      instance: `urn:parsecast:req:${requestId}`,
    }, request);
  }

  if (ownerRoleResult.error) {
    return problem({
      type: "urn:parsecast:problems:admin-dashboard-snapshot-failed",
      title: "Admin dashboard snapshot failed",
      status: 500,
      detail: `Could not evaluate owner role: ${ownerRoleResult.error.message}`,
      instance: `urn:parsecast:req:${requestId}`,
    }, request);
  }

  const collectionIds = (latestCollectionsResult.data ?? []).map((collection) => collection.id);

  let latestCollectionPicks: WeeklyCollectionPickRow[] = [];
  if (collectionIds.length > 0) {
    const picksResult = await context.serviceClient
      .from("weekly_collection_picks")
      .select("collection_id, rank, episode_id, candidate_id, title, subreddit, reason, created_at")
      .in("collection_id", collectionIds)
      .order("collection_id", { ascending: false })
      .order("rank", { ascending: true })
      .returns<Array<WeeklyCollectionPickRow>>();

    if (picksResult.error) {
      return problem({
        type: "urn:parsecast:problems:admin-dashboard-snapshot-failed",
        title: "Admin dashboard snapshot failed",
        status: 500,
        detail: `Could not load weekly picks: ${picksResult.error.message}`,
        instance: `urn:parsecast:req:${requestId}`,
      }, request);
    }

    latestCollectionPicks = picksResult.data ?? [];
  }

  let lockdown: AdminLockdownRow | null = null;
  if (ownerRoleResult.data === true) {
    const lockdownResult = await context.serviceClient
      .from("admin_lockdown")
      .select("id, is_enabled, reason, updated_at, updated_by")
      .eq("id", 1)
      .limit(1)
      .maybeSingle<AdminLockdownRow>();

    if (lockdownResult.error) {
      return problem({
        type: "urn:parsecast:problems:admin-dashboard-snapshot-failed",
        title: "Admin dashboard snapshot failed",
        status: 500,
        detail: `Could not load kill switch status: ${lockdownResult.error.message}`,
        instance: `urn:parsecast:req:${requestId}`,
      }, request);
    }

    lockdown = lockdownResult.data ?? null;
  }

  return json(
    {
      fetchedAt: new Date().toISOString(),
      remoteConfig: remoteConfigResult.data ?? [],
      latestRuns: latestRunsResult.data ?? [],
      latestCollections: latestCollectionsResult.data ?? [],
      latestCollectionPicks,
      auditLog: auditLogResult.data ?? [],
      lockdown,
    },
    200,
    {
      "x-parsecast-request-id": requestId,
    }
  );
});

