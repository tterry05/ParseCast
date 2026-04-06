-- NN-01 auth bugfix:
-- Allow authenticated (non-anonymous) users to create their own user_quotas row.

grant insert on public.user_quotas to authenticated;

drop policy if exists "user_quotas_insert_own" on public.user_quotas;
create policy "user_quotas_insert_own"
  on public.user_quotas
  for insert
  to authenticated
  with check (
    coalesce((select (auth.jwt() ->> 'is_anonymous')::boolean), false) is false
    and (select auth.uid()) = user_id
  );
