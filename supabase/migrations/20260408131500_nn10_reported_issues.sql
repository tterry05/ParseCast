create table if not exists public.reported_issues (
  id uuid primary key default gen_random_uuid(),
  reporter_user_id uuid references public.profiles(id) on delete set null,
  reporter_is_anonymous boolean not null default true,
  anonymous_device_id text,
  source text not null default 'unknown',
  issue_details text not null,
  status text not null default 'open' check (status in ('open', 'done')),
  app_platform text,
  app_version text,
  metadata jsonb not null default '{}'::jsonb,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint reported_issues_issue_details_length check (char_length(btrim(issue_details)) between 10 and 4000)
);

create index if not exists idx_reported_issues_status_created
  on public.reported_issues (status, created_at desc);

create index if not exists idx_reported_issues_reporter_created
  on public.reported_issues (reporter_user_id, created_at desc);

alter table public.reported_issues enable row level security;

revoke all on public.reported_issues from anon, authenticated;
grant insert on public.reported_issues to anon, authenticated;
grant select, update on public.reported_issues to service_role;

drop policy if exists "reported_issues_insert_app" on public.reported_issues;
create policy "reported_issues_insert_app"
  on public.reported_issues
  for insert
  to anon, authenticated
  with check (
    status = 'open'
    and (reporter_user_id is null or reporter_user_id = (select auth.uid()))
  );

drop trigger if exists trg_reported_issues_updated_at on public.reported_issues;
create trigger trg_reported_issues_updated_at
before update on public.reported_issues
for each row execute function public.update_updated_at();
