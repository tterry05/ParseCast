-- Re-assert the app insert contract so issue reports can always be written by anon/authenticated users.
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
        (select auth.uid()) is null
        and reporter_is_anonymous = true
        and reporter_user_id is null
      )
      or (
        (select auth.uid()) is not null
        and reporter_user_id = (select auth.uid())
      )
    )
  );
