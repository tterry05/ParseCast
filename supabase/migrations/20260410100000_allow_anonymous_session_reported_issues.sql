-- Allow issue submissions from both unsigned clients and Supabase anonymous sessions.
-- Anonymous reports always store reporter_user_id as NULL for privacy + profile FK safety.
alter table if exists public.reported_issues enable row level security;

grant usage on schema public to anon, authenticated;
grant insert on table public.reported_issues to anon, authenticated;

drop policy if exists "reported_issues_insert_app" on public.reported_issues;
create policy "reported_issues_insert_app"
  on public.reported_issues
  for insert
  to anon, authenticated
  with check (
    status = 'open'
    and (
      (
        reporter_is_anonymous = true
        and reporter_user_id is null
      )
      or (
        reporter_is_anonymous = false
        and reporter_user_id = (select auth.uid())
      )
    )
  );
