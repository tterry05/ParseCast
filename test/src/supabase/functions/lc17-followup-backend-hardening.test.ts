import fs from "node:fs";
import path from "node:path";

function readFollowupMigrationSource(): string {
  const migrationPath = path.resolve(
    __dirname,
    "../../../../supabase/migrations/20260412100000_lc17_followup_backend_hardening.sql"
  );
  return fs.readFileSync(migrationPath, "utf8");
}

function readGenerateAudioHandlerSource(): string {
  const sourcePath = path.resolve(__dirname, "../../../../supabase/functions/generate-audio/handler.ts");
  return fs.readFileSync(sourcePath, "utf8");
}

function readGenerationJobsSource(): string {
  const sourcePath = path.resolve(__dirname, "../../../../supabase/functions/generation-jobs/index.ts");
  return fs.readFileSync(sourcePath, "utf8");
}

function readCheckEntitlementSource(): string {
  const sourcePath = path.resolve(__dirname, "../../../../supabase/functions/check-entitlement/index.ts");
  return fs.readFileSync(sourcePath, "utf8");
}

describe("LC17 follow-up backend hardening migration", () => {
  it("removes legacy anonymous quota count fields from active quota functions and table schema", () => {
    const source = readFollowupMigrationSource();

    expect(source).toContain("drop column if exists daily_count");
    expect(source).toContain("drop column if exists daily_limit");
    expect(source).toContain("insert into public.anonymous_usage_counters (device_id, daily_char_limit, last_reset_at)");
    expect(source).not.toContain("daily_count = daily_count + 1");
  });

  it("enforces explicit anonymous-vs-authenticated reporter semantics for reported_issues inserts", () => {
    const source = readFollowupMigrationSource();

    expect(source).toContain("reporter_is_anonymous = true");
    expect(source).toContain("reporter_user_id is null");
    expect(source).toContain("or coalesce((select (auth.jwt() ->> 'is_anonymous')::boolean), false) is true");
    expect(source).toContain("reporter_is_anonymous = false");
    expect(source).toContain("reporter_user_id = (select auth.uid())");
    expect(source).toContain("anonymous_device_id is null");
  });

  it("locks generation jobs/events behind service-role-only grants and policies", () => {
    const source = readFollowupMigrationSource();

    expect(source).toContain("revoke all on table public.generation_jobs from anon, authenticated;");
    expect(source).toContain("revoke all on table public.generation_events from anon, authenticated;");
    expect(source).toContain("grant all on table public.generation_jobs to service_role;");
    expect(source).toContain("grant all on table public.generation_events to service_role;");
    expect(source).toContain('create policy "generation_jobs_service_role_only"');
    expect(source).toContain('create policy "generation_events_service_role_only"');
  });

  it("locks rewarded_ad_grants behind service-role-only grants and policies", () => {
    const source = readFollowupMigrationSource();

    expect(source).toContain("revoke all on table public.rewarded_ad_grants from anon, authenticated;");
    expect(source).toContain("grant all on table public.rewarded_ad_grants to service_role;");
    expect(source).toContain('create policy "rewarded_ad_grants_service_role_only"');
  });

  it("uses quota RPC snapshots and legacy required-credit normalization for generation fallback safety", () => {
    const generateAudioSource = readGenerateAudioHandlerSource();
    const generationJobsSource = readGenerationJobsSource();
    const checkEntitlementSource = readCheckEntitlementSource();

    expect(generateAudioSource).toContain('"get_anonymous_generation_char_quota"');
    expect(generateAudioSource).toContain('"get_generation_char_quota"');
    expect(generationJobsSource).toContain('"get_anonymous_generation_char_quota"');
    expect(generationJobsSource).toContain('"get_generation_char_quota"');
    expect(checkEntitlementSource).toContain(
      "const requiredCredits: 1 | 2 = requestedRequiredCredits === 2 ? 1 : requestedRequiredCredits;"
    );
  });
});
